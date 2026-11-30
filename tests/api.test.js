import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { build, createServer } from 'vite'
import axios from 'axios'
import { mockAxios } from './helpers/mockAxios.js'
import * as api from '../src/api/wikis.js'
import { wikiDeleteAction, pageCreateAction, pageEditAction, uploadAction } from '../src/api/routeHandlers.js'

import { createQueryClient, editPageQuery, generationQuery, pagesQuery } from '../src/api/queries.js'

const client = createQueryClient()
const originalAdapter = axios.defaults.adapter
const calls = []
function respond(data, status = 200) {
  calls.length = 0
  mockAxios(async (url, options) => {
    calls.push({ url, ...options })
    return status === 204 ? new Response(null, { status }) : Response.json(data, { status })
  })
}
afterEach(() => { axios.defaults.adapter = originalAdapter; client.clear() })

const wiki = { id: 'team/42', name: '테스트 위키', hasPassword: false }
const page = { id: 'page/1', title: '문서', category: 'EVENT', content: '소개\r\n## 개요\r\n원본\r\n## 일정\r\n유지\r\n', version: 3 }

test('all API functions use the configured base, encoded IDs and credentialed requests', async () => {
  const w = '/wikis/team%2F42'
  const p = `${w}/pages/page%2F1`
  const cases = [
    [() => api.createWiki({ name: wiki.name }), 'POST', '/wikis', wiki, { name: wiki.name }],
    [() => api.getWiki(wiki.id), 'GET', w, wiki],
    [() => api.updateWiki(wiki.id, { name: '수정' }), 'PATCH', w, wiki, { name: '수정' }],
    [() => api.deleteWiki(wiki.id), 'DELETE', w, undefined],
    [() => api.unlockWiki(wiki.id, 'test'), 'POST', `${w}/unlock`, undefined, { password: 'test' }],
    [() => api.getChats(wiki.id), 'GET', `${w}/chats`, { chats: [] }],
    [() => api.generatePages(wiki.id, { chatIds: ['chat'], mode: 'MERGE' }), 'POST', `${w}/generations`, { jobId: 'job' }, { chatIds: ['chat'], mode: 'MERGE' }],
    [() => api.getGeneration(wiki.id, 'job/1'), 'GET', `${w}/generations/job%2F1`, { status: 'PENDING' }],
    [() => api.getPages(wiki.id), 'GET', `${w}/pages`, { pages: [] }],
    [() => api.createPage(wiki.id, page), 'POST', `${w}/pages`, page, page],
    [() => api.getPage(wiki.id, page.id), 'GET', p, page],
    [() => api.updatePage(wiki.id, page.id, { content: '', version: 3 }), 'PATCH', p, page, { content: '', version: 3 }],
    [() => api.deletePage(wiki.id, page.id), 'DELETE', p, undefined],
  ]
  for (const [invoke, method, path, result, body] of cases) {
    respond(result, result === undefined ? 204 : 200)
    assert.deepEqual(await invoke(), result)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, `${api.API_BASE_URL}${path}`)
    assert.equal(calls[0].method, method)
    assert.equal(calls[0].withCredentials, true)
    assert.equal(calls[0].withXSRFToken, false)
    assert.equal(calls[0].data, body === undefined ? undefined : JSON.stringify(body))
  }
})

test('upload sends the original file as multipart without a manual content type', async () => {
  respond({ id: 'chat' }, 201)
  const file = new File(['Synthetic test'], 'test.txt', { type: 'text/plain' })
  await api.uploadChat(wiki.id, file)
  assert.equal(calls[0].url, `${api.API_BASE_URL}/wikis/team%2F42/chats`)
  assert.equal(calls[0].data.get('file'), file)
  assert.equal(calls[0].headers.toJSON()['Content-Type'], undefined)
})

test('API errors preserve status and code, including non-JSON proxy errors', async () => {
  respond({ code: 'CONFLICT', message: '충돌' }, 409)
  await assert.rejects(api.updatePage(wiki.id, page.id, {}), { message: '충돌', status: 409, code: 'CONFLICT' })
  mockAxios(async () => new Response('<html>Bad Gateway</html>', { status: 502 }))
  await assert.rejects(api.getWiki(wiki.id), { status: 502, message: 'API 요청에 실패했습니다. (502)' })
  for (const body of ['invalid', '', 'null']) {
    mockAxios(async () => new Response(body))
    await assert.rejects(api.getWiki(wiki.id), /올바른 JSON/)
  }
  mockAxios(async () => { throw new TypeError('Network failure') })
  await assert.rejects(api.getWiki(wiki.id), /Network failure/)
})

