// SPDX-License-Identifier: MIT
// This program has no access to ICU data. It enumerates every six- or eight-field profile.
import assert from 'node:assert/strict'

const terms = {
  en: [
    'Serum creatinine',
    'Blood urea nitrogen',
    'Glucose',
    'Sodium',
    'Potassium',
    'Bicarbonate',
    'Hematocrit',
    'Platelet count',
  ],
  ko: [
    '혈청 크레아티닌',
    '혈중요소질소',
    '혈당',
    '나트륨',
    '칼륨',
    '중탄산염',
    '헤마토크릿',
    '혈소판 수',
  ],
}
const opening = {
  en: 'The median on day two was compared with the last reading on day one.',
  ko: '둘째 날 중앙값을 첫날 마지막 측정값과 비교했다.',
}
const change = {
  en: [' was the same or lower.', ' was higher.'],
  ko: [' 같거나 낮음.', ' 상승.'],
}

function recover(text, lang, fields) {
  const sentences = text.split('. ')
  assert.equal(sentences.shift() + '.', opening[lang])
  let present = 0
  let code = 0
  for (const sentence of sentences) {
    const phrase = sentence.replace(/\.$/, '') + '.'
    const index = fields.map((k) => terms[lang][k]).findIndex(
      (h) => change[lang].some((ending) => h + ending === phrase),
    )
    assert.ok(index >= 0)
    const bit = 1 << index
    assert.equal(present & bit, 0)
    present |= bit
    if (phrase.endsWith(change[lang][1])) code |= bit
  }
  assert.equal(present, (1 << fields.length) - 1)
  return code
}

export function examples(six = false) {
  const fields = six ? [0, 1, 2, 4, 6, 7] : [0, 1, 2, 3, 4, 5, 6, 7]
  const base = six ? [0, 1, 5, 2, 4, 3] : [0, 1, 7, 2, 6, 3, 5, 4]
  const n = fields.length
  const orders = [base.map((_, i) => i), ...base.map((_, t) => base.map((i) => (t + i) % n))]
  for (const k of base) {
    assert.equal(new Set(orders.slice(1).map((row) => row[k])).size, n)
  }
  const edges = orders.slice(1).flatMap((row) => row.slice(1).map((x, i) => row[i] * n + x))
  assert.equal(new Set(edges).size, n * (n - 1))
  const batches = {}
  for (const lang of ['en', 'ko']) {
    for (const [j, order] of orders.entries()) {
      const key = lang + '_' + j
      batches[key] = Array.from({length: 1 << n}, (_, code) => {
        const lines = order.map((k) => terms[lang][fields[k]] + change[lang][(code >> k) & 1])
        const text = [opening[lang], ...lines].join(' ')
        assert.equal(recover(text, lang, fields), code)
        return text
      })
    }
  }
  assert.equal(new Set(Object.values(batches).flat()).size, six ? 896 : 4608)
  return batches
}
