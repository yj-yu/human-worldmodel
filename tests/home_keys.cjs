'use strict';
const assert = require('node:assert/strict');
for (const mod of 'math home_mesh home_typing home_typing_text home_typing_rig home_typing_skin home_avatar'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
const { HomeTyping: K, HomeTypingText: T, HomeMesh: M, HomeTypingSkin: Skin } = globalThis.HWMStudio;
for (const bad of [null, '', '   ', '!\n', '물\t한잔', '<svg>', '☀', '한'.repeat(22), 'a'.repeat(33)])
  assert.throws(() => T.schedule(bad), /homeTyping/);
assert.equal(T.schedule('a'.repeat(32)).strokes.length, 32);
assert.equal(T.schedule('가'.repeat(32)).strokes.length, 64);
assert.equal(T.schedule('물 250mL 마시기').text, 'anf 250ml aktlrl');
assert.equal(T.schedule('사과'.normalize('NFD')).phrase, '사과');
assert.deepEqual(T.schedule('사과').frames, ['', 'ㅅ', '사', '삭', '사고', '사과']);
assert.deepEqual(T.schedule('읽기').frames, ['', 'ㅇ', '이', '일', '읽', '읽ㄱ', '읽기']);
assert.deepEqual(T.schedule('값').frames, ['', 'ㄱ', '가', '갑', '값']);
assert.deepEqual(T.schedule('매일').frames, ['', 'ㅁ', '매', '맹', '매이', '매일']);
assert.deepEqual(T.schedule('ㅘㄳ').frames, ['', 'ㅗ', 'ㅘ', 'ㅘㄱ', 'ㅘㄳ']);
assert.equal(T.legend('t'), 'ㅅ');
assert.equal(T.legend('j'), 'ㅓ');
// Decode the physical sequence independently of the screen text. This
// checks all combinations of 19 onsets, 21 vowels and 28 trailing states.
const initial = 'rRseEfaqQtTdwWczxvg';
const vowel = 'k o i O j p u P h hk ho hl y n nj np nl b m ml l'.split(' ');
const final = ['', ...'r R rt s sw sg e f fr fa fq ft fx fv fg a q qt t T d w c z x v g'.split(' ')];
const physical = (c) =>
  c.strokes
    .map((s) =>
      c.hands[+(s.finger < 0)].some((k) => k.modifier && k.down < s.down && k.up > s.up)
        ? s.key.ch.toUpperCase()
        : s.key.ch,
    )
    .join('');
let n = 0;
for (const lead of initial)
  for (const core of vowel)
    for (const tail of final) {
      const ch = String.fromCharCode(0xac00 + n++),
        clip = T.schedule(ch);
      assert.equal(physical(clip), lead + core + tail, ch);
      assert.equal(clip.frames.length, clip.strokes.length + 1);
      assert.equal(clip.frames.at(-1), ch);
      assert(clip.frames.slice(1).every((s) => s.length === 1 && /^[ㄱ-ㅎ가-힣]$/.test(s)));
    }
assert.equal(n, 11172);
const phrase = '씻고 물 250mL 마시기! A: hi?';
const slow = T.schedule(phrase, 'slow'),
  fast = T.schedule(phrase, 'fast');
assert(slow.ms > fast.ms);
assert.equal(fast.events.length, fast.strokes.length + 6);
assert.deepEqual(K.state(fast, 0).held, []);
assert.deepEqual(K.state(fast, 1).held, []);
assert.equal(K.state(fast, 1).typed, phrase);
assert.equal(K.state(fast, 210 / fast.ms).typed, '');
assert.equal(K.state(fast, 210 / fast.ms).held[0].key.label, 'Shift');
assert.equal(K.state(fast, 282 / fast.ms).typed, 'ㅆ');
assert.equal(K.state(fast, 282 / fast.ms).held.length, 2);
for (const text of [phrase, 'abjkalsthrjm qow g', 'ABC ㅒ ㅖ']) {
  for (const a of ['slow', 'usual', 'fast'])
    for (const b of ['usual', 'fast', 'slow']) {
      const x = T.schedule(text, a),
        y = T.schedule(text, b);
      assert.deepEqual(K.hits(x, 0, 1), x.events);
      assert.equal(T.retime(x, y, x.ms), y.ms);
      for (let ms = 0; ms < x.ms; ms += 29) {
        const moved = T.retime(x, y, ms);
        assert.equal(K.state(x, ms / x.ms).typed, K.state(y, moved / y.ms).typed);
      }
      for (const s of x.strokes) {
        const moved = T.retime(x, y, T.snap(s));
        const state = K.state(y, moved / y.ms);
        assert.equal(state.count, s.ordinal + 1);
        assert.equal(state.last.key, s.key);
        assert(state.held.includes(state.last));
      }
    }
}
// The caps of the two physical Shift keys have different widths and
// offsets. Both must be reachable by the opposite little finger.
const all = T.schedule('ABCDEFGHIJKLMNOPQRSTUVWXYZㅒㅖ!?1깎', 'fast');
for (const hand of all.hands) {
  const first = hand.find((s) => s.modifier);
  assert.equal(Math.abs(first.finger), 5);
  for (let i = 1; i < hand.length; i++) assert(hand[i].down - hand[i - 1].up >= 51.999);
  for (const coarse of [false, true]) {
    const h = K.pose(all, (first.down + 32) / all.ms).hands[+(first.finger > 0)];
    const m = M.create();
    Skin.draw(m, h, coarse);
    let nearest = Infinity;
    for (const { points: p } of m.patches)
      for (let j = 0; j < p.length; j += 6) {
        const x = p[j] * 1000,
          y = p[j + 1] * 1000,
          z = p[j + 2] * 1000;
        if (y > K.top + 1) continue;
        const below = K.keys.find((k) => Math.abs(x - k.x) < k.width / 2 - 0.4 && Math.abs(z - k.z) < 8.4);
        if (!below) continue;
        const gap = y - K.top + (below === first.key ? K.travel : 0);
        assert(gap >= -0.001);
        if (below === first.key) nearest = Math.min(nearest, gap);
      }
    assert(nearest < 0.05);
  }
}
for (let ms = 0; ms < all.ms; ms += 9) {
  for (const hand of K.pose(all, ms / all.ms).hands) for (const d of hand.digits) assert(d.gap > 0);
}
(async () => {
  const data = await T.csv(T.schedule('씻고, 물 250mL 마시기')).text();
  const [header, ...rows] = data.trim().split('\r\n');
  const length = header.split(',').length;
  for (const row of rows) assert.equal(row.split(',').length, length);
  assert(rows.some((s) => s.includes(',Comma,')));
  assert.equal(rows[0].split(',')[2], 'Shift');
  assert.equal(rows[1].split(',')[2], 'T');
  assert.equal(rows[1].split(',')[8], '48');
  assert.equal(rows[1].split(',')[9], '116.25');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
