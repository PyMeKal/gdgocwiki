import { Link, useMatch } from 'react-router'
import WikiHeader from './WikiHeader.jsx'

export default function Header() {
  const article = useMatch('/wiki/:wikiId/pages/:pagesId/*')
  if (article) return <WikiHeader key={article.params.wikiId} wikiId={article.params.wikiId} />
  return (
    <header className="site-header">
      <div className="nav-inner">
        <Link className="brand" to="/" aria-label="Talkipedia 홈">
          <span className="brand-symbol"><img src="/design/talkipedia-symbol.png" alt="" /></span>
          <span className="brand-wordmark"><img src="/design/talkipedia-wordmark.png" alt="Talkipedia" /></span>
        </Link>
      </div>
    </header>
  )
}
