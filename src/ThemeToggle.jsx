import { useState } from 'react'
import { getMode, setMode } from './lightMode'

export default function ThemeToggle() {
  const [mode, setLocal] = useState(getMode())
  const light = mode === 'light'

  function toggle() {
    const next = light ? 'dark' : 'light'
    setMode(next)
    setLocal(next)
  }

  return (
    <button
      className="lift"
      onClick={toggle}
      title={light ? 'Dark mode' : 'Light mode'}
      aria-label={light ? 'Switch to dark mode' : 'Switch to light mode'}
      style={{
        width: 36,
        height: 36,
        flexShrink: 0,
        borderRadius: '50%',
        border: '1px solid #2d2d52',
        background: '#12122a',
        color: 'white',
        cursor: 'pointer',
        fontSize: 18,
        lineHeight: 1,
      }}
    >
      {light ? '🌙' : '☀️'}
    </button>
  )
}