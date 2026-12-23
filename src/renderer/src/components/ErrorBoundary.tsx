import { Component, type ReactNode } from 'react'
import { EmptyState } from './ui'

/** Keeps the sidebar usable when a screen crashes. Remounted by its key on navigation. */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error }
  }

  render(): ReactNode {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <EmptyState
        title="This screen stopped working"
        actions={
          <button className="secondary" onClick={() => this.setState({ error: null })}>
            Reload screen
          </button>
        }
      >
        {error.message}
      </EmptyState>
    )
  }
}

export default ErrorBoundary
