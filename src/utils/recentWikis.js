const storageKey = 'conversation-wiki:recent-wikis:v1'
const listeners = new Set()

function notifyRecentWikis() {
  for (const listener of listeners) listener()
}

function onStorage(event) {
  if (event.key === storageKey || event.key === null) notifyRecentWikis()
}

export function subscribeRecentWikis(listener) {
  if (!listeners.size) window.addEventListener('storage', onStorage)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (!listeners.size) window.removeEventListener('storage', onStorage)
  }
}

export function recentWikisSnapshot() {
  try { return window.localStorage.getItem(storageKey) ?? '[]' } catch { return '[]' }
}

export function getRecentWikiIds(snapshot = recentWikisSnapshot()) {
  try {
    const ids = JSON.parse(snapshot)
    return Array.isArray(ids) ? [...new Set(ids.filter((id) => typeof id === 'string' && id.trim()))] : []
  } catch {
    return []
  }
}

export function rememberWiki(wiki) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify([wiki.id, ...getRecentWikiIds().filter((id) => id !== wiki.id)]))
  } catch {
    // 최근 위키 기록 실패가 위키 생성·조회를 막지 않게 합니다.
  }
  notifyRecentWikis()
  return wiki
}

export function forgetWikis(ids) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(getRecentWikiIds().filter((id) => !ids.includes(id))))
  } catch {
    // 기록을 지우지 못해도 삭제된 위키는 다음 조회의 404 응답으로 목록에서 제외합니다.
  }
  notifyRecentWikis()
}
