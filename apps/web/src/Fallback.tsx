import { Component, type ReactNode } from 'react'

/** Replaces a blank page when a screen crashes. The session stays saved in the browser. */
export class Fallback extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="receipt">
        <h1>This page stopped working</h1>
        <p>Your session and deposit are saved in this browser. Load the page again to continue.</p>
        <button type="button" onClick={() => window.location.reload()}>Load again</button>
      </main>
    )
  }
}
