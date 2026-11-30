import Skeleton from 'react-loading-skeleton'
import { ClockLoader } from 'react-spinners'
import { useEffect, useState } from 'react'
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import { generationQuery } from '../api/queries.js'
import WikiApiError from '../components/common/WikiApiError.jsx'
import { useParams, useSearchParams } from 'react-router'
import CopyWikiUrlButton from '../components/common/CopyWikiUrlButton.jsx'
import ButtonLink from '../components/common/ButtonLink.jsx'
import { wikiPath } from '../utils/paths.js'
import { getGenerationProgress } from '../utils/generationProgress.js'

export default function GenerationPage() {
  const { wikiId, jobId } = useParams()
  const [searchParams] = useSearchParams()
  const preview = searchParams.get('preview')
  if (import.meta.env.DEV && ['LOADING', 'PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'].includes(preview)) {
    return <GenerationView key={`${wikiId}/${jobId}/${preview}`} wikiId={wikiId} loading={preview === 'LOADING'}
      job={{ status: preview, createdPages: 3, updatedPages: 1 }}
      upload={{ fileName: '미리보기 대화.txt' }} />
  }
  return <ConnectedGenerationPage key={`${wikiId}/${jobId}`} />
}

function ConnectedGenerationPage() {
  const { wikiId, jobId } = useParams()
  const client = useQueryClient()
  const result = useQuery(generationQuery(wikiId, jobId, client))
  const { data: upload } = useQuery({
    queryKey: ['wiki', wikiId, 'generations', jobId, 'upload'],
    queryFn: skipToken,
    enabled: false,
  })
  if (result.error) return <WikiApiError error={result.error} onRetry={() => result.refetch()} />
  return <GenerationView wikiId={wikiId} job={result.data} loading={result.isPending} upload={upload} />
}

function GenerationView({ wikiId, job, loading, upload }) {
  const [elapsed, setElapsed] = useState(0)
  const completed = job?.status === 'COMPLETED'
  const failed = job?.status === 'FAILED'
  const pending = !loading && ['PENDING', 'PROCESSING'].includes(job?.status)
  const { topicConnected, waiting } = getGenerationProgress(elapsed)
  const topicDone = completed || (pending && topicConnected)
  const finalizing = pending && elapsed >= 60_000
  const checking = pending && elapsed >= 90_000

  useEffect(() => {
    if (!pending) return
    const startedAt = Date.now()
    const timer = setInterval(() => {
      const nextElapsed = Math.min(Date.now() - startedAt, 120_000)
      setElapsed(nextElapsed)
      if (nextElapsed >= 120_000) clearInterval(timer)
    }, 30_000)
    return () => clearInterval(timer)
  }, [pending])

  return (
    <main id="main" className="container generation-page">
      <title>위키 제작 · WikiTalk</title>
      <div className="generation-intro">
        <p className="eyebrow">대화 속 지식이 모이고 있어요</p>
        <h1>{failed ? '문서를 만들지 못했습니다.' : completed ? '다 제작되었습니다!' : <>우리의 대화가<br />위키로 만들어지고 있어요.</>}</h1>
        <p className="intro">{failed ? '문서 생성에 실패했습니다. 홈으로 돌아가 다시 시작해주세요.' : completed ? '함께 나눈 대화가 하나의 지식으로 연결되었어요.' : <>대화 속 메시지를 분석하고<br />오래 간직할 지식으로 정리하고 있어요.</>}</p>
      </div>

      <section className={`panel generation-progress${failed ? ' is-failed' : ''}${completed ? ' is-completed' : ''}`} aria-labelledby="generation-stage">
        <span className="brand-symbol generation-book"><img src="/design/talkipedia-symbol.png" alt="" /></span>
        <div className="generation-chart" aria-hidden="true">
          {completed ? <img src="/design/generationCheck.svg" alt="" /> : failed ? <span>!</span> : <ClockLoader className="generation-clock" color="var(--color-accent)" size={80} />}
        </div>
        <div className="generation-stage" role="status" aria-busy={loading || pending}>
          <h2 id="generation-stage">{loading ? <Skeleton width={210} /> : failed ? '위키 제작이 중단되었습니다' : completed ? '위키가 완성되었어요!' : waiting ? '마무리 작업을 기다리고 있어요…' : checking ? '정리된 문서를 확인하고 있어요…' : finalizing ? '문서 작성을 마무리하고 있어요…' : topicConnected ? '대화 속 내용을 위키로 정리하고 있어요…' : '대화 속 중요한 내용을 찾고 있어요…'}</h2>
          <p>{loading ? <Skeleton count={2} /> : failed ? '생성된 문서가 없습니다.' : completed ? `문서 ${job.createdPages + job.updatedPages}개를 저장했습니다.` : <>{waiting ? '예상보다 시간이 더 걸리고 있어요.' : '약 30초~2분이 걸리며, 단계는 예상 진행 상황입니다.'}<br />완료될 때까지 이 페이지를 열어두세요.</>}</p>
          {pending && <span className="sr-only">위키를 만들고 있습니다. 단계 표시는 예상 진행 상황입니다.</span>}
        </div>

        {!failed && <><div className="generation-upload">
          <img src="/design/file.svg" alt="" />
          <div><p>{upload?.fileName ?? '대화 업로드 완료'}</p><small>업로드 완료</small></div>
          <img src="/design/generationCheck.svg" alt="" />
        </div>
        <ol className="generation-steps" aria-label="위키 제작 단계">
          <li className="is-done">
            <span className="generation-step-icon"><img src="/design/generationCheck.svg" alt="완료" /></span>
            <div><h3>대화 업로드 완료</h3><p>대화 분석 준비가 끝났어요.</p></div>
          </li>
          <li className={topicDone ? 'is-done' : pending ? 'is-current' : ''} aria-current={pending && !topicDone ? 'step' : undefined}>
            <span className="generation-step-icon">{topicDone ? <img src="/design/generationCheck.svg" alt="완료" /> : '02'}</span>
            <div><h3>주제 연결하기</h3><p>아이디어와 인물, 공유된 링크를 찾고 있어요.</p></div>
          </li>
          <li className={completed ? 'is-done' : pending && topicConnected ? 'is-current' : ''} aria-current={pending && topicConnected ? 'step' : undefined}>
            <span className="generation-step-icon">{completed ? <img src="/design/generationCheck.svg" alt="완료" /> : '03'}</span>
            <div><h3>위키 만들기</h3><p>{waiting && pending ? '예상보다 시간이 더 걸리고 있어요.' : checking ? '정리된 문서를 확인하고 있어요.' : finalizing ? '문서 작성을 마무리하고 있어요.' : '대화 속 내용을 문서로 정리해요.'}</p></div>
          </li>
        </ol></>}
        {(completed || failed) && <div className="actions">
          {completed ? <><ButtonLink to={wikiPath(wikiId)} primary>위키로 이동</ButtonLink><CopyWikiUrlButton wikiId={wikiId} /></> : <ButtonLink to="/" primary>홈으로 이동</ButtonLink>}
        </div>}
      </section>
      {!failed && <p className="privacy-note generation-note"><img src="/design/lock.svg" alt="" />공유 전 대화에 포함된 개인정보를 확인해주세요.</p>}
    </main>
  )
}
