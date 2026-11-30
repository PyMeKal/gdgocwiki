import { Link } from 'react-router'

export default function WikiPageTabs({ pagePath, editPath, editing = false, children }) {
  return (
    <nav className="wiki-page-tabs" aria-label="문서 메뉴">
      {editing ? <Link to={pagePath}>문서</Link> : <span aria-current="page">문서</span>}
      <span aria-disabled="true">토론</span>
      {editing ? <span aria-current="page">편집</span> : <Link to={editPath} aria-label="전체 문서 편집">편집</Link>}
      {children}
    </nav>
  )
}
