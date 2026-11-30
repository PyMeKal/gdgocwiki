import MarkdownIt from 'markdown-it'

const markdown = new MarkdownIt({ html: false })

// 기존 ##제목 문서도 표준 Markdown과 같은 블록 경계로 처리합니다.
markdown.block.ruler.before('heading', 'wiki_heading', (state, line, endLine, silent) => {
  if (state.sCount[line] - state.blkIndent >= 4) return false
  const start = state.bMarks[line] + state.tShift[line]
  const match = /^##([^#\s][^\n]*)$/.exec(state.src.slice(start, state.eMarks[line]))
  if (!match) return false
  if (silent) return true
  state.line = line + 1
  const open = state.push('heading_open', 'h2', 1)
  open.markup = '##'
  open.map = [line, line + 1]
  const inline = state.push('inline', '', 0)
  inline.content = match[1].trim()
  inline.children = []
  state.push('heading_close', 'h2', -1)
  return true
}, { alt: ['paragraph', 'reference', 'blockquote'] })

markdown.inline.ruler.before('link', 'wiki_reference', (state, silent) => {
  if (state.src[state.pos] !== '[' || state.linkLevel > 0) return false
  const source = state.src.slice(state.pos, state.posMax)
  const match = /^(?:\[\[([^\r\n[\]]+)\]\]|\[\*\s+([^\]]+)\]|\[\^([a-zA-Z0-9_-]+)\])/.exec(source)
  if (!match) return false
  if (!silent) {
    const token = state.push('wiki_reference', '', 0)
    token.content = match[0]
    token.meta = { title: match[1]?.trim(), note: match[2]?.trim(), noteId: match[3] }
  }
  state.pos += match[0].length
  return true
})

export const parseMarkdown = (text) => markdown.parse(text, {})
export const parseInlineMarkdown = (text) => markdown.parseInline(text, {})[0].children

// 토큰의 줄 번호를 원문 위치에 연결해 CRLF와 공백까지 그대로 편집합니다.
export function getMarkdownSections(content, tokens = parseMarkdown(content)) {
  const offsets = [0]
  for (const match of content.matchAll(/\r\n|\r|\n/g)) offsets.push(match.index + match[0].length)
  return tokens.flatMap((token, index) => token.type === 'heading_open' && token.tag === 'h2' && token.level === 0 && token.markup === '##'
    ? [{ title: tokens[index + 1].content, start: offsets[token.map[0]], bodyStart: offsets[token.map[1]] ?? content.length, tokenIndex: index }]
    : [])
}

// HTML 문자열을 만들지 않고 React가 렌더링할 트리만 구성합니다.
export function markdownNodes(tokens, resolveReference) {
  const nodes = []
  const stack = [nodes]
  for (const token of tokens) {
    const children = stack.at(-1)
    if (token.nesting === -1) { stack.pop(); continue }
    if (token.type === 'inline') { children.push(...markdownNodes(token.children, resolveReference)); continue }
    if (token.type === 'text') { children.push(token.content); continue }
    if (token.type === 'wiki_reference') { children.push(resolveReference(token)); continue }
    if (token.type === 'softbreak') { children.push('\n'); continue }
    if (token.type === 'hardbreak') { children.push({ type: 'element', tag: 'br', children: [] }); continue }
    if (token.type === 'image') {
      children.push({ type: 'markdownImage', src: token.attrGet('src'), alt: token.children.map((child) => child.content).join(''), title: token.attrGet('title') })
      continue
    }
    if (['code_inline', 'code_block', 'fence'].includes(token.type)) {
      const code = { type: 'element', tag: 'code', children: [token.content] }
      children.push(token.type === 'code_inline' ? code : { type: 'element', tag: 'pre', children: [code] })
      continue
    }
    const node = { type: 'element', tag: token.hidden ? null : token.tag === 's' ? 'del' : token.tag, children: [] }
    if (token.tag === 'a') { node.href = token.attrGet('href'); node.title = token.attrGet('title') }
    if (token.tag === 'ol') node.start = Number(token.attrGet('start') ?? 1)
    if (['th', 'td'].includes(token.tag)) node.align = token.attrGet('style')?.match(/^text-align:(left|center|right)$/)?.[1]
    children.push(node)
    if (token.nesting === 1) stack.push(node.children)
  }
  return nodes
}
