import { useQuery } from '@tanstack/react-query'
import { editPageQuery, wikiQuery } from '../api/queries.js'
import WikiApiError from '../components/common/WikiApiError.jsx'
import Skeleton from 'react-loading-skeleton'
import { useEffect, useRef, useState } from 'react'
import { Form, Link, useActionData, useBlocker, useFetcher, useNavigation, useParams, useSearchParams } from 'react-router'
import ButtonLink from '../components/common/ButtonLink.jsx'
import CopyWikiUrlButton from '../components/common/CopyWikiUrlButton.jsx'
import WikiPageTabs from '../components/wiki/WikiPageTabs.jsx'
import { wikiPagePath, wikiPath } from '../utils/paths.js'

function PageEditor({ page, editContent, sectionId, returnPath }) {
  // 재조회·저장 실패로 편집 내용이나 편집을 시작한 버전이 바뀌지 않게 유지합니다.
  const [original] = useState(() => ({
    title: page.title,
    content: editContent,
    version: page.version,
  }))
  const [content, setContent] = useState(original.content)
  const [title, setTitle] = useState(original.title)
  const deleteDialog = useRef(null)
  const deletion = useFetcher()
  const deleting = deletion.state !== 'idle'
  const result = useActionData()
  const navigation = useNavigation()
  const saving = navigation.state !== 'idle' || deleting
  const dirty = content !== original.content || title !== original.title
  // 저장 폼과 확인한 삭제는 허용하고, 편집 범위를 벗어나는 이동만 확인합니다.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !deleting && (
    currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search
  ))

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (window.confirm('저장하지 않은 변경 사항이 있습니다. 저장하지 않고 이동할까요?')) blocker.proceed()
    else blocker.reset()
  }, [blocker])

  useEffect(() => {
    if (!dirty) return
    const warnBeforeLeaving = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving)
  }, [dirty])

  return (
    <>
      <Form method="post" aria-busy={saving}>
        <input type="hidden" name="version" value={original.version} />
        <div className="actions editor-top-actions">
          <ButtonLink to={returnPath}>취소</ButtonLink>
          <button className="button primary" type="submit" disabled={saving}>{saving ? '저장 중…' : '변경 사항 저장'}</button>
        </div>
        {result?.error && <p className="upload-error" role="alert">{result.error} 입력한 내용은 이 화면에 남아 있습니다.</p>}
        <div className="field editor-title-field">
          <label htmlFor="edit-page-title">문서 제목</label>
          <input id="edit-page-title" type="text" name="title" value={title} required maxLength={100} disabled={saving} onChange={(event) => setTitle(event.target.value)} />
        </div>
        <div className="panel field">
          <label htmlFor="edit-page-content">{sectionId === null ? '전체 문서 본문' : '선택한 섹션의 제목과 본문'}</label>
          <p id="edit-page-help" className="muted small">각 섹션은 <code>## 제목</code>으로 시작합니다. <code>**굵게**</code>, <code>~~취소선~~</code>, <code>- 목록</code>을 사용할 수 있고, <code>[[문서명]]</code>으로 같은 위키의 문서를 연결할 수 있습니다. {sectionId === null ? '모든 섹션과 문서 소개를 수정할 수 있습니다.' : '선택한 섹션만 수정하며, 다른 섹션은 그대로 유지됩니다.'}</p>
          <textarea id="edit-page-content" name="content" rows={20} aria-describedby="edit-page-help" value={content} disabled={saving} onChange={(event) => setContent(event.target.value)} />
        </div>
        <p className="editor-status muted small">{dirty ? '저장하지 않은 변경 사항이 있습니다.' : '저장되지 않은 변경 사항이 없습니다.'}</p>
      </Form>
      <section className="editor-delete" aria-labelledby="editor-delete-heading">
        <h2 id="editor-delete-heading">문서 삭제</h2>
        <p>문서 전체를 삭제해요. 삭제하기 전에 내용을 다시 확인해 주세요.</p>
        <button className="button danger-outline" type="button" disabled={saving} onClick={() => deleteDialog.current.showModal()}>이 문서 삭제</button>
      </section>
      <dialog ref={deleteDialog} className="delete-dialog" aria-labelledby="delete-dialog-title" aria-describedby="delete-dialog-description" onCancel={(event) => { if (deleting) event.preventDefault() }}>
        <h2 id="delete-dialog-title">문서를 삭제할까요?</h2>
        <p className="delete-dialog-page-title">{original.title}</p>
        <p id="delete-dialog-description">삭제한 문서는 되돌릴 수 없어요.<br />이 문서를 삭제할지 다시 확인해 주세요.</p>
        {deletion.data?.error && <p className="upload-error" role="alert">{deletion.data.error}</p>}
        <deletion.Form method="post" aria-busy={deleting}>
          <div className="actions">
            <button className="button" type="button" autoFocus disabled={deleting} onClick={() => deleteDialog.current.close()}>취소</button>
            <button className="button danger" type="submit" name="intent" value="delete" disabled={deleting}>{deleting ? '삭제 중…' : '삭제하기'}</button>
          </div>
        </deletion.Form>
      </dialog>
    </>
  )
}

export default function WikiPageEditPage() {
  const { wikiId, pagesId } = useParams()
  const [searchParams] = useSearchParams()
  const sectionId = searchParams.get('section')
  const wikiResult = useQuery(wikiQuery(wikiId))
  const result = useQuery(editPageQuery(wikiId, pagesId, sectionId))
  const { page, editContent } = result.data ?? {}
  const loading = result.isPending
  if (result.error && !result.data) return <WikiApiError error={result.error} onRetry={() => result.refetch()} />
  const returnPath = wikiPagePath(wikiId, pagesId)
  return (
    <main id="main" className="container form-page wiki-edit-page" aria-busy={loading}>
      <title>{loading ? '문서 편집 · 대화위키' : `${page.title} 수정 · 대화위키`}</title>
      <div className="editor-heading">
        <p className="breadcrumb"><Link to={wikiPath(wikiId)}>{wikiResult.data?.name ?? <Skeleton width={100} />}</Link>{(loading || page.category) && <> / {loading ? <Skeleton width={50} /> : page.category}</>}</p>
        <h1>{sectionId === null ? '문서 편집' : '섹션 편집'}</h1>
        <p className="editor-description">제목과 내용을 수정한 뒤 변경 사항을 저장해 주세요.</p>
        <WikiPageTabs pagePath={returnPath} editing>
          <CopyWikiUrlButton key={wikiId} wikiId={wikiId} iconOnly />
        </WikiPageTabs>
      </div>
      {loading ? <div className="panel field"><p>{sectionId === null ? '전체 문서 본문' : '선택한 섹션의 제목과 본문'}</p><p><Skeleton count={12} /></p></div> : <PageEditor key={`${returnPath}?section=${sectionId}`} page={page} editContent={editContent} sectionId={sectionId} returnPath={returnPath} />}
    </main>
  )
}