test('valid JSON response values are preserved regardless of content type', async () => {
  for (const value of ['text', false, 0, [], { chats: [] }]) {
    mockAxios(async () => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'text/plain' } }))
    assert.deepEqual(await api.getChats(wiki.id), value)
  }
})

test('wiki responses are validated before updating recent history', async (t) => {
  const writes = []
  const originalWindow = globalThis.window
  t.after(() => {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  })
  globalThis.window = { localStorage: {
    getItem: () => '["existing"]',
    setItem: (...args) => writes.push(args),
  } }
  for (const invalid of [[], {}, { ...wiki, id: ' ' }, { ...wiki, name: null },
    { ...wiki, name: 'x'.repeat(101) }, { ...wiki, hasPassword: 'false' },
    { ...wiki, updatedAt: 'not-a-date' }, { ...wiki, pageCount: -1 },
    { ...wiki, pageCount: 1.5 }, { ...wiki, pageCount: '2' }]) {
    for (const invoke of [() => api.getWiki(wiki.id), () => api.createWiki({ name: '위키' }),
      () => api.updateWiki(wiki.id, { name: '변경' })]) {
      respond(invalid)
      await assert.rejects(invoke(), { message: '위키 응답 형식이 올바르지 않습니다.' })
    }
  }
  assert.deepEqual(writes, [])
  respond(wiki, 204)
  await assert.rejects(api.getWiki(wiki.id), /위키 응답 형식/)
  const valid = { ...wiki, pageCount: 0, extra: 'preserved', updatedAt: null }
  respond(valid)
  assert.deepEqual(await api.getWiki(wiki.id), valid)
  assert.deepEqual(JSON.parse(writes[0][1]), [wiki.id, 'existing'])
})

test('invalid page lists never replace cached documents', async () => {
  const options = { ...pagesQuery(wiki.id, client), staleTime: 0 }
  const valid = { pages: [{ id: 'page', title: '문서', category: null, updatedAt: '2026-11-20T00:00:00Z' }] }
  respond(valid)
  const cached = await client.fetchQuery(options)
  for (const invalid of [{}, { pages: null }, { pages: {} }, { pages: [null] },
    { pages: [{ title: '문서' }] }, { pages: [{ id: 'page', title: {} }] },
    { pages: [{ id: 'page', title: '문서', category: [] }] },
    { pages: [{ id: 'page', title: '문서', updatedAt: 'invalid' }] }]) {
    respond(invalid)
    await assert.rejects(client.fetchQuery(options), /문서 목록 응답 형식/)
    assert.deepEqual(client.getQueryData(options.queryKey), cached)
  }
  respond({ pages: [] })
  assert.deepEqual(await api.getPages(wiki.id), { pages: [] })
})

test('generation response validation rejects missing IDs and invalid counts before side effects', async () => {
  for (const invalid of [{}, { jobId: null }, { jobId: '' }, { jobId: 'job', status: 'UNKNOWN' }]) {
    respond(invalid)
    await assert.rejects(api.generatePages(wiki.id, {}), /생성 요청 응답 형식/)
  }
  const pagesKey = ['wiki', wiki.id, 'pages']
  client.setQueryData(pagesKey, [page])
  const options = { ...generationQuery(wiki.id, 'job', client), staleTime: 0 }
  for (const invalid of [{}, { status: 'UNKNOWN' }, { status: 'COMPLETED' },
    { status: 'COMPLETED', createdPages: '1', updatedPages: 0 },
    { status: 'COMPLETED', createdPages: -1, updatedPages: 0 },
    { status: 'COMPLETED', createdPages: 1.5, updatedPages: 0 },
    { status: 'PROCESSING', updatedPages: null }]) {
    respond(invalid)
    await assert.rejects(client.fetchQuery(options), /생성 작업 상태 응답 형식/)
    assert.equal(client.getQueryState(pagesKey).isInvalidated, false)
    assert.equal(options.refetchInterval({ state: { error: new Error('invalid response') } }), false)
  }
  respond({ status: 'COMPLETED', createdPages: 0, updatedPages: 0 })
  await client.fetchQuery(options)
  assert.equal(client.getQueryState(pagesKey).isInvalidated, true)
})

