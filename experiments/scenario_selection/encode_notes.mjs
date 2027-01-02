// SPDX-License-Identifier: MIT
// Offline controlled notes only. Patient files are not inputs to this program.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

// Reference token IDs from the Rust implementation, tokenizers 0.22.2.
// SHA-256 over a compact JSON matrix of IDs, no padding or extra newline.
const tokenDigests = {
  e5: '52a8d2cfcfc9ee6d675fac3f22b991df802517db3e09a55c9621947afd06da38',
  mini: 'ac05e1489ed47374d14a6e4e461fa7bf112d2f905e9b51882d493ddf0200155f',
}
const checksums = {
  full: 'ca456c06b3a9505ddfd9131408916dd79290368331e7d76bb621f1cba6bc8665',
  pack: '50c169988826e03c68c3310e4ea8bb5a4bef72803484926a80678393cef43029',
  mini: '10f7a088420252b26caf819236ca2c9d2987afd0fc06fec7553b542a5655a05a',
  vocab: '2c3387be76557bd40970cec13153b3bbf80407865484b209e655e5e4729076b8',
}
function checked(file, expected) {
  const bytes = readFileSync(file)
  if (createHash('sha256').update(bytes).digest('hex') !== expected)
    throw new Error('Unrecognized model file')
  return bytes
}
function importCheckedSource(chunk) {
  return import('data:text/javascript;base64,' + chunk.toString('base64'))
}

const positionDigests = {
  e5: 'caaa5e4913a9d8f2338c8844acc19475556e575ae0fddbd5964db7c9be930d9a',
  mini: '743a3b2dbee4841e7105dfa9b4fb8be247ca3bb2c886ad2d8a48064a910ee4e7',
}

async function load(name, packFile, extra, notes, positions, changes, six) {
  const pack = checked(packFile, checksums.pack)
  let offset = 0
  const [runtime, encoder, wasm, vocabulary, weights] = [
    68628, 36601, 11905541, 17082730, 118346824,
  ].map((n) => {
    const part = pack.subarray(offset, offset + n)
    offset += n
    return part
  })
  const { Tokenizer } = await importCheckedSource(encoder)
  const ort = await importCheckedSource(runtime)
  const mini = name === 'mini'
  const vocab = mini ? checked(join(extra, 'mini-tokenizer.json'), checksums.vocab) : vocabulary
  const model = mini
    ? checked(join(extra, 'mini-model.onnx'), checksums.mini)
    : name === 'full'
      ? checked(join(extra, 'e5-float.onnx'), checksums.full)
      : weights
  const tokenizer = new Tokenizer(JSON.parse(vocab.toString()), {})
  const ids = notes.map((s) => tokenizer.encode((mini ? '' : 'query: ') + s).ids)
  const digest = createHash('sha256').update(JSON.stringify(ids)).digest('hex')
  const expected = six
    ? '55f9bd9a7b8b8f7aec26d261fc75e3d9347594defe050c6a22becc7d2a9ad3f4'
    : changes
      ? '5605f8a502becc96bdfdd42bbb5b170937312d90b3de502ea000a5fe48bb77d1'
      : (positions ? positionDigests : tokenDigests)[mini ? 'mini' : 'e5']
  assert.equal(digest, expected)
  console.log('Token IDs verified', digest)
  const byNote = new Map(notes.map((s, i) => [s, ids[i]]))
  ort.env.wasm.numThreads = 1
  const glue = join(extra, 'ort-wasm-simd-threaded.mjs')
  checked(glue, '90a557d15c02bac4504d95b67f431d8594635ed2a0a62a7f2cd83d090ff91d3e')
  ort.env.wasm.wasmPaths = { mjs: pathToFileURL(glue).href }
  ort.env.wasm.wasmBinary = new Uint8Array(wasm)
  ort.env.logLevel = 'error'
  const session = await ort.InferenceSession.create(new Uint8Array(model), {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  })
  console.log('Model, input names, output names', name, session.inputNames, session.outputNames)
  let longest = 0
  // As in the project, pool every token including special tokens and normalize.
  async function vector(text) {
    const ids = byNote.get(text)
    if (ids.length > (mini ? 128 : 512) || ids.length < 3)
      throw new Error('Unusable token count ' + ids.length)
    longest = Math.max(longest, ids.length)
    const feeds = {}
    for (const key of session.inputNames) {
      assert.ok(['attention_mask', 'input_ids', 'token_type_ids'].includes(key))
      const v = BigInt64Array.from(ids, (id) =>
        BigInt(key === 'input_ids' ? id : key === 'attention_mask' ? 1 : 0),
      )
      feeds[key] = new ort.Tensor('int64', v, [1, ids.length])
    }
    const values = await session.run(feeds)
    const tensor = values[session.outputNames[0]]
    assert.deepEqual(tensor.dims, [1, ids.length, 384])
    const data = tensor.data
    const pooled = new Float32Array(384)
    for (let i = 0; i < data.length; i++) pooled[i % 384] += data[i]
    for (const input of [...Object.values(values), ...Object.values(feeds)]) input.dispose()
    const norm = Math.hypot(...pooled)
    assert.ok(norm > 0 && isFinite(norm))
    return pooled.map((x) => x / norm)
  }
  return {
    vector,
    finish: async () => {
      console.log('Maximum token count', longest)
      await session.release()
    },
  }
}

