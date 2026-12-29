/* Exports preserve the coordinates before and after the proper rotation.
 * An atom table contains both alternatives from 4ZW9 even when one is hidden. */
(function (S) {
  'use strict';
  const G = S.Glut3,
    H = S.Glut3Marks;
  const field = (x) => (typeof x === 'number' ? Number(x.toFixed(8)) : x);
  function csv(title, rows, name) {
    return [
      new Blob([[title, ...rows.map((row) => row.map(field).join(','))].join('\r\n') + '\r\n'], {
        type: 'text/csv;charset=utf-8',
      }),
      'human-glut3-' + name + '.csv',
    ];
  }
  const auth = (d, atom) => (atom.type === 'sugar' ? d.sugar : d.protein);
  const code = (d) => d.pdb.toLowerCase() + '-' + d.protein;
  function atoms(v) {
    const q = G.pose(v.i),
      d = q.d,
      selection = H.selection(v);
    const rows = q.all.map((a) => {
      const alt = a.type === 'sugar' && !q.i ? (a.aa === 'BGC' ? 'beta' : 'alpha') : '';
      const tm = a.type === 'protein' ? q.by[a.n].tm : '';
      return [
        d.pdb,
        d.resolution,
        auth(d, a),
        a.type,
        a.aa,
        a.n,
        a.name,
        a.el,
        a.alt,
        a.occ,
        a.B,
        ...a.raw,
        ...a.p,
        tm || '',
        alt,
        selection.indexOf(a) + 1 || '',
      ];
    });
    return csv(
      'pdb,resolution_A,auth_chain,category,component,auth_seq,atom,element,alt,occupancy,b_iso_A2,x_A,y_A,z_A,aligned_x_A,aligned_y_A,aligned_z_A,tm,alternative_glucose,selected_point',
      rows,
      code(d) + '-atoms',
    );
  }
  function contacts(v) {
    const q = G.pose(v.i),
      d = q.d,
      rows = [];
    for (const f of v.i ? [0] : [0, 1]) {
      for (const { a, b, gap } of G.pocket(v.i, f).contacts) {
        rows.push([
          d.pdb,
          d.sugar,
          v.i ? 'maltose' : f ? 'beta' : 'alpha',
          a.aa,
          a.n,
          a.name,
          a.occ,
          ...a.raw,
          d.protein,
          b.aa,
          b.n,
          b.name,
          b.alt,
          b.occ,
          ...b.raw,
          gap,
          3.5,
        ]);
      }
    }
    return csv(
      'pdb,ligand_chain,ligand,component,ligand_seq,sugar_O,sugar_occupancy,x1_A,y1_A,z1_A,protein_chain,residue,auth_seq,protein_N_or_O,protein_alt,protein_occupancy,x2_A,y2_A,z2_A,distance_A,cutoff_A',
      rows,
      code(d) + '-nearby',
    );
  }
  function differences(v) {
    const ref = G.pose(1),
      open = G.pose(v.i),
      cmp = G.compare(v.i);
    const rows = cmp.lengths.map((shift, j) => {
      const r = ref.by[j + 3],
        s = open.by[j + 3];
      return [
        r.aa,
        r.n,
        r.tm || '',
        r.tm ? cmp.tm[r.tm - 1] : null,
        '4ZWB',
        'A',
        ...r.ca.p,
        open.d.pdb,
        open.d.protein,
        ...s.ca.p,
        shift,
        cmp.total,
        v.a,
        v.b,
        G.between(1, v.a, v.b),
        G.between(v.i, v.a, v.b),
      ];
    });
    return csv(
      'residue,auth_seq,tm,tm_rmsd_A,ref,ref_chain,ref_Ca_x_A,ref_Ca_y_A,ref_Ca_z_A,open,open_chain,open_Ca_x_A,open_Ca_y_A,open_Ca_z_A,Ca_offset_A,overall_rmsd_A,probe_1,probe_2,ref_probe_gap_A,open_probe_gap_A',
      rows,
      '4zwb-A-to-' + code(open.d),
    );
  }
  function pair(v) {
    const rows = [];
    const indices = v.mode === 'pair' ? [1, 2, 3] : [v.i];
    for (const i of indices) {
      const points = H.selection({ ...v, i }),
        d = G.pose(i).d;
      const part = (a) => [auth(d, a), a.aa, a.n, a.name, a.alt, a.occ, ...a.raw];
      if (points.length === 2) {
        const [a, b] = points;
        rows.push([d.pdb, d.resolution, ...part(a), ...part(b), G.distance(a.p, b.p)]);
      }
    }
    return csv(
      'pdb,resolution_A,chain1,component1,seq1,atom1,alt1,occ1,x1_A,y1_A,z1_A,chain2,component2,seq2,atom2,alt2,occ2,x2_A,y2_A,z2_A,gap_A',
      rows,
      v.mode === 'pair' ? 'maltose-Ca-gaps' : code(G.pose(v.i).d) + '-measurement',
    );
  }
  function png(layer, v, t) {
    const ids = S.Glut3Scene.lanes(v);
    const w = layer.width,
      h = layer.height;
    const out = document.createElement('canvas');
    const unit = Math.max(10, Math.round(w / 64));
    out.width = w;
    out.height = h + unit * 6;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#071522';
    ctx.fillRect(0, 0, w, out.height);
    ctx.drawImage(layer, 0, unit * 3.25);
    const ink = (s, y, color, weight = 520, m = 1) => {
      ctx.fillStyle = color;
      ctx.font = weight + ' ' + unit * m + 'px system-ui, sans-serif';
      ctx.fillText(s, unit, unit * y, w - unit * 2);
    };
    const sample =
      v.mode === 'pair'
        ? t('맥아당 · 구조 비교', 'Maltose · structure comparison')
        : v.i
          ? t('맥아당', 'Maltose')
          : (v.form ? 'β' : 'α') +
            '-D-' +
            t('포도당', 'glucose') +
            (v.mode === 'pocket' && v.map ? '   /   ' + v.sigma.toFixed(1) + ' σ' : '');
    ink(t('사람 GLUT3 · N43T', 'Human GLUT3 · N43T') + '    /    ' + sample, 2.12, '#f3fbff', 630, 1.26);
    const foot = ids
      .map((i) => {
        const state = { ...v, i },
          chosen = H.selection(state);
        const value = chosen.length === 2 ? H.angstrom(G.distance(chosen[0].p, chosen[1].p)) : '';
        return H.header(state) + '  ' + value;
      })
      .join('     /     ');
    const chosen = H.selection(v);
    const tags = chosen.map((a) => (v.mode === 'pair' ? G.tag(a) : H.atomTag(a))).join(' – ');
    const basis =
      v.mode === 'whole' && v.membrane
        ? t('막은 모식도', 'Schematic membrane')
        : t('결정 구조', 'Crystal structure');
    ink(
      [foot, tags, basis, 'Deng et al. 2015'].filter(Boolean).join('   ·   '),
      h / unit + 5.04,
      '#a8c4d8',
      500,
      0.84,
    );
    const name = 'human-glut3-' + v.mode + '-' + ids.map((i) => code(G.pose(i).d)).join('-') + '.png';
    return new Promise((resolve) => out.toBlob((b) => resolve([b, name]), 'image/png'));
  }
  S.Glut3Files = Object.freeze({ atoms, contacts, differences, pair, png });
})(globalThis.HWMStudio);
