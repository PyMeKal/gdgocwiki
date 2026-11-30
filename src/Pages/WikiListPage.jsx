import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useRecentWikis } from '../api/queries.js'
import WikiApiError from '../components/common/WikiApiError.jsx'
import Skeleton from 'react-loading-skeleton'
import { Link, useFetcher } from 'react-router'
import { wikiPath } from '../utils/paths.js'

export default function WikiListPage() {
  const client = useQueryClient()
  const { wikis, entries, isPending: loading, error } = useRecentWikis()
  const deletion = useFetcher()
  const deleting = deletion.state !== 'idle'
  const [managing, setManaging] = useState(false)
  const [selected, setSelected] = useState([])
  const [query, setQuery] = useState('')
  const [visibility, setVisibility] = useState('all')
  const [sort, setSort] = useState('newest')
  const selectedIds = selected.filter((id) => wikis.some((wiki) => wiki.id === id))
  const visibleEntries = entries.filter(({ wiki }) => !wiki || (
    wiki.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()) &&
    (visibility === 'all' || Boolean(wiki.hasPassword) === (visibility === 'private'))
  )).toSorted((a, b) => sort === 'title' ? (a.wiki?.name ?? '').localeCompare(b.wiki?.name ?? '', 'ko') :
    (Date.parse(b.wiki?.updatedAt) || 0) - (Date.parse(a.wiki?.updatedAt) || 0))
  if (error) return <WikiApiError error={error} onRetry={() => client.resetQueries({ queryKey: ['wiki'] })} />
  return (
    <>
      <title>내 위키 · 대화위키</title>
      <main id="main" className="container form-page wiki-home-page wiki-list-page" aria-busy={loading || deleting}>
        <section className="wiki-overview" aria-labelledby="wikis-title">
          <span className="wiki-visibility">나만의 지식 공간</span>
          <h1 id="wikis-title">내 위키</h1>
          <p>함께 나눈 대화, 다시 꺼내볼 수 있는 지식으로.</p>
          <div className="wiki-statistics"><div><strong>{loading ? <Skeleton width={30} /> : wikis.length}</strong><span>접근 가능한 위키</span></div></div>
        </section>
        <label className="wiki-search"><img src="/design/search.svg" alt="" /><input type="search" value={query} disabled={deleting} onChange={(event) => setQuery(event.target.value)} placeholder="내 위키 검색하기" aria-label="내 위키 검색하기" /></label>
        <div className="article-categories" role="group" aria-label="위키 공개 범위">
          {[['all', '전체 위키'], ['public', '공개'], ['private', '비공개']].map(([value, label]) => <button key={value} type="button" disabled={deleting} aria-pressed={visibility === value} onClick={() => setVisibility(value)}>{label}</button>)}
        </div>
        <section className="wiki-list-results" aria-labelledby="wiki-list-title" aria-busy={loading || deleting}>
          <div className="section-heading wiki-list-heading">
            <h2 id="wiki-list-title">내 위키 목록</h2>
            <div className="wiki-manage-heading"><span className="muted small">위키 {loading ? <Skeleton width={16} inline /> : wikis.length}개</span><button className={`button wiki-manage-toggle${managing ? ' active' : ''}`} type="button" aria-pressed={managing} disabled={loading || deleting} onClick={() => { setManaging(!managing); setSelected([]) }}>{managing ? '완료' : '관리'}</button></div>
          </div>
          <div className="sort-row"><label><span className="sr-only">위키 정렬</span><select value={sort} disabled={deleting} onChange={(event) => setSort(event.target.value)}><option value="newest">최근 수정순</option><option value="title">이름 가나다순</option></select></label></div>
          <deletion.Form method="post" action="/wikis" onSubmit={(event) => {
            if (!selectedIds.length || !window.confirm(`선택한 위키 ${selectedIds.length}개를 삭제할까요? 위키의 모든 문서가 삭제되며 되돌릴 수 없습니다.`)) event.preventDefault()
          }}>
            {selectedIds.map((id) => <input key={id} type="hidden" name="wikiIds" value={id} />)}
            {managing && <div className="wiki-manage-actions"><span role="status">{selectedIds.length}개 선택</span><button className="button danger-outline" type="submit" disabled={!selectedIds.length || deleting}>{deleting ? '삭제 중…' : '선택한 위키 삭제'}</button></div>}
            {deletion.data?.error && <p className="upload-error" role="alert">{deletion.data.error} 삭제하지 못한 위키는 목록에 남아 있습니다.</p>}
            {deletion.data?.deletedIds?.length > 0 && <p className="wiki-delete-status muted small" role="status">{deletion.data.deletedIds.length}개 위키를 삭제했습니다.</p>}
            {visibleEntries.length ? (
              <ul className="wiki-list" aria-label={loading ? '위키 목록 로딩 중' : '위키 목록'}>
                {visibleEntries.map(({ id, wiki }) => {
                  const Card = wiki ? managing ? 'label' : Link : 'div'
                  return <li key={id} data-wiki-id={id}>
                    <Card className={`recent-wiki-card${managing && wiki ? ' selectable-wiki-card' : ''}`} to={wiki && !managing ? wikiPath(wiki.id) : undefined}>
                      {managing && wiki ? <input type="checkbox" checked={selectedIds.includes(id)} disabled={deleting} aria-label={`${wiki.name} 선택`} onChange={(event) => setSelected((previous) => event.target.checked ? [...previous, id] : previous.filter((value) => value !== id))} /> : <span className="recent-wiki-icon"><img src="/design/bookInactive.svg" alt="" /></span>}
                      <span><strong title={wiki?.name}>{wiki ? wiki.name : <Skeleton width="70%" />}</strong><small>{wiki ? <>{wiki.hasPassword ? '비공개 위키' : '공개 위키'}{wiki.pageCount !== undefined ? ` · 문서 ${wiki.pageCount}개` : null}</> : <Skeleton width={120} />}</small></span>
                      {!managing && <img src="/design/recentArrow.svg" alt="" />}
                    </Card>
                  </li>
                })}
              </ul>
            ) : <p className="empty-results">{wikis.length ? '검색 결과가 없습니다.' : '아직 이 브라우저에 기록된 접근 가능한 위키가 없습니다. 새 위키를 만들어 대화를 모아보세요.'}</p>}
          </deletion.Form>
        </section>
        <p className="muted small wiki-list-description">이 브라우저에서 생성하거나 방문한 위키 중 지금 접근할 수 있는 위키를 모았어요.</p>
      </main>
    </>
  )
}