// Code order is fixed before encoding. Never describe a missing positive
// entry as evidence that the patient did not have that sign.
const words = {
  en: [
    'Impaired consciousness',
    'Visible infarct on CT',
    'Facial deficit',
    'Arm or hand deficit',
    'Leg or foot deficit',
    'Dysphasia',
    'Hemianopia',
    'Visuospatial deficit',
  ],
  ko: [
    '의식 저하',
    'CT에서 보이는 뇌경색',
    '얼굴 기능 장애',
    '팔 또는 손의 기능 장애',
    '다리 또는 발의 기능 장애',
    '실어증',
    '반맹',
    '시공간 장애',
  ],
}
const format = {
  en: {
    positive: ' was recorded.',
    other: ' was not recorded.',
    list: 'Recorded findings include ',
    empty: 'None of the eight findings was recorded.',
  },
  ko: {
    positive: ' 기록 있음.',
    other: ' 기록 없음.',
    list: '기록된 소견은 ',
    empty: '여덟 항목 중 기록된 소견 없음.',
  },
}
function render(code, lang, style, reverse) {
  const item = format[lang]
  const rows = words[lang].map((w, i) => [w, Boolean(code & (1 << i))])
  if (reverse) rows.reverse()
  if (style === 'full')
    return rows.map(([word, b]) => word + (b ? item.positive : item.other)).join(' ')
  const yes = rows.filter(([, b]) => b).map(([w]) => w)
  return yes.length
    ? item.list + yes.join(', ') + (lang === 'ko' ? '입니다.' : '.')
    : item.empty
}
function decode(text, lang, style) {
  const { positive, other, list, empty } = format[lang]
  if (style === 'list' && text === empty) return 0
  const codes = new Map(words[lang].map((word, i) => [word, 1 << i]))
  if (style === 'list') {
    const suffix = lang === 'en' ? '.' : '입니다.'
    assert.ok(text.startsWith(list) && text.endsWith(suffix))
    const items = text.slice(list.length, -suffix.length).split(', ')
    assert.equal(new Set(items).size, items.length)
    assert.ok(items.every((word) => codes.has(word)))
    return items.reduce((s, w) => s + codes.get(w), 0)
  }
  const entries = text
    .slice(0, -1)
    .split('. ')
    .map((t) => t + '.')
  assert.equal(entries.length, codes.size)
  const seen = new Set()
  let mask = 0
  for (const row of entries) {
    const tail = row.endsWith(other) ? other : positive
    assert.ok(row.endsWith(tail))
    const name = row.slice(0, -tail.length)
    assert.ok(codes.has(name) && !seen.has(name))
    seen.add(name)
    if (tail === positive) mask += codes.get(name)
  }
  return mask
}
function makeNotes() {
  const batches = {}
  for (const lang of ['en', 'ko'])
    for (const style of ['full', 'list'])
      for (const backwards of [false, true]) {
        const notes = Array.from({ length: 256 }, (_, i) => render(i, lang, style, backwards))
        assert.equal(new Set(notes).size, 256)
        notes.forEach((s, i) => assert.equal(decode(s, lang, style), i))
        batches[[lang, style, backwards ? 'reverse' : 'forward'].join('_')] = notes
      }
  return batches
}

