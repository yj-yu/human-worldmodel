/* BodyParts3D 4.0, DBCLS, CC BY 4.0. The offline Studio reads the
 * original atlas. Pages includes the identical independent records in
 * its first script packs so this view works without a second download. */
(function (S) {
  'use strict';
  const digestiveIds =
    '2629 2630 1853 1893 1913 1914 2404 2405 3073 3074 3102 3111 3112 3113 3122 3124 3125 3126 3127 3128 3443 3545 3641 3646 3647 3655';
  const digestiveRecords = '';
  function parts() {
    const keys = digestiveIds.split(' ').map((n) => 'FJ' + n);
    const bytes = digestiveRecords ? Uint8Array.from(atob(digestiveRecords), (x) => x.charCodeAt(0)) : null;
    return S.AtlasRenderer.studySurfaces(keys, bytes);
  }
  S.DigestiveData = Object.freeze({ parts });
})(globalThis.HWMStudio);
