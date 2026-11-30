import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { getPageSection, parseWikiData } from '../src/utils/importWiki.js'
import { prepareWiki, validateWiki } from '../src/utils/wiki.js'
import { isSafeUrl } from '../src/utils/wikiSchema.js'

const page = (content, extra = {}) => ({ title: '문서', category: 'EVENT', content, ...extra })

test('Markdown source is preserved while quotes, lists and inline extensions share one parser', () => {
  const content = '## 개요\r\n일반 문장 > 비교\r\n\r\n> 첫 대화\r\n> 둘째 대화\r\n\r\n* 목록\r\n\\> 일반 텍스트'
  const raw = page(content)
  const original = structuredClone(raw)
  const { wiki } = parseWikiData(raw)
  assert.equal(wiki.sections[0].blocks.length, 1)
  assert.equal(wiki.sections[0].blocks[0].type, 'markdown')
  assert.equal(wiki.sections[0].blocks[0].text, content.slice(content.indexOf('일반')))
  assert.deepEqual(raw, original)
  assert.equal(getPageSection(content, 'section-1').content, content)
})

test('conversation excerpts preserve wiki links and footnotes in both introduction and sections', () => {
  const { wiki } = parseWikiData(page('> 소개[* 소개 주석]\n## 개요\n> [[다른 문서]][* 대화 주석]\n\n본문[* 본문 주석]'))
  const prepared = prepareWiki(wiki, { wikiId: 'team', pages: [{ id: 'other', title: '다른 문서' }] })
  assert.equal(prepared.description[0].nodes[0].tag, 'blockquote')
  assert.deepEqual(prepared.footnotes.map(({ content }) => content), ['소개 주석', '대화 주석', '본문 주석'])
  assert.match(JSON.stringify(prepared.sections[0].blocks[0].nodes), /\/wiki\/team\/pages\/other/)
  assert.throws(() => validateWiki({ ...wiki, sections: [{ id: 'invalid', title: '', blocks: [{ type: 'markdown', text: 123 }] }] }))
})

test('basic information becomes an infobox and overview keeps its original editing anchor', () => {
  const content = '## 기본정보\n| 항목 | 내용 |\n|---|---|\n| 이름 | 박건휘 |\n| 나이 | 확인된 정보 없음 |\n| 출생 | 정보 없음 |\n| 직업 | 개발자 [[다른 문서]][* 직업 출처] |\n\n## 개요\n소개[* 본문 출처]\n## 활동\n활동 본문'
  const { wiki } = parseWikiData(page(content))
  const original = structuredClone(wiki)
  const prepared = prepareWiki(wiki, { wikiId: 'team', pages: [{ id: 'other', title: '다른 문서' }] })
  assert.equal(prepared.infobox.title, '문서')
  assert.equal(prepared.infobox.placement, 'after-toc')
  assert.deepEqual(prepared.infobox.fields.map(({ label }) => label), ['이름', '직업'])
  assert.deepEqual(prepared.infobox.fields[0].value, ['박건휘'])
  assert.equal(prepared.infobox.fields[1].value[1].type, 'wikiLink')
  assert.deepEqual(prepared.footnotes.map(({ content }) => content), ['직업 출처', '본문 출처'])
  assert.deepEqual(prepared.sections.map(({ id, number, title }) => [id, number, title]), [
    ['section-2', '1', '개요'], ['section-3', '2', '활동'],
  ])
  assert.equal(getPageSection(content, prepared.sections[0].id).content, '## 개요\n소개[* 본문 출처]\n')
  assert.deepEqual(structuredClone(wiki), original)
})

test('empty basic information is hidden while malformed tables and additional prose are preserved', () => {
  for (const heading of ['## 기본정보', '## 기본 정보', '##기본정보']) {
    const wiki = parseWikiData(page(`${heading}\r\n| 항목 | 내용 |\r\n|:---|---:|\r\n| 나이 | 확인된 정보 없음 |\r\n| 출생 | 정보 없음 |\r\n| 별명 | |\r\n## 개요\r\n본문`)).wiki
    const prepared = prepareWiki(wiki)
    assert.equal(prepared.infobox, undefined)
    assert.equal(prepared.sections[0].title, '개요')
    assert.equal(prepared.sections[0].number, '1')
  }
  for (const body of [
    '| 항목 | 내용 |\n|---|---|\n| 이름 | 값 | 추가 셀 |',
    '| 항목 | 내용 |\n|---|---|\n| 이름 | 값 |\n추가 설명',
    '일반 본문',
  ]) {
    const prepared = prepareWiki(parseWikiData(page(`## 기본정보\n${body}`)).wiki)
    assert.equal(prepared.infobox, undefined)
    assert.equal(prepared.sections[0].title, '기본정보')
  }
})

