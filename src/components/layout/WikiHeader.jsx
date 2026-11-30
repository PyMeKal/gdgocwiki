import { useQuery } from '@tanstack/react-query'
import { Form, Link, useMatch, useSearchParams } from 'react-router'
import { wikiQuery } from '../../api/queries.js'
import { wikiPath } from '../../utils/paths.js'

export default function WikiHeader({ wikiId }) {
  const { data: wiki } = useQuery(wikiQuery(wikiId))
  const home = useMatch('/wiki/:wikiId')
  const [params, setParams] = useSearchParams()
  return (
    <header className="site-header article-site-header">
      <div className="nav-inner">
        <Link className="brand" to="/" aria-label="Talkipedia 홈">
          <span className="brand-symbol"><img src="/design/article-symbol.png" alt="" /></span>
          <span className="article-brand-wordmark" role="img" aria-label="Talkipedia" />
        </Link>
        <details className="wiki-header-menu">
          <summary aria-label="메뉴"><img src="/design/article-menu.svg" alt="" /></summary>
          <nav aria-label="위키 메뉴">
            <Link to={wikiPath(wikiId)}>위키 홈</Link>
            <Link to="/wikis">내 위키</Link>
          </nav>
        </details>
      </div>
      <Form className="wiki-header-search" method="get" action={wikiPath(wikiId)} role="search">
        <label className="sr-only" htmlFor="wiki-header-search">위키 문서 검색</label>
        <input key={home ? 'list' : 'article'} id="wiki-header-search" name="q" type="search" placeholder={wiki ? `${wiki.name}에서 검색하기` : '이 위키에서 검색'} value={home ? params.get('q') ?? '' : undefined} onChange={home ? (event) => setParams((current) => {
          const next = new URLSearchParams(current)
          if (event.target.value) next.set('q', event.target.value)
          else next.delete('q')
          return next
        }, { replace: true }) : undefined} />
        <button type="submit">검색</button>
      </Form>
    </header>
  )
}
