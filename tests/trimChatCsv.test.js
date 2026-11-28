import assert from 'node:assert/strict'
import test from 'node:test'
import { trimChatCsv } from '../src/utils/trimChatCsv.js'

const size = text => new TextEncoder().encode(text).length

test('shows CSV trimming while preserving the header, complete rows and original order', (t) => {
  const header = 'Date,User,Message\r\n'
  const old = '2026-11-27 09:00:00,테스트,과거 대화\r\n'
  const recent = '2026-11-28 09:00:00,"테스트, 사용자","여러 줄\r\n쉼표, 따옴표 ""안녕""😀"\r\n'
  const latest = '2026-11-29 09:00:00,테스트,최신 대화\r\n'
  const input = header + old + recent + latest
  const expected = header + recent + latest
  const output = trimChatCsv(input, size(expected))
  assert.equal(output, expected)
  t.diagnostic(`CSV 원본 ${size(input)}바이트 → 결과 ${size(output)}바이트 / 오래된 행 1개 제거`)
  t.diagnostic(`원본:\n${input}\n결과:\n${output}`)
})

test('preserves CSV unchanged at and below the byte limit', () => {
  const text = 'Date,User,Message\n2026-11-29,테스트,"최신😀"'
  assert.equal(trimChatCsv(text, size(text)), text)
  assert.equal(trimChatCsv(text, size(text) + 1), text)
  assert.throws(() => trimChatCsv(text, 0), /한도/)
})

test('keeps escaped quotes, Unicode, metadata and a valid closing quote for an oversized last row', () => {
  const prefix = 'Date,User,Message\n2026-11-29,"테스트, 사용자",'
  const ending = '끝,""인용""😀'
  const text = prefix + '"' + '과거'.repeat(100) + ending + '"\n'
  const expected = prefix + '"' + ending + '"\n'
  assert.equal(trimChatCsv(text, size(expected)), expected)
  assert.equal(trimChatCsv(text, size(expected) + 1), expected)
  assert.ok(!trimChatCsv(text, size(expected) - 1).includes('�'))
})

test('handles an unquoted oversized message, LF/CRLF and a missing final newline', () => {
  for (const newline of ['\n', '\r\n']) {
    const prefix = `Date,User,Message${newline}2026-11-29,테스트,`
    const text = prefix + '과거'.repeat(100) + '최근😀'
    const expected = prefix + '"최근😀"'
    assert.equal(trimChatCsv(text, size(expected)), expected)
  }
})

test('rejects malformed oversized CSV rather than sending broken rows', () => {
  for (const row of ['date,user,"unterminated', 'date,user,bad"quote', 'date,user,"closed"extra']) {
    assert.throws(() => trimChatCsv('Date,User,Message\n' + row, 10), /CSV 형식/)
  }
  assert.throws(() => trimChatCsv('Date,User,Message', 10), /대화 행/)
  assert.throws(() => trimChatCsv('Date,User,Message\ndate,user,message', 10), /헤더/)
})
