import { useEffect } from 'react'
import { useBlocker } from 'react-router'

export function useUnsavedChanges(dirty, allowNavigation = false) {
  // 저장 폼과 확인한 삭제는 허용하고, 편집 범위를 벗어나는 이동만 확인합니다.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !allowNavigation && (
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

}
