import { validateWiki } from './wikiSchema.js'
import { getMarkdownSections, parseMarkdown } from './markdown.js'

const maxBytes = 5 * 1024 * 1024
export function getPageSection(content, sectionId) {
  const sections = getMarkdownSections(content)
  const index = sections.findIndex((_, index) => sectionId === `section-${index + 1}`)
  if (index < 0) throw new Error('편집할 섹션을 찾을 수 없습니다. 문서로 돌아가 다시 선택해주세요.')
  const start = sections[index].start
  const end = sections[index + 1]?.start ?? content.length
  return { start, end, content: content.slice(start, end) }
}

function basicInfoFields(section) {
  if (section.title.replace(/\s/g, '') !== '기본정보') return null
  const lines = section.blocks[0].text.trim().split(/\r\n|\n|\r/).filter((line) => line.trim())
  const rows = lines.map((line) => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '')
    .split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll('\\|', '|')))
  if (rows.length < 3 || rows.some((row) => row.length !== 2) ||
      rows[0][0] !== '항목' || rows[0][1] !== '내용' || !rows[1].every((cell) => /^:?-{3,}:?$/.test(cell))) return null
  return rows.slice(2).filter(([label, value]) => label && value && !/^(?:확인된)?정보없음$/.test(value.replace(/\s/g, '')))
    .map(([label, value]) => ({ label, value }))
}

// API 응답을 WikiDocument 구조로 변환합니다.
export function parseWikiData(raw) {
  if (!raw || Array.isArray(raw) || typeof raw !== 'object') throw new Error('JSON 최상위 값은 문서 객체여야 합니다.')
  if (typeof raw.title !== 'string' || !raw.title.trim() || raw.title.length > 100) throw new Error('JSON에 1~100자의 title이 필요합니다.')

  if (typeof raw.content !== 'string') throw new Error('JSON의 content는 문자열이어야 합니다.')
  if (new TextEncoder().encode(raw.content).length > maxBytes) throw new Error('본문은 5MB 이하로 입력해주세요.')
  if (raw.category !== undefined && typeof raw.category !== 'string') throw new Error('JSON의 category는 문자열이어야 합니다.')

  const wiki = { title: raw.title, category: raw.category ?? '', description: '', sections: [] }
  const tokens = parseMarkdown(raw.content)
  const headings = getMarkdownSections(raw.content, tokens)
  if (headings.length > 1000) throw new Error('섹션은 최대 1,000개까지 지원합니다.')
  wiki.description = raw.content.slice(0, headings[0]?.start ?? raw.content.length)
  wiki.descriptionTokens = tokens.slice(0, headings[0]?.tokenIndex ?? tokens.length)
  wiki.sections = headings.map((heading, index) => ({
    id: `section-${index + 1}`,
    title: heading.title,
    blocks: [{ type: 'markdown', text: raw.content.slice(heading.bodyStart, headings[index + 1]?.start ?? raw.content.length),
      tokens: tokens.slice(heading.tokenIndex + 3, headings[index + 1]?.tokenIndex ?? tokens.length) }],
  }))
  for (const [index, section] of wiki.sections.entries()) {
    const fields = basicInfoFields(section)
    if (fields === null) continue
    if (fields.length) wiki.infobox = { title: wiki.title, placement: 'after-toc', fields }
    wiki.sections = wiki.sections.filter((_, sectionIndex) => sectionIndex !== index)
    break
  }
  validateWiki(wiki)
  return { wiki, warnings: [] }
}
