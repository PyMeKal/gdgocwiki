import assert from 'node:assert/strict'
import test from 'node:test'
import { parseWikiData } from '../src/utils/importWiki.js'
import { prepareWiki } from '../src/utils/wiki.js'

const descendants = (nodes) => nodes.flatMap((node) => typeof node === 'string' ? [] : [node, ...descendants(node.children ?? [])])
const prepare = (content) => prepareWiki(parseWikiData({ title: '문서', content }).wiki, {
  wikiId: 'team', pages: [{ title: '대상', id: 'target' }],
})

test('Markdown supports nested ordered lists, emphasis, code, tables and reference links across sections', () => {
  const prepared = prepare('소개 [링크][ref]\n## 본문\n### 소제목\n3. *기울임*\n   - **굵게**\n\n| 항목 | 내용 |\n| :--- | ---: |\n| 값 | ~~이전~~ |\n\n`인라인`\n\n```js\nconst value = 1\n```\n\n[ref]: https://example.com')
  const intro = descendants(prepared.description[0].nodes)
  const nodes = descendants(prepared.sections[0].blocks[0].nodes)
  assert.equal(intro.find((node) => node.tag === 'a').href, 'https://example.com')
  for (const tag of ['h3', 'ol', 'ul', 'em', 'strong', 'table', 'thead', 'tbody', 'del', 'pre', 'code']) assert.ok(nodes.some((node) => node.tag === tag), tag)
  assert.equal(nodes.find((node) => node.tag === 'ol').start, 3)
  assert.equal(nodes.find((node) => node.tag === 'th').align, 'left')
  assert.equal(nodes.find((node) => node.tag === 'td' && node.align === 'right').align, 'right')
})

test('wiki links and notes work inside Markdown but remain literal in code, escaped text and link destinations', () => {
  const prepared = prepare('## 본문\n**[[대상]][* 실제 주석]**\n\n| 항목 | 내용 |\n|---|---|\n| [[대상]] | [* 표 주석] |\n\n`[[코드]][* 코드 주석]`\n\n```\n[[코드]][* 펜스 주석]\n```\n\n\\[[이스케이프]] \\[* 이스케이프]\n\n[일반 링크](https://example.com/[[주소]])')
  const nodes = descendants(prepared.sections[0].blocks[0].nodes)
  assert.deepEqual(prepared.footnotes.map(({ content }) => content), ['실제 주석', '표 주석'])
  assert.equal(nodes.filter((node) => node.type === 'wikiLink').length, 2)
  assert.ok(nodes.filter((node) => node.type === 'wikiLink').every((node) => node.to === '/wiki/team/pages/target'))
  assert.equal(nodes.filter((node) => node.type === 'footnote').length, 2)
})

test('shared note definitions retain unique references, warnings and unused definitions', () => {
  const prepared = prepareWiki({ description: '[^shared] **[^shared]** [^missing]', sections: [], footnotes: [
    { id: 'shared', content: '공유 주석' }, { id: 'unused', content: '미사용 주석', url: 'https://example.com' },
  ] })
  assert.deepEqual(prepared.footnotes[0].references, ['footnote-ref-1', 'footnote-ref-1-2'])
  assert.equal(prepared.footnotes[1].content, '미사용 주석')
  assert.match(prepared.warnings[0], /정의되지 않은 주석/)
  assert.match(JSON.stringify(prepared.description), /\[\^missing\]/)
})