// Balanced orders (each position and directed adjacent pair used once).
const starts = [0, 1, 7, 2, 6, 3, 5, 4]
const status = {
  en: ['Not recorded', 'Recorded'],
  ko: ['기록 없음', '기록 있음'],
}
function decodeStatus(text, lang) {
  const lexicon = new Map()
  words[lang].forEach((word, j) => {
    for (const [b, value] of status[lang].entries())
      lexicon.set(value + ': ' + word, [j, b])
  })
  assert.ok(text.endsWith('.'))
  let code = 0
  let seen = 0
  for (const phrase of text.slice(0, -1).split('. ')) {
    assert.ok(lexicon.has(phrase))
    const [j, b] = lexicon.get(phrase)
    assert.equal(seen & (1 << j), 0)
    seen |= 1 << j
    if (b) code |= 1 << j
  }
  assert.equal(seen, 255)
  return code
}

function makePositions() {
  const orders = starts.map((_, j) => starts.map((k) => (j + k) % 8))
  const directed = new Set()
  for (const order of orders) {
    assert.equal(new Set(order).size, 8)
    for (let t = 1; t < 8; t++) directed.add(8 * order[t - 1] + order[t])
  }
  assert.equal(directed.size, 56)
  for (let t = 0; t < 8; t++) assert.equal(new Set(orders.map((x) => x[t])).size, 8)
  const batches = {}
  for (const lang of ['en', 'ko']) {
    const item = format[lang]
    for (const style of ['full', 'status']) {
      for (const [t, order] of orders.entries()) {
        const notes = Array.from({ length: 256 }, (_, i) => {
          const text = order
            .map((j) => {
              const word = words[lang][j]
              const b = (i >> j) & 1
              return style === 'full'
                ? word + (b ? item.positive : item.other)
                : status[lang][b] + ': ' + word + '.'
            })
            .join(' ')
          assert.equal(style === 'full' ? decode(text, lang, 'full') : decodeStatus(text, lang), i)
          return text
        })
        batches[[lang, style, t].join('_')] = notes
      }
    }
  }
  assert.equal(new Set(Object.values(batches).flat()).size, 8192)
  return batches
}

async function main() {
  const args = process.argv.slice(2)
  const positions = args[0] === '--positions'
  const six = args[0] === '--six'
  const changes = six || args[0] === '--changes'
  const [model, folder, pack] = positions || changes ? args.slice(1) : args
  const prefix = six ? 'six-' : changes ? 'changes-' : positions ? 'positions-' : ''
  if (changes && !['verify', 'notes', 'e5'].includes(model))
    throw new Error('Use the frozen E5 pack for changes')
  if (!['verify', 'notes', 'e5', 'mini', 'full'].includes(model))
    throw new Error('Expected verify, notes, e5, mini or full')
  const batches = changes
    ? (await import('../feedback_learning/changes.mjs')).examples(six)
    : positions ? makePositions() : makeNotes()
  const all = Object.values(batches).flat()
  const raw = JSON.stringify(batches) + '\n'
  const hash = (data) => createHash('sha256').update(data).digest('hex')
  assert.equal(
    hash(raw),
    six
      ? '44b0b6dd402c3d2b1f021c8dfcf910bcfced5f2453375c92b04d6e7f4b9c3a1a'
      : changes
        ? 'b315e8261badb6d559120b674ef2f02a3923274d0c0f37f30e30c0ed58259d40'
        : positions
          ? '024afc5954dc0f8211cabfd517bbac193804f86d7b2311cedd091d6801f0e894'
          : '7c0c740748353236d0f60aacff58343deb9c683acf00c939f56bd11653e60b91',
  )
  console.log('All profiles round trip', all.length, hash(raw))
  if (model === 'verify') return
  if (model === 'notes') {
    writeFileSync(join(folder, prefix + 'notes.json'), raw, { flag: 'wx' })
    return
  }
  if (readFileSync(join(folder, prefix + 'notes.json'), 'utf8') !== raw)
    throw new Error('Different note order or content')
  const { vector, finish } = await load(
    model, pack || join(folder, 'e5.hwml'), folder, all, positions, changes, six,
  )
  const cache = new Map()
  const bytes = Buffer.alloc(all.length * 384 * 4)
  let n = 0
  for (const [label, notes] of Object.entries(batches)) {
    for (const note of notes) {
      if (!cache.has(note)) cache.set(note, await vector(note))
      for (const v of cache.get(note)) bytes.writeFloatLE(v, 4 * n++)
    }
    console.log(label, cache.size)
  }
  await finish()
  assert.equal(n * 4, bytes.length)
  console.log('Pooled code vectors', model, hash(bytes))
  writeFileSync(join(folder, prefix + model + '.f32'), bytes, { flag: 'wx' })
}

main().catch((e) => {
  console.error(String(e).slice(0, 440))
  process.exitCode = 1
})
