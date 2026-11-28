import { MAX_CHAT_FILE_BYTES } from './trimChatText.js'

const encoder = new TextEncoder()

function csvRows(text) {
  const rows = []
  let start = 0
  let fieldStart = 0
  let quoted = false
  let closed = false
  const invalid = () => { throw new Error('CSV 형식을 읽을 수 없습니다. 카카오톡에서 대화를 다시 내보내주세요.') }

  // 따옴표 안의 개행은 메시지 본문이므로 행 경계로 취급하지 않습니다.
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') i += 1
        else { quoted = false; closed = true }
      }
    } else if (char === ',') {
      fieldStart = i + 1
      closed = false
    } else if (char === '\r' || char === '\n') {
      const end = i
      if (char === '\r' && text[i + 1] === '\n') i += 1
      if (end > start) rows.push({ start, end, fieldStart, next: i + 1 })
      start = i + 1
      fieldStart = start
      closed = false
    } else if (char === '"' && i === fieldStart && !closed) {
      quoted = true
    } else if (char === '"' || closed) {
      invalid()
    }
  }
  if (quoted) invalid()
  if (start < text.length) rows.push({ start, end: text.length, fieldStart, next: text.length })
  return rows
}

export function trimChatCsv(text, maxBytes = MAX_CHAT_FILE_BYTES) {
  if (!Number.isInteger(maxBytes) || maxBytes <= 0) throw new Error('파일 크기 한도를 확인해주세요.')
  if (encoder.encode(text).length <= maxBytes) return text

  const rows = csvRows(text)
  if (rows.length < 2) throw new Error('CSV에서 대화 행을 찾을 수 없습니다.')
  const header = text.slice(0, rows[0].next)
  let low = 1
  let high = rows.length
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (encoder.encode(header + text.slice(rows[mid].start)).length <= maxBytes) high = mid
    else low = mid + 1
  }
  if (low < rows.length) return header + text.slice(rows[low].start)

  // 최신 행 하나만으로 한도를 넘으면 마지막 열(메시지)의 뒷부분만 남깁니다.
  const latest = rows.at(-1)
  const prefix = header + text.slice(latest.start, latest.fieldStart)
  const ending = text.slice(latest.end, latest.next)
  const field = text.slice(latest.fieldStart, latest.end)
  const message = field.startsWith('"') ? field.slice(1, -1).replace(/""/g, '"') : field
  const suffix = (start) => {
    // UTF-16 서로게이트 쌍의 중간에서 자르지 않습니다.
    if (start > 0 && /[\uDC00-\uDFFF]/.test(message[start] ?? '')) start += 1
    return prefix + '"' + message.slice(start).replace(/"/g, '""') + '"' + ending
  }
  if (encoder.encode(suffix(message.length)).length > maxBytes) {
    throw new Error('CSV의 헤더 또는 날짜·발신자 정보가 5MB를 초과합니다.')
  }
  low = 0
  high = message.length
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (encoder.encode(suffix(mid)).length <= maxBytes) high = mid
    else low = mid + 1
  }
  return suffix(low)
}
