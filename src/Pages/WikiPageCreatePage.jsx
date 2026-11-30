import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Form, useActionData, useNavigation, useParams } from 'react-router'
import Skeleton from 'react-loading-skeleton'
import { wikiQuery } from '../api/queries.js'
import ButtonLink from '../components/common/ButtonLink.jsx'
import WikiApiError from '../components/common/WikiApiError.jsx'
import { useUnsavedChanges } from '../hooks/useUnsavedChanges.js'
import { wikiPath } from '../utils/paths.js'

export default function WikiPageCreatePage() {
  const { wikiId } = useParams()
  const wikiResult = useQuery(wikiQuery(wikiId))
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('')
  const [content, setContent] = useState('')
  const result = useActionData()
  const navigation = useNavigation()
  const saving = navigation.state !== 'idle'
  useUnsavedChanges(Boolean(title || category || content))

  if (wikiResult.error) return <WikiApiError error={wikiResult.error} onRetry={() => wikiResult.refetch()} />

  return (
    <main id="main" className="container form-page wiki-create-page">
      <title>새 문서 만들기 · 대화위키</title>
      <ButtonLink to={wikiPath(wikiId)}>문서 목록으로 돌아가기</ButtonLink>
      <div className="editor-heading">
        <p className="breadcrumb">{wikiResult.data?.name ?? <Skeleton width={100} />}</p>
        <h1>새 문서 만들기</h1>
        <p className="editor-description">제목과 내용을 직접 입력해 문서를 작성하세요.</p>
      </div>
      <Form method="post" aria-busy={saving}>
        {result?.error && <p className="upload-error" role="alert">{result.error} 입력한 내용은 이 화면에 남아 있습니다.</p>}
        <div className="field">
          <label htmlFor="create-page-title">문서 제목 *</label>
          <input id="create-page-title" type="text" name="title" required maxLength={100} value={title} disabled={saving} onChange={(event) => setTitle(event.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="create-page-category">분류 *</label>
          <input id="create-page-category" type="text" name="category" required value={category} disabled={saving} onChange={(event) => setCategory(event.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="create-page-content">내용 *</label>
          <textarea id="create-page-content" name="content" required value={content} disabled={saving} onChange={(event) => setContent(event.target.value)} />
        </div>
        <button className="button primary wiki-create-submit" type="submit" disabled={saving || wikiResult.isPending}>{saving ? '저장 중…' : '문서 저장'}</button>
        <p className="muted small wiki-create-help">직접 작성한 내용으로 저장됩니다. 자동 생성하지 않아요.</p>
      </Form>
    </main>
  )
}
