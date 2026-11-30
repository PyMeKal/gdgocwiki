import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultWiki } from './fixtures/wiki.js'
import { prepareWiki, validateWiki } from '../src/utils/wiki.js'

function descendants(nodes) {
  return nodes.flatMap((node) => typeof node === 'string' ? [] : [node, ...descendants(node.children ?? [])])
}

test('footnotes are numbered in reading order across legacy paragraphs, lists and table cells', () => {
  const wiki = { sections: [{ id: 'example', title: '제목', blocks: [
    { type: 'paragraph', text: '본문[* 첫 주석] 이어지는 본문[* 두 번째]' },
    { type: 'list', items: ['목록[* 세 번째]'] },
    { type: 'table', rows: [['표[* 네 번째]', '다른 셀[* 다섯 번째]']] },
  ] }] }
  const original = structuredClone(wiki)
  const { sections, footnotes } = prepareWiki(wiki)
  assert.deepEqual(footnotes.map(({ number, content }) => [number, content]), [
    [1, '첫 주석'], [2, '두 번째'], [3, '세 번째'], [4, '네 번째'], [5, '다섯 번째'],
  ])
  assert.deepEqual(sections[0].blocks[0].text.filter((part) => typeof part !== 'string').map(({ referenceId }) => referenceId), ['footnote-ref-1', 'footnote-ref-2'])
  assert.deepEqual(wiki, original)
  wiki.sections[0].blocks[0].text = '수정[* 바뀐 내용] 미완성[* 닫히지 않은 주석'
  assert.equal(prepareWiki(wiki).footnotes[0].content, '바뀐 내용')
  wiki.sections[0].blocks[0].text = '주석을 삭제한 본문'
  assert.equal(prepareWiki(wiki).footnotes[0].content, '세 번째')
  assert.deepEqual(prepareWiki({ sections: [] }), { description: [{ type: 'markdown', nodes: [] }], sections: [], footnotes: [], infobox: undefined, warnings: [] })
})

test('wiki links resolve titles within the current wiki and preserve notes and incomplete input', () => {
  const wiki = { description: '소개 [[다른 문서]]', sections: [{ id: 'section-1', title: '개요', blocks: [
    { type: 'paragraph', text: '[[ 다른 문서 ]]와 [[없는 문서]][* 주석] [[javascript:alert(1)]] [[미완성' },
    { type: 'list', items: ['[[다른 문서]]'] },
    { type: 'table', rows: [['[[다른 문서]]']] },
  ] }] }
  const original = structuredClone(wiki)
  const prepared = prepareWiki(wiki, { wikiId: 'team/42', pages: [{ id: 'page/2', title: '다른 문서' }] })
  const target = { type: 'wikiLink', label: '다른 문서', to: '/wiki/team%2F42/pages/page%2F2' }
  assert.deepEqual(descendants(prepared.description[0].nodes).find((part) => part.type === 'wikiLink'), target)
  const parts = prepared.sections[0].blocks[0].text
  const links = parts.filter((part) => part.type === 'wikiLink')
  assert.deepEqual(links[0], target)
  assert.deepEqual(links[1], { type: 'wikiLink', label: '없는 문서', to: '/wiki/team%2F42?q=%EC%97%86%EB%8A%94%20%EB%AC%B8%EC%84%9C' })
  assert.match(links[2].to, /^\/wiki\/team%2F42\?q=javascript%3A/)
  assert.equal(parts.at(-1), ' [[미완성')
  assert.deepEqual(prepared.sections[0].blocks[1].items[0].find((part) => part.type === 'wikiLink'), target)
  assert.deepEqual(prepared.sections[0].blocks[2].rows[0][0].find((part) => part.type === 'wikiLink'), target)
  assert.deepEqual(wiki, original)
  assert.equal(prepareWiki(wiki).description[0].nodes[0].children.join(''), '소개 [[다른 문서]]')
})

test('one Markdown parser handles inline formatting in infoboxes and legacy blocks', () => {
  const wiki = {
    description: '**소개**',
    infobox: { title: '정보', placement: 'after-toc', fields: [{ label: '이름', value: '**[[다른 문서]][* 출처]**' }] },
    sections: [{ id: 'overview', title: '개요', blocks: [
      { type: 'paragraph', text: '~~이전 **내용**~~[* 본문 주석]' },
      { type: 'list', items: ['**목록 ~~수정~~**'] },
      { type: 'quote', text: '~~대화~~' },
      { type: 'table', rows: [['**표**']] },
    ] }],
  }
  const original = structuredClone(wiki)
  const result = prepareWiki(wiki, { wikiId: 'team', pages: [{ id: 'other', title: '다른 문서' }] })
  assert.ok(descendants(result.description[0].nodes).some((node) => node.tag === 'strong'))
  const info = descendants(result.infobox.fields[0].value)
  assert.ok(info.some((node) => node.tag === 'strong'))
  assert.deepEqual(info.find((node) => node.type === 'wikiLink'), { type: 'wikiLink', label: '다른 문서', to: '/wiki/team/pages/other' })
  assert.equal(info.find((node) => node.type === 'footnote').number, 1)
  const blocks = result.sections[0].blocks
  assert.ok(descendants(blocks[0].text).some((node) => node.tag === 'del'))
  assert.ok(descendants(blocks[1].items[0]).some((node) => node.tag === 'strong'))
  assert.ok(descendants(blocks[2].text).some((node) => node.tag === 'del'))
  assert.ok(descendants(blocks[3].rows[0][0]).some((node) => node.tag === 'strong'))
  assert.deepEqual(result.footnotes.map(({ content }) => content), ['출처', '본문 주석'])
  assert.deepEqual(wiki, original)
})

test('validates titles, unique section anchors and editable block shapes', () => {
  validateWiki(defaultWiki)
  validateWiki({ ...defaultWiki, sections: [] })
  const invalid = [
    null,
    { ...defaultWiki, title: ' ' },
    { ...defaultWiki, title: 'a'.repeat(101) },
    { ...defaultWiki, description: null },
    { ...defaultWiki, sections: null },
    { ...defaultWiki, sections: [defaultWiki.sections[0], defaultWiki.sections[0]] },
    ...[null, { id: 'bad anchor', title: '제목', blocks: [] }, { id: 'okay', title: null, blocks: [] },
      ...[null, { type: 'html', text: '<script>' }, { type: 'list', items: [1] },
        { type: 'table', caption: '표', header: true, rows: [] },
        { type: 'table', caption: '표', header: false, rows: [['a', 'b'], ['a']] },
      ].map((block) => ({ id: 'okay', title: '제목', blocks: [block] })),
    ].map((section) => ({ ...defaultWiki, sections: [section] })),
  ]
  for (const wiki of invalid) assert.throws(() => validateWiki(wiki))
})
