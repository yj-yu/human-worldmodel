"""Read RESP and beat annotations from two pinned PhysioNet releases.

Iyengar et al., Fantasia 1.0.0, doi:10.13026/C2RG61. García-González and
Argelagós-Palau, CEBS 1.0.0, doi:10.13026/C2KW23. Both use ODC-By 1.0.
Keep recordings and individual results outside the repository.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np

if __package__:
    from .night_pulse_data import fetch_file
else:
    from night_pulse_data import fetch_file

MANIFESTS = {
    "fantasia": "2bb7ba43abd719ab0814061976b25117f878f2f19e0b56acf2faf6d04630165f",
    "cebsdb": "75db8c9b809ef307aabeff2c0d1b780e1bb80d4df1044272ba0f980ed06f205e",
}


def beat_times(samples, channels, length, leads, lead):
    """One clock per ECG lead. Cross-lead coincidences are valid."""
    samples = np.asarray(samples)
    channels = np.asarray(channels)
    if (
        lead not in range(leads)
        or samples.shape != channels.shape
        or samples.ndim != 1
        or set(channels) != set(range(leads))
    ):
        raise ValueError("Unexpected QRS channels")
    clocks = [samples[channels == i] for i in range(leads)]
    if len({len(b) for b in clocks}) != 1:
        raise ValueError("Unmatched QRS channel counts")
    if np.any(samples < 0) or np.any(samples >= length) or any(np.any(np.diff(b) <= 0) for b in clocks):
        raise ValueError("Invalid beat order or range")
    return clocks[lead]


def release(directory: Path, name: str, *, fetch: bool = False, lead: int = 0):
    """Resolve only named records in a version-checked local tree."""
    if directory.resolve().is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("Keep PhysioNet inputs outside the repository")
    checksum = MANIFESTS[name]
    folder = directory / name
    url = f"https://physionet.org/files/{name}/1.0.0/"
    manifest = fetch_file(folder, "SHA256SUMS.txt", checksum, fetch, source=url)
    entries = {key: value for value, key in (line.split() for line in manifest.decode().splitlines())}
    if name == "fantasia":
        keys = [f"f{cohort}{age}{n:02}" for cohort in (1, 2) for age in ("o", "y") for n in range(1, 11)]
        default_rate, ext = 250, "ecg"
    else:
        keys = [f"{block}{n:03}" for block in "bp" for n in range(1, 21)]
        default_rate, ext = 5000, "atr"

    def read(key):
        if key not in keys:
            raise ValueError("Record outside protocol")
        for suffix in ("hea", "dat", ext):
            filename = f"{key}.{suffix}"
            fetch_file(folder, filename, entries[filename], fetch, source=url)
        # Check both the pinned manifest and the record files before
        # loading the optional waveform reader.
        import wfdb
        from wfdb.io.annotation import is_qrs

        stem = str(folder / key)
        header = wfdb.rdheader(stem)
        # f2y02.hea specifies 333 Hz despite the collection description.
        rate = 333 if key == "f2y02" else default_rate
        if (
            header.fs != rate
            or header.sig_name.count("RESP") != 1
            or (name == "cebsdb" and header.sig_name[:2] != ["I", "II"])
            or header.file_name != [key + ".dat"] * header.n_sig
        ):
            raise ValueError("Unexpected recording header")
        stop = min(header.sig_len, 300 * rate)
        resp = wfdb.rdrecord(stem, sampfrom=0, sampto=stop, channels=[header.sig_name.index("RESP")])
        labels = wfdb.rdann(stem, ext, return_label_elements=["label_store"])
        tags = np.asarray(labels.label_store, dtype=np.int64)
        if np.any((tags < 0) | (tags >= len(is_qrs))):
            raise ValueError("Unknown WFDB annotation")
        qrs = np.asarray(is_qrs, dtype=bool)[tags]
        beats = beat_times(
            labels.sample[qrs], labels.chan[qrs], header.sig_len, 2 if name == "cebsdb" else 1, lead
        )
        if resp.p_signal.shape != (stop, 1):
            raise ValueError("Unexpected signal length")
        return resp.p_signal[:, 0], beats[beats < stop], rate

    return keys, read
