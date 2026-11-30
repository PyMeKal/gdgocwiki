import { Link, useLocation, useMatch } from 'react-router'

export default function BottomNavigation() {
  const match = useMatch('/wiki/:wikiId/*')
  const generation = useMatch('/wiki/:wikiId/generations/:jobId')
  const { pathname } = useLocation()
  const myWikis = pathname === '/wikis' || Boolean(match)
  const creating = pathname === '/' || pathname === '/form' || pathname.endsWith('/import') || Boolean(generation)
  return (
    <nav className="bottom-navigation" aria-label="주 메뉴">
      <div className="bottom-navigation-inner">
        <Link to="/" aria-current={creating ? 'page' : undefined}><img src={`/design/${creating ? 'navCreateActive' : 'navCreate'}.svg`} alt="" />위키 생성</Link>
        <Link to="/wikis" aria-current={myWikis && !creating ? 'page' : undefined}><img src={`/design/${myWikis && !creating ? 'navWikisActive' : 'navWikis'}.svg`} alt="" />위키 목록</Link>
        <Link to="/settings" aria-current={pathname === '/settings' ? 'page' : undefined}><img src={`/design/${pathname === '/settings' ? 'navSettingsActive' : 'navSettings'}.svg`} alt="" />설정</Link>
      </div>
    </nav>
  )
}