test('development requests log each outcome once without exposing payloads or server messages', async (t) => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'gdgocwiki-api-vite-'))
  const server = await createServer({ cacheDir, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  t.after(async () => { await server.close(); await rm(cacheDir, { recursive: true, force: true }) })
  const api = await server.ssrLoadModule('/src/api/wikis.js')
  const info = t.mock.method(console, 'info', () => {})
  const error = t.mock.method(console, 'error', () => {})
  respond({ chats: [] })
  await api.getChats('test')
  respond(undefined, 204)
  await api.unlockWiki('test', 'secret-password')
  respond({ message: 'private server message', code: 'LOCKED' }, 401)
  await assert.rejects(api.unlockWiki('test', 'secret-password'), { status: 401, code: 'LOCKED' })
  mockAxios(async () => new Response('invalid'))
  await assert.rejects(api.getChats('test'), /올바른 JSON/)
  const networkError = new Error('private network details')
  mockAxios(async () => { throw networkError })
  await assert.rejects(api.getChats('test'), (value) => value === networkError)
  assert.deepEqual(info.mock.calls.map(({ arguments: args }) => args), [
    ['[API 성공] GET /wikis/test/chats (200)'],
    ['[API 성공] POST /wikis/test/unlock (204)'],
  ])
  assert.deepEqual(error.mock.calls.map(({ arguments: args }) => args), [
    ['[API 실패] POST /wikis/test/unlock (401)'],
    ['[API 실패] GET /wikis/test/chats (200)'],
    ['[API 실패] GET /wikis/test/chats (응답 없음)'],
  ])
})

test('production logging is silent for successful and failed API requests', async (t) => {
  const originalNodeEnv = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  t.after(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = originalNodeEnv
  })
  const [bundle] = await build({
    configFile: false,
    logLevel: 'silent',
    build: { write: false, minify: false, lib: { entry: 'src/api/logApiResult.js', formats: ['es'] } },
  })
  const code = bundle.output.find((entry) => entry.type === 'chunk').code
  const { logApiResult } = await import(`data:text/javascript,${encodeURIComponent(code)}`)
  const info = t.mock.method(console, 'info', () => {})
  const error = t.mock.method(console, 'error', () => {})
  logApiResult({ method: 'GET', path: '/wikis/test', status: 200, success: true })
  logApiResult({ method: 'GET', path: '/wikis/test', status: 500, success: false })
  assert.equal(info.mock.callCount(), 0)
  assert.equal(error.mock.callCount(), 0)
  assert.doesNotMatch(code, /\[API|console\.(info|error)/)
})

test('generation polling only reads server-owned work and rejects invalid statuses', async () => {
  for (const status of ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED']) {
    const job = { status, createdPages: 2, updatedPages: 0, pages: [page] }
    respond(job)
    assert.deepEqual(await client.fetchQuery({ ...generationQuery(wiki.id, 'job', client), staleTime: 0 }), job)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].method, 'GET')
  }
  respond({ status: 'UNKNOWN' })
  await assert.rejects(client.fetchQuery({ ...generationQuery(wiki.id, 'job', client), staleTime: 0 }), /상태/)
})

function editRequest(content, version = 3) {
  return new Request('http://localhost/edit?section=section-1', { method: 'POST', body: new URLSearchParams({ content, version }) })
}

test('editing saves a trimmed document title with content and rejects invalid titles before requesting', async () => {
  const writes = []
  const params = { wikiId: wiki.id, pagesId: page.id }
  mockAxios(async (url, options) => {
    if (options.method === 'PATCH') writes.push(JSON.parse(options.data))
    return Response.json(page)
  })
  const submit = (title, section = '') => pageEditAction({ params, request: new Request(`http://localhost/edit${section}`, {
    method: 'POST', body: new URLSearchParams({ title, content: '## 변경\n본문', version: 3 }),
  }) }, client)
  assert.equal((await submit('  새 문서 제목  ')).status, 302)
  assert.deepEqual(writes[0], { title: '새 문서 제목', content: '## 변경\n본문', version: 3 })
  assert.equal((await submit('섹션 편집 중 제목 변경', '?section=section-1')).status, 302)
  assert.deepEqual(writes[1], { title: '섹션 편집 중 제목 변경', content: '소개\r\n## 변경\n본문\n## 일정\r\n유지\r\n', version: 3 })
  for (const title of ['', '   ', '가'.repeat(101)]) assert.match((await submit(title)).error, /1~100자/)
  assert.equal(writes.length, 2)
})

