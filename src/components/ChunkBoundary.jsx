import { Component } from 'react'

export class ChunkBoundary extends Component {
  state = { failed: false, attempts: 0 }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    console.error('Lazy part failed:', error)
  }

  retry = () => {
    this.props.onRetry?.()
    this.setState((s) => ({ failed: false, attempts: s.attempts + 1 }))
  }

  render() {
    if (this.state.failed) return this.props.fallback(this.retry, this.state.attempts)
    return this.props.children
  }
}

export function RetryButton({ retry, attempts, className = 'chunk-error-btn' }) {
  const reload = attempts >= 2
  return (
    <button type="button" className={className} onClick={reload ? () => location.reload() : retry}>
      {reload ? 'Reload app' : 'Try again'}
    </button>
  )
}
