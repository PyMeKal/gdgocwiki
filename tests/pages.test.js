import { QueryClientProvider } from '@tanstack/react-query'
import { createQueryClient, wikiQuery, pagesQuery, pageQuery, pageTitlesQuery, editPageQuery, generationQuery } from '../src/api/queries.js'
import { getRecentWikiIds } from '../src/utils/recentWikis.js'
import axios from 'axios'
import { mockAxios } from './helpers/mockAxios.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router'
import { defaultWiki } from './fixtures/wiki.js'
import { parseWikiData } from '../src/utils/importWiki.js'

test('routes render API data, navigation, errors and safe documents', async (t) => {
  // 개발 서버와 병렬 테스트의 React 번들 캐시가 섞이지 않게 합니다.
  const cacheDir = await mkdtemp(join(tmpdir(), 'gdgocwiki-vite-'))
  const server = await createServer({ cacheDir, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const originalAdapter = axios.defaults.adapter
  const originalWindow = globalThis.window
  const wiki = { id: 'team-42', name: '테스트 위키', hasPassword: false, pageCount: 2 }
  const page = { id: 'page-17', title: '테스트 문서', category: 'EVENT', content: '## 개요\n본문[* 주석]\n## 일정\n일정 본문', version: 3, updatedAt: '2026-11-20T00:00:00Z' }
  const values = new Map()
  globalThis.window = { localStorage: { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) } }
  let status = 200
  let jobStatus = 'COMPLETED'
  mockAxios(async (url) => {
    const path = new URL(url, 'http://localhost').pathname.replace(/^\/api/, '')
    if (path === '/wikis/locked') return Response.json({ message: '인증 필요' }, { status: 401 })
    if (path === '/wikis/deleted') return Response.json({ message: '삭제된 위키' }, { status: 404 })
    if (status !== 200) return Response.json({ message: '조회 실패' }, { status })
    if (/^\/wikis\/recent-[1-4]$/.test(path)) return Response.json({ id: path.split('/').at(-1), name: path.split('/').at(-1) })
    if (path.includes('/generations/')) return Response.json({ status: jobStatus, createdPages: 1, updatedPages: 0 })
    if (path.endsWith('/pages/page-17')) return Response.json(page)
    if (path.endsWith('/pages')) return Response.json({ pages: [{ id: page.id, title: page.title, category: page.category }, { id: 'linked/page', title: '다른 문서', updatedAt: page.updatedAt }] })
    if (path === '/wikis/team-42') return Response.json(wiki)
    throw new Error(`Unexpected API request: ${path}`)
  })
  try {
    const { createRoutes } = await server.ssrLoadModule('/src/routes.jsx')
    async function renderPage(path) {
      const client = createQueryClient()
      const url = new URL(path, 'http://localhost')
      const parts = url.pathname.split('/').filter(Boolean)
      const load = (options) => client.fetchQuery(options).catch(() => {})
      if (parts[0] === 'wiki' && parts[1] === wiki.id) {
        if (parts[2] === 'pages') {
          if (parts[3] === 'new') await load(wikiQuery(wiki.id))
          else if (parts[4] === 'edit') await Promise.all([load(wikiQuery(wiki.id)), load(editPageQuery(wiki.id, page.id, url.searchParams.get('section')))])
          else await Promise.all([load(wikiQuery(wiki.id)), load(pageQuery(wiki.id, page.id)), ...(page.content.includes('[[') ? [load(pageTitlesQuery(wiki.id))] : [])])
        } else if (parts[2] === 'generations') {
          await load(generationQuery(wiki.id, parts[3], client))
          client.setQueryData(['wiki', wiki.id, 'generations', parts[3], 'upload'], { fileName: '우리 대화 <test>.txt' })
        }
        else if (parts.length === 2) await Promise.all([load(wikiQuery(wiki.id)), load(pagesQuery(wiki.id, client))])
      } else if (path === '/' || path === '/wikis') await Promise.all(getRecentWikiIds().map((id) => load(wikiQuery(id))))
      const router = createMemoryRouter(createRoutes(client), { initialEntries: [path] })
      try {
        return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(RouterProvider, { router })))
      } finally { router.dispose(); client.clear() }
    }
    const cases = [
      ['/', '함께 나눈 대화,'], ['/form', '페이지를 찾을 수 없습니다'],
      ['/wikis', '내 위키 목록'],
      ['/settings', '만드는 중입니다'],
      ['/wiki/team-42', '문서 2개'],
      ['/wiki/team-42/pages/new', '새 문서 만들기'],
      ['/wiki/team-42/import', '페이지를 찾을 수 없습니다'],
      ['/wiki/team-42/pages/page-17', '테스트 문서'],
      ['/wiki/team-42/pages/page-17/edit', '문서 편집'],
      ['/wiki/team-42/pages/page-17/edit?section=section-2', '섹션 편집'],
      ['/wiki/team-42/preview', '페이지를 찾을 수 없습니다'],
      ['/wiki/team-42/preview/edit', '페이지를 찾을 수 없습니다'],
      ['/unknown', '페이지를 찾을 수 없습니다'],
    ]
    for (const [path, heading] of cases) await t.test(path, async () => {
      const html = await renderPage(path)
      assert.ok(html.includes(heading))
      assert.equal((html.match(/class="site-header(?: article-site-header)?"/g) || []).length, 1)
      assert.equal((html.match(/class="bottom-navigation"/g) || []).length, 1)
      assert.equal((html.match(/<title>/g) || []).length, 1)
      assert.match(html, /href="\/wikis"/)
      const bottomNavigation = html.match(/<nav class="bottom-navigation"[\s\S]*?<\/nav>/)?.[0]
      assert.equal((bottomNavigation.match(/<a /g) ?? []).length, 3)
      assert.doesNotMatch(bottomNavigation, /찾아보기|aria-disabled/)
      assert.match(bottomNavigation, /href="\/settings"/)
      if (path === '/settings') assert.match(bottomNavigation, /aria-current="page" href="\/settings"/)

      for (const label of ['위키 생성', '위키 목록', '설정']) assert.ok(html.includes(label))
      assert.doesNotMatch(html, /Good chats|My wikis|PUBLIC WIKI|PRIVATE WIKI|Search this wiki|Last edited:|Generate my wiki/)
      if (path.startsWith('/wiki/team-42/pages/') && !path.endsWith('/new')) assert.match(html, /class="brand" aria-label="내 위키 목록" href="\/wikis"/)
      if (path === '/wiki/team-42') assert.match(html, /<a class="create-document-button" href="\/wiki\/team-42\/pages\/new"/)
      if (path === '/wiki/team-42/pages/new') {
        for (const name of ['title', 'category', 'content']) assert.match(html, new RegExp(`<[^>]+(?=[^>]*name="${name}")(?=[^>]*required)[^>]*>`))
        assert.match(html, /문서 목록으로 돌아가기/)
        assert.doesNotMatch(html, /article-site-header|이 문서 삭제/)
      }
      if (path.startsWith('/wiki/team-42/pages/page-17/edit')) {
        assert.match(html, /class="site-header article-site-header"/)
        assert.match(html, /테스트 위키에서 검색하기/)
        assert.match(html, /<nav class="wiki-page-tabs"[^>]*><a[^>]*href="\/wiki\/team-42\/pages\/page-17"[^>]*>문서<\/a>/)
        assert.match(html, /aria-current="page">편집/)
        assert.ok(html.indexOf('변경 사항 저장') < html.indexOf('id="edit-page-title"'))
        assert.ok(html.indexOf('>취소</a>') < html.indexOf('변경 사항 저장'))
        assert.match(html, /name="title"[^>]*value="테스트 문서"/)
        assert.match(html, /이 문서 삭제/)
        assert.match(html, /<dialog[^>]*aria-labelledby="delete-dialog-title"/)
        assert.match(html, /문서를 삭제할까요\?/)
      }
      for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(html.includes(`id="${target}"`))
      if (path.endsWith('?section=section-2')) {
        assert.match(html, /## 일정/)
        assert.doesNotMatch(html, /## 개요/)
      }
      if (path === '/wiki/team-42/pages/page-17') {
        assert.match(html, /href="\/wikis"[^>]*>홈<\/a>/)
        assert.match(html, /class="back-home" href="\/wikis"/)
        assert.match(html, /href="#section-1"/)
        assert.match(html, /pages\/page-17\/edit/)
        assert.doesNotMatch(html, /\/preview/)
      }
      if (path.startsWith('/wiki/team-42/pages/page-17')) {
        const tabs = html.match(/<nav class="wiki-page-tabs"[\s\S]*?<\/nav>/)?.[0]
        assert.ok(tabs)
        assert.match(tabs, />문서<.*>토론<.*>편집<.*aria-label="위키 URL 복사"/)
        assert.doesNotMatch(tabs, /변경 이력/)
        assert.match(tabs, /class="button share-icon-button"/)
        assert.match(tabs, /<img src="\/design\/share.svg" alt=""\/><\/button>/)
      }
    })
    await t.test('remembered wiki list and empty state', async () => {
      assert.match(await renderPage('/wikis'), /테스트 위키/)
      assert.match(await renderPage('/wikis'), /공개 위키 · 문서 2개/)
      wiki.hasPassword = true
      wiki.pageCount = 0
      try { assert.match(await renderPage('/wikis'), /비공개 위키 · 문서 0개/) } finally { wiki.hasPassword = false; wiki.pageCount = 2 }
      values.clear()
      assert.match(await renderPage('/wikis'), /아직 이 브라우저에 기록된/)
    })
    await t.test('home shows at most three recent wikis and password visibility controls', async () => {
      values.set('conversation-wiki:recent-wikis:v1', JSON.stringify(['recent-1', 'recent-2', 'recent-3', 'recent-4']))
      const html = await renderPage('/')
      assert.equal((html.match(/class="recent-wiki-card"/g) ?? []).length, 3)
      assert.equal(((await renderPage('/wikis')).match(/class="recent-wiki-card"/g) ?? []).length, 4)
      assert.match(html, /<input(?=[^>]*name="password")(?=[^>]*type="password")[^>]*>/)
      assert.match(html, /type="button"[^>]*aria-label="비밀번호 표시" aria-pressed="false"/)
      values.clear()
    })
    await t.test('API equals headings render linked contents and same-wiki article links', async () => {
      const original = page.content
      page.content = '소개 [[다른 문서]]\n* 소개 항목\n## 개요\n* [[다른 문서]]와 [[없는 문서]][* 주석]\n* 둘째 항목\n## 일정\n<script>bad()</script>'
      try {
        const html = await renderPage('/wiki/team-42/pages/page-17')
        assert.match(html, /<button class="toc-item" type="button" aria-controls="section-1">1\. 개요<\/button>/)
        assert.match(html, /<button class="toc-item" type="button" aria-controls="section-2">2\. 일정<\/button>/)
        assert.match(html, /<section id="section-1" class="wiki-section">/)
        assert.equal((html.match(/href="\/wiki\/team-42\/pages\/linked%2Fpage"/g) ?? []).length, 2)
        assert.match(html, /href="\/wiki\/team-42\?q=%EC%97%86%EB%8A%94%20%EB%AC%B8%EC%84%9C"/)
        assert.match(html, /aria-expanded="true" aria-controls="wiki-contents"/)
        assert.match(html, /id="wiki-contents"/)
        assert.match(html, /id="footnote-1"/)
        assert.match(html, /<ul class="content-list"><li class="wiki-text">소개 항목<\/li><\/ul>/)
        assert.match(html, /<ul class="content-list"><li class="wiki-text"><a[^>]+>다른 문서/)
        assert.match(html, /<li class="wiki-text">둘째 항목<\/li>/)
        assert.match(html, /&lt;script&gt;bad\(\)&lt;\/script&gt;/)
        assert.doesNotMatch(html, /===|\[\[|<script>/)
      } finally { page.content = original }
    })
    await t.test('remembered lists skip locked and deleted wikis', async () => {
      values.set('conversation-wiki:recent-wikis:v1', JSON.stringify([wiki.id, 'locked', 'deleted']))
      const html = await renderPage('/wikis')
      assert.match(html, /테스트 위키/)
      assert.doesNotMatch(html, /인증 필요|삭제된 위키|위키를 불러오지 못했습니다/)
      values.clear()
    })
    await t.test('server, authentication and missing resource errors are recoverable', async () => {
      status = 500
      assert.match(await renderPage('/wiki/team-42'), /다시 시도/)
      status = 401
      const authentication = await renderPage('/wiki/team-42')
      assert.match(authentication, /class="container wiki-auth-page"/)
      assert.match(authentication, /우리만의 이야기,<br\/>비밀번호로 열어봐요\./)
      assert.match(authentication, /src="\/design\/auth-lock.svg"/)
      const passwordInput = authentication.match(/<input[^>]*id="wiki-password"[^>]*>/)?.[0] ?? ''
      assert.match(passwordInput, /name="password"/)
      assert.match(passwordInput, /type="password"/)
      assert.match(passwordInput, /autoComplete="current-password"/)
      assert.match(authentication, /class="password-input"/)
      assert.match(authentication, /aria-label="비밀번호 표시" aria-pressed="false"/)
      assert.match(authentication, /비밀번호를 모르시나요/)
      assert.doesNotMatch(authentication, /다시 시도|인증 필요/)
      status = 404
      assert.match(await renderPage('/wiki/team-42'), /요청한 위키 또는 문서를 찾을 수 없습니다/)
      status = 200
    })
    await t.test('password authentication preserves safe errors and disables controls during submission', async () => {
      const { default: WikiPasswordAuth } = await server.ssrLoadModule('/src/components/auth/WikiPasswordAuth.jsx')
      const router = createMemoryRouter([{ path: '/', element: createElement(WikiPasswordAuth, { wikiName: '인증할 위키', busy: true, error: '<script>실패</script>' }) }])
      try {
        const html = renderToStaticMarkup(createElement(RouterProvider, { router }))
        assert.match(html, /인증할 위키/)
        assert.match(html, /aria-describedby="wiki-password-help wiki-password-error" aria-invalid="true"/)
        assert.match(html, /id="wiki-password-error" role="alert" class="upload-error">&lt;script&gt;실패&lt;\/script&gt;/)
        assert.equal((html.match(/disabled=""/g) || []).length, 3)
        assert.match(html, /확인 중…/)
      } finally { router.dispose() }
    })
    await t.test('generation states reflect server-owned jobs', async () => {
      for (const [state, text] of [['PENDING', '위키를 만들고 있습니다'], ['PROCESSING', '위키를 만들고 있습니다'], ['FAILED', '문서를 만들지 못했습니다'], ['COMPLETED', '다 제작되었습니다!']]) {
        jobStatus = state
        const html = await renderPage('/wiki/team-42/generations/job-1')
        assert.ok(html.includes(text))
        assert.equal(html.includes('>위키로 이동<'), state === 'COMPLETED')
        assert.match(html, /<a aria-current="page" href="\/"/)
        assert.equal(html.includes('aria-current="step"'), state === 'PENDING' || state === 'PROCESSING')
        assert.doesNotMatch(html, /design-collective\.txt|1\.8 MB|대화 다시 올리기|href="\/form"/)
        if (state === 'FAILED') {
          assert.match(html, /href="\/"[^>]*>홈으로 이동<\/a>/)
          assert.doesNotMatch(html, /generation-upload|generation-steps|generation-note/)
        } else assert.match(html, /우리 대화 &lt;test&gt;\.txt/)
      }
    })
    await t.test('documents render safely with sequential footnotes', async () => {
      const wiki = structuredClone(defaultWiki)
      wiki.title = '<script>alert("title")</script>'
      wiki.sections = [
        { id: 'custom', title: '수정한 목차', blocks: [
          { type: 'paragraph', text: '수정한 내용[* 수정한 주석 <script>bad()</script>]' },
          { type: 'list', items: ['수정한 목록[* 두 번째 주석]'] },
          { type: 'table', caption: '수정한 표', header: true, rows: [['열 제목'], ['수정한 셀[* 세 번째 주석]']] },
        ] },
      ]
      const { default: WikiDocument } = await server.ssrLoadModule('/src/components/wiki/WikiDocument.jsx')
      const html = renderToStaticMarkup(createElement(WikiDocument, { wiki }))
      assert.doesNotMatch(html, /<script>alert|<script>bad/)
      assert.match(html, /&lt;script&gt;/)
      assert.match(html, /aria-controls="custom">1\. 수정한 목차<\/button>/)
      assert.match(html, /id="custom"/)
      assert.match(html, /수정한 내용/)
      assert.match(html, /수정한 셀/)
      assert.match(html, /두 번째 주석/)
      assert.match(html, /세 번째 주석/)
      assert.match(html, /id="footnote-tooltip-3" role="tooltip" popover="auto">\[3\] 세 번째 주석/)
      assert.match(html, /id="footnote-tooltip-1" role="tooltip" popover="auto">\[1\] 수정한 주석 &lt;script&gt;bad\(\)&lt;\/script&gt;/)
      assert.doesNotMatch(html, /id="overview"|\[\*/)
      for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) {
        assert.ok(html.includes(`id="${target}"`), `missing anchor: ${target}`)
      }
    })

    await t.test('example JSON renders nested contents, infobox, images, shared footnotes and references', async () => {
      const { default: WikiDocument } = await server.ssrLoadModule('/src/components/wiki/WikiDocument.jsx')
      const wiki = JSON.parse(await readFile(new URL('./fixtures/wikiDocument.json', import.meta.url), 'utf8'))
      const html = renderToStaticMarkup(createElement(WikiDocument, { wiki }))
      assert.match(html, /aria-controls="details">1\.1\.1\. 세부 항목<\/button>/)
      assert.match(html, /<h4 class="wiki-section-heading">.*1\.1\.1\.<\/a> 세부 항목<\/h4>/)
      assert.ok(html.indexOf('class="toc"') < html.indexOf('class="wiki-infobox'))
      assert.ok(html.indexOf('class="wiki-infobox') < html.indexOf('class="wiki-sections"'))
      assert.match(html, /<th scope="row">예시 연도<\/th><td class="wiki-text">2026/)
      assert.match(html, /<td class="wiki-text">false<\/td>/)
      assert.match(html, /alt="대화위키 아이콘"/)
      assert.match(html, /id="footnote-tooltip-1-3"/)
      assert.equal((html.match(/id="footnote-1"/g) || []).length, 1)
      assert.match(html, /참고 자료/)
      const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1])
      assert.equal(new Set(ids).size, ids.length, 'duplicate DOM ids')
      for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(target), `missing anchor: ${target}`)
      for (const [, target] of html.matchAll(/aria-describedby="([^"]+)"/g)) assert.ok(ids.includes(target), `missing description: ${target}`)

      wiki.infobox.placement = 'top'
      const top = renderToStaticMarkup(createElement(WikiDocument, { wiki }))
      assert.ok(top.indexOf('class="wiki-infobox') < top.indexOf('class="toc"'))
      wiki.infobox.placement = 'right'
      assert.match(renderToStaticMarkup(createElement(WikiDocument, { wiki })), /class="wiki-infobox infobox-right"/)

    })

    await t.test('basic information renders through WikiInfobox with overview first in contents', async () => {
      const { default: WikiDocument } = await server.ssrLoadModule('/src/components/wiki/WikiDocument.jsx')
      const { wiki } = parseWikiData({ title: '박건휘', content: '## 기본정보\n| 항목 | 내용 |\n|---|---|\n| 이름 | 박건휘 |\n| 나이 | 확인된 정보 없음 |\n| 출생 | 정보 없음 |\n## 개요\n소개' })
      const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(WikiDocument, { wiki, editPath: '/edit' })))
      assert.match(html, /class="wiki-infobox infobox-after-toc"/)
      assert.match(html, /<th scope="row">이름<\/th><td class="wiki-text">박건휘<\/td>/)
      assert.match(html, /aria-controls="section-2">1\. 개요<\/button>/)
      assert.match(html, /href="\/edit\?section=section-2"/)
      assert.doesNotMatch(html, /기본정보|정보 없음|>나이<|>출생</)
      assert.ok(html.indexOf('class="toc"') < html.indexOf('class="wiki-infobox'))
      assert.ok(html.indexOf('class="wiki-infobox') < html.indexOf('class="wiki-sections"'))
    })

    await t.test('conversation excerpts render as safe reusable blockquotes with links and notes', async () => {
      const { default: WikiDocument } = await server.ssrLoadModule('/src/components/wiki/WikiDocument.jsx')
      const { wiki } = parseWikiData({ title: '대화', content: '> 소개 대화\n## 개요\n> 첫 줄 [[다른 문서]][* 출처]\n> <script>bad()</script>\n\n일반 본문' })
      const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(WikiDocument, { wiki, wikiId: 'team', pages: [{ id: 'other', title: '다른 문서' }] })))
      assert.equal((html.match(/<blockquote class="wiki-conversation-excerpt"/g) || []).length, 2)
      assert.match(html, /aria-label="원문 대화 발췌"/)
      assert.match(html, /href="\/wiki\/team\/pages\/other"/)
      assert.match(html, /id="footnote-ref-1"/)
      assert.match(html, /&lt;script&gt;bad\(\)&lt;\/script&gt;/)
      assert.match(html, /<\/blockquote><p class="wiki-text">일반 본문<\/p>/)
      assert.doesNotMatch(html, /<script>|&gt; 첫 줄|원문 보기/)
    })

    await t.test('markdown emphasis renders safely in infoboxes, lists and conversation excerpts', async () => {
      const { default: WikiDocument } = await server.ssrLoadModule('/src/components/wiki/WikiDocument.jsx')
      const { wiki } = parseWikiData({ title: '서식', content: '**소개**\n## 기본정보\n| 항목 | 내용 |\n|---|---|\n| 이름 | **홍길동** |\n## 개요\n**굵게 ~~취소~~**\n- **[[다른 문서]][* 출처]**\n- ~~<img src=x onerror=alert(1)>~~\n> ~~대화 **굵게**~~\n==섹션 아님==\n**미완성' })
      const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(WikiDocument, { wiki, wikiId: 'team', pages: [{ id: 'other', title: '다른 문서' }] })))
      assert.match(html, /<strong>소개<\/strong>/)
      assert.match(html, /<td class="wiki-text"><strong>홍길동<\/strong><\/td>/)
      assert.match(html, /<strong>굵게 <del>취소<\/del><\/strong>/)
      assert.match(html, /<ul class="content-list"><li class="wiki-text"><strong><a href="\/wiki\/team\/pages\/other"/)
      assert.match(html, /id="footnote-ref-1"/)
      assert.match(html, /<del>&lt;img src=x onerror=alert\(1\)&gt;<\/del>/)
      assert.match(html, /<del>대화 <strong>굵게<\/strong><\/del>/)
      assert.match(html, /==섹션 아님==\n\*\*미완성/)
      assert.doesNotMatch(html, /<img src=x|aria-controls="section-3"/)
    })

    await t.test('Markdown renders rich body content safely while keeping document sections and infobox components', async () => {
      const { default: WikiDocument } = await server.ssrLoadModule('/src/components/wiki/WikiDocument.jsx')
      const { wiki } = parseWikiData({ title: 'Markdown', content: '소개 *기울임*\n## 기본정보\n|항목|내용|\n|---|---|\n|이름|**홍길동**|\n## 본문\n### 소제목\n3. 순서\n   - [[대상]][* 주석]\n\n|항목|값|\n|---|---|\n|a|b|\n\n```html\n## 코드 제목\n<script>bad()</script>\n[[코드]][* 가짜]\n```\n\n[안전](https://example.com) [위험](javascript:alert(1))\n\n![이미지](https://example.com/image.png) ![위험](data:image/png;base64,bad)\n\n<img src=x onerror=alert(1)>' })
      const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(WikiDocument, { wiki, wikiId: 'team', pages: [{ id: 'target', title: '대상' }] })))
      assert.match(html, /<em>기울임<\/em>/)
      assert.match(html, /<h3>소제목<\/h3>/)
      assert.match(html, /<ol class="content-list" start="3">/)
      assert.match(html, /class="wiki-infobox infobox-after-toc"/)
      assert.match(html, /class="table-scroll" role="region" aria-label="본문 표"/)
      assert.match(html, /<pre><code>## 코드 제목\n&lt;script&gt;bad\(\)&lt;\/script&gt;/)
      assert.match(html, /href="\/wiki\/team\/pages\/target"/)
      assert.match(html, /href="https:\/\/example.com" target="_blank" rel="noopener noreferrer"/)
      assert.match(html, /src="https:\/\/example.com\/image.png"[^>]*loading="lazy" referrerPolicy="no-referrer"/)
      assert.doesNotMatch(html, /href="javascript:|src="data:|<script>|<img src=x|id="footnote-ref-2"|aria-controls="section-3"/)
    })

    await t.test('partial and hostile JSON displays supplied text without scripts or invented document data', async () => {
      const { default: WikiDocument } = await server.ssrLoadModule('/src/components/wiki/WikiDocument.jsx')
      const { wiki } = parseWikiData({ title: '<script>title()</script>', category: '<img src=x onerror=alert(1)>',
        content: '##<script>section()</script>\n<img src=x onerror=alert(1)>[^missing]',
        infobox: { fields: [{ label: '없음' }] }, references: [{ url: 'javascript:bad' }],
      })
      const html = renderToStaticMarkup(createElement(WikiDocument, { wiki }))
      assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/)
      assert.match(html, /\[\^missing\]/)
      assert.doesNotMatch(html, /<script|<img|javascript:|data:text\/html|wiki-infobox|부산|예시 문서/)
      const minimal = parseWikiData({ title: '제목만 있는 문서', content: '' }).wiki
      const minimalHtml = renderToStaticMarkup(createElement(WikiDocument, { wiki: minimal }))
      assert.match(minimalHtml, /<h1>제목만 있는 문서<\/h1>/)
      assert.doesNotMatch(minimalHtml, /class="toc"|wiki-infobox|참고 자료/)
    })
  } finally {
    axios.defaults.adapter = originalAdapter
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
    await server.close()
    await rm(cacheDir, { recursive: true, force: true })
  }
})
