// shortcut: 세부 진행률 API가 생기면 30초~2분 기준의 예상 진행률을 실제 값으로 교체합니다.
export function getGenerationProgress(elapsed) {
  return {
    percent: Math.min(95, Math.floor(Math.max(0, elapsed) / 30_000) / 4 * 95),
    topicConnected: elapsed >= 30_000,
    waiting: elapsed >= 120_000,
  }
}
