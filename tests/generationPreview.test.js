import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { createServer } from 'vite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('development generation previews render every state without API queries or a query provider', async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'gdgocwiki-preview-'))
  const server = await createServer({ cacheDir, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { default: GenerationPage } = await server.ssrLoadModule('/src/Pages/GenerationPage.jsx')
    for (const [state, expected] of [
      ['LOADING', /react-loading-skeleton/],
      ['PENDING', /대화 속 중요한 내용을 찾고 있어요/],
      ['PROCESSING', /대화 속 중요한 내용을 찾고 있어요/],
      ['COMPLETED', /문서 4개를 저장했습니다/],
      ['FAILED', /문서를 만들지 못했습니다/],
    ]) {
      const router = createMemoryRouter([
        { path: '/wiki/:wikiId/generations/:jobId', element: createElement(GenerationPage) },
      ], { initialEntries: [`/wiki/demo/generations/demo?preview=${state}`] })
      try {
        // Query 훅이 실행되면 Provider가 없어 오류 화면으로 바뀝니다.
        const html = renderToStaticMarkup(createElement(RouterProvider, { router }))
        assert.match(html, expected)
        assert.match(html, /class="brand-symbol generation-book"><img src="\/design\/talkipedia-symbol.png"/)
        if (['LOADING', 'PENDING', 'PROCESSING'].includes(state)) {
          assert.match(html, /class="generation-clock"/)
          if (state !== 'LOADING') assert.match(html, /약 30초~2분/)
          assert.match(html, /var\(--color-accent\)/)
        } else assert.doesNotMatch(html, /class="generation-clock"/)
        assert.equal(html.includes('aria-current="step"'), state === 'PENDING' || state === 'PROCESSING')
        if (state !== 'FAILED') assert.match(html, /미리보기 대화.txt/)
        if (state === 'COMPLETED') assert.match(html, /href="\/wiki\/demo"/)
      } finally { router.dispose() }
    }
  } finally {
    await server.close()
    await rm(cacheDir, { recursive: true, force: true, maxRetries: 3 })
  }
})