test('confirmed deletion clears document caches and redirects; failure preserves cached data', async () => {
  const params = { wikiId: wiki.id, pagesId: page.id }
  const detailKey = ['wiki', wiki.id, 'pages', page.id]
  const listKey = ['wiki', wiki.id, 'pages']
  const titlesKey = ['wiki', wiki.id, 'page-titles']
  client.setQueryData(detailKey, page)
  client.setQueryData([...detailKey, 'edit', null], { page, editContent: page.content })
  client.setQueryData(listKey, [page])
  client.setQueryData(titlesKey, [page])
  const submit = () => pageEditAction({ params, request: new Request('http://localhost/edit', {
    method: 'POST', body: new URLSearchParams({ intent: 'delete' }),
  }) }, client)
  respond({ message: '삭제 권한이 없습니다.' }, 403)
  assert.equal((await submit()).error, '삭제 권한이 없습니다.')
  assert.deepEqual(client.getQueryData(detailKey), page)
  assert.equal(client.getQueryState(listKey).isInvalidated, false)
  respond(undefined, 204)
  const response = await submit()
  assert.equal(response.headers.get('Location'), '/wiki/team%2F42')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, 'DELETE')
  assert.equal(calls[0].url, `${api.API_BASE_URL}/wikis/team%2F42/pages/page%2F1`)
  assert.equal(client.getQueryData(detailKey), undefined)
  assert.equal(client.getQueryData([...detailKey, 'edit', null]), undefined)
  assert.equal(client.getQueryState(listKey).isInvalidated, true)
  assert.equal(client.getQueryState(titlesKey).isInvalidated, true)
})

test('section editing preserves other sections and uses the loaded version', async () => {
  const params = { wikiId: wiki.id, pagesId: page.id }
  const writes = []
  mockAxios(async (url, options) => {
    if (options.method === 'PATCH') writes.push(JSON.parse(options.data))
    return Response.json(url.endsWith('/pages/page%2F1') ? page : wiki)
  })
  const loaded = await client.fetchQuery(editPageQuery(wiki.id, page.id, 'section-1'))
  assert.equal(loaded.editContent, '## 개요\r\n원본\r\n')
  const response = await pageEditAction({ params, request: editRequest('## 새 제목\n수정') }, client)
  assert.equal(response.status, 302)
  assert.deepEqual(writes, [{ content: '소개\r\n## 새 제목\n수정\n## 일정\r\n유지\r\n', version: 3 }])
  assert.match((await pageEditAction({ params, request: editRequest('## 변경\n내용', 2) }, client)).error, /다른 사용자/)
  assert.equal(writes.length, 1)
  mockAxios(async () => Response.json({ message: '저장 실패' }, { status: 500 }))
  assert.equal((await pageEditAction({ params, request: editRequest('## 변경\n내용') }, client)).error, '저장 실패')
})

