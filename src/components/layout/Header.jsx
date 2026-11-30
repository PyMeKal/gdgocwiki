import { Link, useMatch } from 'react-router'

export default function Header() {
  const article = useMatch('/wiki/:wikiId/pages/:pagesId')
  return (
    <header className={`site-header${article ? ' article-site-header' : ''}`}>
      <div className="nav-inner">
        <Link className="brand" to="/" aria-label="Talkipedia 홈">
          <span className="brand-symbol"><img src="/design/talkipedia-symbol.png" alt="" /></span>
          <span className="brand-wordmark"><img src="/design/talkipedia-wordmark.png" alt="Talkipedia" /></span>
        </Link>
      </div>
    </header>
  )
}
