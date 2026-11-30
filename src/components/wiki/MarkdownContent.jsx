import { createElement, Fragment } from 'react'
import { Link } from 'react-router'
import Footnote from './Footnote.jsx'
import WikiConversationExcerpt from './WikiConversationExcerpt.jsx'
import { isSafeUrl } from '../../utils/wikiSchema.js'

export default function MarkdownContent({ nodes }) {
  return nodes.map((node, index) => {
    if (typeof node === 'string') return node
    if (node.type === 'wikiLink') return <Link key={index} to={node.to}>{node.label}</Link>
    if (node.type === 'footnote') return <Footnote key={index} {...node} />
    if (node.type === 'markdownImage') return isSafeUrl(node.src)
      ? <img key={index} src={node.src} alt={node.alt} title={node.title ?? undefined} loading="lazy" referrerPolicy="no-referrer" /> : null
    const children = <MarkdownContent nodes={node.children} />
    if (!node.tag) return <Fragment key={index}>{children}</Fragment>
    if (node.tag === 'blockquote') return <WikiConversationExcerpt key={index} block>{children}</WikiConversationExcerpt>
    if (node.tag === 'a') return isSafeUrl(node.href)
      ? <a key={index} href={node.href} title={node.title ?? undefined} target={node.href.startsWith('#') ? undefined : '_blank'} rel="noopener noreferrer">{children}</a>
      : <Fragment key={index}>{children}</Fragment>
    if (node.tag === 'table') return <div className="table-scroll" role="region" aria-label="본문 표" tabIndex="0" key={index}><table className="schedule-table">{children}</table></div>
    const props = { key: index }
    if (['p', 'li', 'th', 'td'].includes(node.tag)) props.className = 'wiki-text'
    if (['ul', 'ol'].includes(node.tag)) props.className = 'content-list'
    if (node.tag === 'ol') props.start = node.start
    if (node.tag === 'th') props.scope = 'col'
    if (node.align) props.style = { textAlign: node.align }
    return createElement(node.tag, props, ['br', 'hr'].includes(node.tag) ? undefined : children)
  })
}