test('API JSON becomes a WikiDocument with numbered sections and category', async () => {
  const text = await readFile(new URL('../public/examples/wiki.json', import.meta.url), 'utf8')
  const raw = JSON.parse(text)
  const { wiki, warnings } = parseWikiData(raw)
  assert.deepEqual(warnings, [])
  assert.equal(wiki.title, raw.title)
  assert.equal(wiki.category, raw.category)
  assert.deepEqual(wiki.sections.map(({ title }) => title), ['개요', '일정', '참고'])
  assert.match(wiki.sections[0].blocks[0].text, /이 문단도 다음 제목 전까지/)
  assert.match(wiki.sections[1].blocks[0].text, /오전: 모임/)
  assert.deepEqual(prepareWiki(wiki).sections.map(({ number }) => number), ['1', '2', '3'])
  validateWiki(wiki)
})

test('only level-two heading lines split sections and every body character is preserved', () => {
  const body = '  첫 문단\r\n\r\n- 목록\r\n### 하위 제목은 본문\r\n문장 속 ## 기호\r\n'
  const raw = page(`머리말\r\n##개요\r\n${body}## 다음\r\n##마지막`)
  const copy = structuredClone(raw)
  const { wiki } = parseWikiData(raw)
  assert.equal(wiki.description, '머리말\r\n')
  assert.deepEqual(wiki.sections.map(({ title }) => title), ['개요', '다음', '마지막'])
  assert.equal(wiki.sections[0].blocks[0].text, body)
  assert.equal(wiki.sections[1].blocks[0].text, '')
  assert.equal(wiki.sections[2].blocks[0].text, '')
  assert.deepEqual(raw, copy)
  const repeated = parseWikiData(page('##동일\n하나\n##동일\n둘\n'))
  assert.equal(new Set(repeated.wiki.sections.map(({ id }) => id)).size, 2)
  assert.equal(parseWikiData(page('##개요\r본문\r##끝\r끝 본문')).wiki.sections[1].blocks[0].text, '끝 본문')
})

test('unheaded or empty content is preserved and unsupported fields are ignored', () => {
  const { wiki } = parseWikiData(page('제목 없는 본문\n  그대로', {
    description: '가져오지 않음', sections: [{ title: '가짜 섹션' }],
    infobox: { title: '가짜 정보' }, footnotes: [{ id: 'a', content: '가짜 주석' }],
    references: [{ url: 'javascript:bad' }],
  }))
  assert.equal(wiki.description, '제목 없는 본문\n  그대로')
  assert.deepEqual(wiki.sections, [])
  for (const key of ['infobox', 'footnotes', 'references']) assert.equal(wiki[key], undefined)
  assert.deepEqual(parseWikiData(page('')).wiki.sections, [])
  assert.equal(parseWikiData({ title: '분류 없음', content: '' }).wiki.category, '')
})

test('section editing uses the renderer boundaries and preserves the exact original source', () => {
  const content = '소개\r\n## 동일\r\n첫 본문\r\n### 하위 제목\r\n##동일\r\n둘째 본문\r\n##마지막'
  const first = getPageSection(content, 'section-1')
  assert.equal(first.content, '## 동일\r\n첫 본문\r\n### 하위 제목\r\n')
  assert.equal(getPageSection(content, 'section-2').content, '##동일\r\n둘째 본문\r\n')
  assert.equal(getPageSection(content, 'section-3').content, '##마지막')
  assert.equal(content.slice(first.start, first.end), first.content)
  for (const id of ['', 'section-0', 'section-4', 'section-01', 'invalid']) assert.throws(() => getPageSection(content, id), /섹션을 찾을 수 없습니다/)
  assert.throws(() => getPageSection('', 'section-1'), /섹션을 찾을 수 없습니다/)
})