test('section editing accepts only hash headings and preserves neighboring source', async () => {
  const original = { ...page, content: '소개\r\n## 개요\r\n원본\r\n===본문 표시===\r\n## 일정\r\n유지\r\n' }
  const writes = []
  mockAxios(async (url, options) => {
    if (options.method === 'PATCH') writes.push(JSON.parse(options.data))
    return Response.json(url.endsWith('/pages/page%2F1') ? original : wiki)
  })
  const params = { wikiId: wiki.id, pagesId: page.id }
  assert.equal((await client.fetchQuery(editPageQuery(wiki.id, page.id, 'section-1'))).editContent, '## 개요\r\n원본\r\n===본문 표시===\r\n')
  for (const content of ['== 새 제목 ==\n수정', '===새 제목===\n수정', '## 하나\n## 둘\n본문']) {
    const invalid = await pageEditAction({ params, request: editRequest(content) }, client)
    assert.match(invalid.error, /## 제목 하나/)
  }
  assert.deepEqual(writes, [])
  const response = await pageEditAction({ params, request: editRequest('## 새 제목\n- **수정**\n- ~~이전~~') }, client)
  assert.equal(response.status, 302)
  assert.deepEqual(writes, [{ content: '소개\r\n## 새 제목\n- **수정**\n- ~~이전~~\n## 일정\r\n유지\r\n', version: 3 }])
})

test('section editing accepts an extracted infobox and ignores headings inside fenced code', async () => {
  const info = '## 기본정보\r\n|항목|내용|\r\n|---|---|\r\n|이름|이전|\r\n'
  const overview = '## 개요\r\n본문\r\n'
  const original = { ...page, content: info + overview }
  const writes = []
  mockAxios(async (url, options) => {
    if (options.method === 'PATCH') writes.push(JSON.parse(options.data))
    return Response.json(original)
  })
  const params = { wikiId: wiki.id, pagesId: page.id }
  const updatedInfo = info.replace('이전', '**새 이름**')
  assert.equal((await pageEditAction({ params, request: editRequest(updatedInfo) }, client)).status, 302)
  assert.equal(writes[0].content, updatedInfo + overview)
  const content = '## 개요\n```md\n## 코드 제목\n```\n수정'
  const request = new Request('http://localhost/edit?section=section-2', { method: 'POST', body: new URLSearchParams({ content, version: 3 }) })
  assert.equal((await pageEditAction({ params, request }, client)).status, 302)
  assert.equal(writes[1].content, info + content)
})

test('upload action authenticates before upload and generation; invalid files send nothing', async () => {
  const form = new FormData()
  form.set('title', '테스트')
  form.set('password', 'test-password')
  form.set('chat', new File(['Synthetic integration test'], 'test.txt'))
  const methods = []
  mockAxios(async (url, options) => {
    methods.push(`${options.method} ${url}`)
    if (url.endsWith('/unlock')) return new Response(null, { status: 204 })
    return Response.json(url.endsWith('/generations') ? { jobId: 'job' } : url.endsWith('/chats') ? { id: 'chat' } : { id: 'created', name: '테스트' })
  })
  const submit = () => uploadAction({ request: new Request('http://localhost/', { method: 'POST', body: form }) }, client)
  assert.equal((await submit()).headers.get('Location'), '/wiki/created/generations/job')
  assert.deepEqual(client.getQueryData(['wiki', 'created', 'generations', 'job', 'upload']), { fileName: 'test.txt' })
  assert.deepEqual(methods.map(value => value.replace(api.API_BASE_URL, '')), ['POST /wikis', 'POST /wikis/created/unlock', 'POST /wikis/created/chats', 'POST /wikis/created/generations'])
  form.set('chat', new File(['bad'], 'test.exe'))
  methods.length = 0
  assert.ok((await submit()).error)
  assert.deepEqual(methods, [])
})

test('upload action sends the trimmed file even when given an oversized original', async () => {
  const recent = '2026년 11월 28일 오후 1:00, 테스트 : 최신 대화\n'
  const form = new FormData()
  form.set('title', '용량 테스트')
  form.set('chat', new File([
    '2026년 11월 27일 오후 1:00, 테스트 : ', '가'.repeat(1_800_000), '\n', recent,
  ], 'large.txt'))
  let uploaded = false
  mockAxios(async (url, options) => {
    if (url.endsWith('/chats')) {
      const file = options.data.get('file')
      assert.ok(file.size <= 5 * 1024 * 1024)
      assert.equal(await file.text(), recent)
      uploaded = true
    }
    return Response.json(url.endsWith('/generations') ? { jobId: 'job' } : url.endsWith('/chats') ? { id: 'chat' } : { id: 'created', name: '용량 테스트' })
  })
  const result = await uploadAction({ request: new Request('http://localhost/', { method: 'POST', body: form }) }, client)
  assert.equal(result.headers.get('Location'), '/wiki/created/generations/job')
  assert.equal(uploaded, true)
})

test('upload action sends CSV as a CSV file and trims only oversized inputs', async () => {
  const header = 'Date,User,Message\r\n'
  const recent = '2026-11-29,테스트,"최근 대화😀\r\n다음 줄"\r\n'
  for (const oversized of [false, true]) {
    const old = oversized ? `2026-11-28,테스트,"${'가'.repeat(1_800_000)}"\r\n` : ''
    const form = new FormData()
    form.set('title', 'CSV 테스트')
    form.set('chat', new File([header, old, recent], 'chat.csv', { type: 'text/csv' }))
    let uploaded = false
    mockAxios(async (url, options) => {
      if (url.endsWith('/chats')) {
        const file = options.data.get('file')
        assert.equal(file.name, 'chat.csv')
        assert.equal(file.type, 'text/csv')
        assert.equal(await file.text(), header + recent)
        assert.ok(file.size <= 5 * 1024 * 1024)
        uploaded = true
      }
      return Response.json(url.endsWith('/generations') ? { jobId: 'job' } : url.endsWith('/chats') ? { id: 'chat' } : { id: 'created' })
    })
    const result = await uploadAction({ request: new Request('http://localhost/', { method: 'POST', body: form }) }, client)
    assert.equal(result.headers.get('Location'), '/wiki/created/generations/job')
    assert.equal(uploaded, true)
  }
})

test('manual creation requires all fields, posts original content and refreshes caches only on success', async () => {
  const params = { wikiId: wiki.id }
  const key = ['wiki', wiki.id, 'pages']
  client.setQueryData(key, [page])
  const writes = []
  let fail = true
  mockAxios(async (url, options) => {
    assert.equal(url, `${api.API_BASE_URL}/wikis/team%2F42/pages`)
    assert.equal(options.method, 'POST')
    writes.push(JSON.parse(options.data))
    return fail ? Response.json({ message: '저장 실패' }, { status: 500 }) : Response.json(page, { status: 201 })
  })
  const submit = (values) => pageCreateAction({ params, request: new Request('http://localhost/new', {
    method: 'POST', body: new URLSearchParams(values),
  }) }, client)
  const values = { title: '  새 문서  ', category: '  결정 사항  ', content: '소개\n## 목표\n본문\n' }
  for (const field of ['title', 'category', 'content']) {
    assert.ok((await submit({ ...values, [field]: '   ' })).error)
    const missing = { ...values }
    delete missing[field]
    assert.ok((await submit(missing)).error)
  }
  assert.ok((await submit({ ...values, title: '가'.repeat(101) })).error)
  assert.ok((await submit({ ...values, content: '가'.repeat(2 * 1024 * 1024) })).error)
  assert.equal(writes.length, 0)
  assert.deepEqual(await submit(values), { error: '저장 실패' })
  assert.deepEqual(client.getQueryData(key), [page])
  assert.equal(client.getQueryState(key).isInvalidated, false)
  fail = false
  const response = await submit(values)
  assert.equal(response.headers.get('Location'), '/wiki/team%2F42')
  assert.deepEqual(writes[1], { title: '새 문서', category: '결정 사항', content: values.content })
  assert.equal(client.getQueryState(key).isInvalidated, true)
})

test('wiki deletion deduplicates selections, removes only successful records and caches, and supports retry', async () => {
  const originalWindow = globalThis.window
  const values = new Map([['conversation-wiki:recent-wikis:v1', JSON.stringify(['team/42', 'failed', 'missing'])]])
  globalThis.window = { localStorage: { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) } }
  const writes = []
  let fail = true
  mockAxios(async (url, options) => {
    assert.equal(options.method, 'DELETE')
    writes.push(url)
    if (url.endsWith('/missing')) return Response.json({ message: '이미 삭제됨' }, { status: 404 })
    if (url.endsWith('/failed') && fail) return Response.json({ message: '삭제 권한이 없습니다.' }, { status: 403 })
    return new Response(null, { status: 204 })
  })
  for (const id of ['team/42', 'failed', 'missing']) {
    client.setQueryData(['wiki', id], { id, name: id })
    client.setQueryData(['wiki', id, 'pages'], [page])
  }
  const submit = (ids) => {
    const form = new FormData()
    for (const id of ids) form.append('wikiIds', id)
    return wikiDeleteAction({ request: new Request('http://localhost/wikis', { method: 'POST', body: form }) }, client)
  }
  try {
    assert.ok((await submit([])).error)
    assert.ok((await submit(['unknown'])).error)
    assert.equal(writes.length, 0)
    const result = await submit(['team/42', 'failed', 'missing', 'team/42'])
    assert.deepEqual(result.deletedIds, ['team/42', 'missing'])
    assert.match(result.error, /1개 위키.*권한/)
    assert.equal(writes.length, 3)
    assert.ok(writes.some((url) => url.endsWith('/wikis/team%2F42')))
    assert.deepEqual(JSON.parse(values.get('conversation-wiki:recent-wikis:v1')), ['failed'])
    assert.equal(client.getQueryData(['wiki', 'team/42']), undefined)
    assert.equal(client.getQueryData(['wiki', 'team/42', 'pages']), undefined)
    assert.deepEqual(client.getQueryData(['wiki', 'failed', 'pages']), [page])
    fail = false
    assert.deepEqual(await submit(['failed']), { deletedIds: ['failed'], error: null })
    assert.equal(values.get('conversation-wiki:recent-wikis:v1'), '[]')
  } finally { globalThis.window = originalWindow }
})
