// shortcut: 세부 진행률 API가 생기면 20초 기준의 예상 진행률을 실제 값으로 교체합니다.
export function getGenerationProgress(elapsed) {
  return {
    percent: Math.min(95, Math.max(0, elapsed) / 20_000 * 95),
    topicConnected: elapsed >= 10_000,
    waiting: elapsed >= 20_000,
  }
}
