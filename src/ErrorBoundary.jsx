import { Component } from 'react'

const button = {
  display: 'block',
  width: '100%',
  padding: 12,
  marginTop: 10,
  border: 'none',
  borderRadius: 8,
  background: '#7c5cff',
  color: 'white',
  fontSize: 15,
  fontWeight: 600,
  cursor: 'pointer',
}

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    console.error('App crashed', error)
  }

  clearSaved() {
    try {
      localStorage.removeItem('generatedTopics')
    } catch {
      // storage not available
    }
    window.location.reload()
  }

  render() {
    if (!this.state.failed) return this.props.children

    return (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#07070f',
          color: 'white',
          fontFamily: 'sans-serif',
          textAlign: 'center',
          padding: 20,
        }}
      >
        <div style={{ maxWidth: 420 }}>
          <div style={{ fontSize: 44 }}>🧠</div>
          <h2>Something went wrong</h2>
          <p style={{ opacity: 0.75 }}>
            The app hit a problem. Reloading usually fixes it. If it keeps happening, clear the saved generated
            topics.
          </p>
          <button onClick={() => window.location.reload()} style={button}>
            Reload
          </button>
          <button onClick={() => this.clearSaved()} style={{ ...button, background: '#232347' }}>
            Clear saved topics and reload
          </button>
        </div>
      </div>
    )
  }
}