import { Component } from 'react'
import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react'
import { initialPlatformTheme } from '../utils/platformTheme'

// The web layout sets data-shell once it mounts; a crash before then falls
// back to the platform the app was going to open in.
function isWebShell() {
  const shell = document.documentElement.dataset.shell
  if (shell) return shell === 'desktop'
  try { return initialPlatformTheme() === 'web' } catch { return false }
}

export class ErrorBoundary extends Component {
  state = { hasError: false, confirmingReset: false, error: null }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, info) {
    console.error('Unhandled render error:', error, info)
  }

  reset = () => {
    localStorage.clear()
    location.reload()
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return isWebShell() ? this.renderWeb() : this.renderMobile()
  }

  renderWeb() {
    const { confirmingReset, error } = this.state
    const details = error ? String(error.stack || error.message || error) : null

    return (
      <div className="eb-web">
        <div
          className="eb-web-dialog"
          role="alertdialog"
          aria-labelledby="eb-web-title"
          aria-describedby="eb-web-text"
        >
          <div className="eb-web-body">
            <span className={`eb-web-badge${confirmingReset ? ' eb-web-badge--danger' : ''}`} aria-hidden="true">
              {confirmingReset ? <Trash2 size={20} /> : <AlertTriangle size={20} />}
            </span>
            <div className="eb-web-copy">
              <h1 id="eb-web-title" className="eb-web-title">
                {confirmingReset ? 'Reset Alek Weather?' : 'Something went wrong'}
              </h1>
              <p id="eb-web-text" className="eb-web-text">
                {confirmingReset
                  ? 'This deletes everything saved in this browser: your places, units, and every setting you\'ve changed. It cannot be undone.'
                  : 'The page hit an error it couldn\'t recover from. Reloading usually fixes it. If it keeps happening, resetting the app clears saved settings and starts fresh.'}
              </p>
              {!confirmingReset && details && (
                <details className="eb-web-details">
                  <summary>Technical details</summary>
                  <pre>{details}</pre>
                </details>
              )}
            </div>
          </div>

          <div className="eb-web-foot">
            {confirmingReset ? (
              <>
                <button
                  type="button"
                  className="eb-web-btn eb-web-btn--ghost"
                  onClick={() => this.setState({ confirmingReset: false })}
                  autoFocus
                >
                  Cancel
                </button>
                <button type="button" className="eb-web-btn eb-web-btn--danger" onClick={this.reset}>
                  Delete and reset
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="eb-web-btn eb-web-btn--ghost"
                  onClick={() => this.setState({ confirmingReset: true })}
                >
                  Reset app…
                </button>
                <button type="button" className="eb-web-btn" onClick={() => location.reload()} autoFocus>
                  <RotateCcw size={15} aria-hidden="true" />
                  Reload page
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    )
  }

  renderMobile() {
    if (this.state.confirmingReset) {
      return (
        <div className="error-boundary">
          <p className="error-boundary-title">Are you sure you want to reset?</p>
          <p className="error-boundary-text">
            This deletes all of your saved data: saved locations, units, and
            every setting you've changed. It cannot be undone.
          </p>
          <div className="error-boundary-actions">
            <button
              className="error-boundary-btn error-boundary-btn--secondary"
              onClick={() => this.setState({ confirmingReset: false })}
            >
              Cancel
            </button>
            <button
              className="error-boundary-btn error-boundary-btn--danger"
              onClick={this.reset}
            >
              Delete and reset
            </button>
          </div>
        </div>
      )
    }

    return (
      <div className="error-boundary">
        <p className="error-boundary-title">Something went wrong.</p>
        <p className="error-boundary-text">
          Reloading usually fixes this. If it keeps happening, resetting the
          app clears saved settings and starts fresh.
        </p>
        <div className="error-boundary-actions">
          <button className="error-boundary-btn" onClick={() => location.reload()}>
            Reload
          </button>
          <button
            className="error-boundary-btn error-boundary-btn--secondary"
            onClick={() => this.setState({ confirmingReset: true })}
          >
            Reset app
          </button>
        </div>
      </div>
    )
  }
}
