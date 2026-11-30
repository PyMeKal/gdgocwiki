import { wikiPagePath, wikiPath } from './paths.js'
import { markdownNodes, parseInlineMarkdown, parseMarkdown } from './markdown.js'
export { validateWiki } from './wikiSchema.js'

// 저장 원본은 유지하고, 화면에 필요한 섹션 번호와 주석 참조 정보를 별도 객체에 구성합니다.
export function prepareWiki(wiki, { wikiId, pages = [] } = {}) {
  const footnotes = []
  const warnings = []
  const definitions = new Map((wiki.footnotes || []).map((note) => [note.id, note]))
  const shared = new Map()
  const pageIds = new Map(pages.map((page) => [page.title, page.id]))
  function reference(note) {
    // 주석 번호가 같아도 참조 위치마다 ID를 달리해 각각의 본문으로 돌아갈 수 있게 합니다.
    const referenceId = note.references.length === 0 ? `footnote-ref-${note.number}` : `footnote-ref-${note.number}-${note.references.length + 1}`
    note.references.push(referenceId)
    return { number: note.number, content: note.content, referenceId }
  }
  function addNote(content, url) {
    const note = { number: footnotes.length + 1, content, references: [] }
    if (url) note.url = url
    footnotes.push(note)
    return note
  }
  const resolveReference = (token) => {
    const { title, note: content, noteId } = token.meta
    if (title !== undefined) {
      if (!wikiId || !title) return token.content
      const pageId = pageIds.get(title)
      return { type: 'wikiLink', label: title,
        to: pageId ? wikiPagePath(wikiId, pageId) : `${wikiPath(wikiId)}?q=${encodeURIComponent(title)}` }
    }
    if (noteId) {
      const definition = definitions.get(noteId)
      if (!definition) {
        warnings.push(`정의되지 않은 주석 ${token.content}을 원문 그대로 표시합니다.`)
        return token.content
      }
      let note = shared.get(noteId)
      if (!note) { note = addNote(definition.content, definition.url); shared.set(noteId, note) }
      return { type: 'footnote', ...reference(note) }
    }
    return content ? { type: 'footnote', ...reference(addNote(content)) } : token.content
  }
  const annotate = (text) => markdownNodes(parseInlineMarkdown(text), resolveReference)
  // 정보 표가 본문보다 먼저 표시되므로 정보 표의 주석에 먼저 번호를 부여합니다.
  const infobox = wiki.infobox ? { ...wiki.infobox, fields: wiki.infobox.fields.map((field) => ({ ...field, value: annotate(field.value) })) } : undefined
  const description = [{ type: 'markdown', nodes: markdownNodes(wiki.descriptionTokens ?? parseMarkdown(wiki.description ?? ''), resolveReference) }]
  const visit = (nodes, prefix = '') => nodes.map((section, index) => ({
    ...section,
    number: prefix ? `${prefix}.${index + 1}` : `${index + 1}`,
    blocks: section.blocks.map((block) => {
      if (block.type === 'markdown') return { ...block, nodes: markdownNodes(block.tokens ?? parseMarkdown(block.text), resolveReference) }
      if (block.type === 'paragraph' || block.type === 'quote') return { ...block, text: annotate(block.text) }
      if (block.type === 'list') return { ...block, items: block.items.map(annotate) }
      if (block.type === 'table') return { ...block, rows: block.rows.map((row) => row.map(annotate)) }
      return block
    }),
    sections: visit(section.sections || [], prefix ? `${prefix}.${index + 1}` : `${index + 1}`),
  }))
  const sections = visit(wiki.sections)
  // 본문에서 사용하지 않은 정의도 참고용 주석으로 남겨 입력 정보를 잃지 않게 합니다.
  for (const definition of definitions.values()) {
    if (!shared.has(definition.id)) addNote(definition.content, definition.url)
  }
  return { description, sections, footnotes, infobox, warnings: [...new Set(warnings)] }
}