test('equals headings remain plain text and never create editing boundaries', () => {
  const legacy = '== 개요 ==\r\n기존 본문\r\n=== 상세 ===\n상세 본문\n'
  const content = `${legacy}## 개요\n새 본문\n===본문 안의 표시===\n## 일정\n일정 본문`
  const { wiki } = parseWikiData(page(content))
  assert.equal(wiki.description, legacy)
  assert.deepEqual(wiki.sections.map(({ id, title }) => [id, title]), [['section-1', '개요'], ['section-2', '일정']])
  assert.equal(wiki.sections[0].blocks[0].text, '새 본문\n===본문 안의 표시===\n')
  assert.equal(getPageSection(content, 'section-1').content, '## 개요\n새 본문\n===본문 안의 표시===\n')
  assert.equal(getPageSection(content, 'section-2').content, '## 일정\n일정 본문')
  const oldOnly = parseWikiData(page(legacy)).wiki
  assert.deepEqual(oldOnly.sections, [])
  assert.equal(oldOnly.description, legacy)
  assert.throws(() => getPageSection(legacy, 'section-1'), /섹션을 찾을 수 없습니다/)
})

test('Markdown preserves raw list source, escapes and note order', () => {
  const content = '## 개요\r\n소개[* 주석]\r\n* 첫 항목 [[다른 문서]]\r\n* 둘째 항목[* 목록 주석]\n\n뒤 문단\r\\* 일반 텍스트'
  const raw = page(content)
  const { wiki } = parseWikiData(raw)
  assert.equal(wiki.sections[0].blocks[0].text, content.slice(content.indexOf('소개')))
  assert.equal(getPageSection(content, 'section-1').content, content)
  assert.equal(raw.content, content)
  assert.deepEqual(prepareWiki(wiki).footnotes.map(({ content }) => content), ['주석', '목록 주석'])
})

test('fenced, indented and nested headings do not become editable document sections', () => {
  const content = '소개\r\n```md\r\n## 코드 안\r\n[[가짜]][* 코드 주석]\r\n```\r\n##실제\r\n    ## 들여쓴 코드\r\n\r\n> ## 인용 제목\r\n\r\n- 항목\r\n  ## 목록 제목\r\n\r\n~~~\r\n## 다른 코드\r\n~~~\r\n## 마지막\r\n끝'
  const { wiki } = parseWikiData(page(content))
  assert.deepEqual(wiki.sections.map(({ id, title }) => [id, title]), [['section-1', '실제'], ['section-2', '마지막']])
  assert.equal(getPageSection(content, 'section-1').content, content.slice(content.indexOf('##실제'), content.indexOf('## 마지막')))
  assert.equal(getPageSection(content, 'section-2').content, '## 마지막\r\n끝')
  assert.deepEqual(prepareWiki(wiki).footnotes, [])
})

test('invalid API fields and oversized content fail before replacing a document', () => {
  for (const raw of [null, [], {}, page('', { title: 1 }), page('', { title: ' ' }), page('', { title: 'a'.repeat(101) }),
    page(null), page(123), page('', { category: {} })]) assert.throws(() => parseWikiData(raw))
  assert.throws(() => parseWikiData(page('a'.repeat(5 * 1024 * 1024 + 1))), /5MB/)
  assert.equal(parseWikiData(page('##제목\n'.repeat(1000))).wiki.sections.length, 1000)
  assert.throws(() => parseWikiData(page('##제목\n'.repeat(1001))), /1,000/)
})

test('rejects unsafe protocols and validates stored image, link, infobox and source fields', () => {
  for (const url of ['javascript:alert(1)', 'java\nscript:alert(1)', 'data:image/svg+xml,bad', '//evil.test', '\\evil.test', 'https://good.test/ bad']) assert.equal(isSafeUrl(url), false, url)
  for (const url of ['https://example.com', 'http://example.com/a?q=1', '/favicon.svg', './image.png']) assert.equal(isSafeUrl(url), true, url)
  const { wiki } = parseWikiData(page(''))
  for (const patch of [
    { references: [{ url: 'javascript:bad', label: '악성' }] },
    { infobox: { title: '정보', placement: 'after-toc', fields: [], image: { src: 'data:bad', alt: '', caption: '' } } },
    { footnotes: [{ id: 'source', content: '내용', url: 'javascript:bad' }] },
    { sections: [{ id: 'footnote-1', title: '충돌', blocks: [] }] },
    { sections: [{ id: 'image', title: '이미지', blocks: [{ type: 'image', src: 'javascript:bad', alt: '', caption: '' }] }] },
  ]) assert.throws(() => validateWiki({ ...wiki, ...patch }))
})
