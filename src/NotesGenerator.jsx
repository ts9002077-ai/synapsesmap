import { useEffect, useState } from 'react'
import { theme } from './theme'
import { buildTopic } from './generator'

const MIN = 200
const MAX = 6000

const steps = [
  'Reading your notes...',
  'Finding the key concepts...',
  'Linking them together...',
  'Writing your quiz...',
  'Almost there...',
]

const errors = {
  bad_code: 'That access code is not correct.',
  too_short: `Please paste at least ${MIN} characters of notes.`,
  too_long: `That is too long. The limit is ${MAX} characters, so please shorten it or split it into parts.`,
  rate_limited: 'The free daily limit has been reached for now. Please try again later.',
  bad_ai: 'The AI gave an answer I could not use. Please try again, maybe with clearer notes.',
  ai_error: 'The AI service did not respond properly. Please try again in a moment.',
  not_configured: 'The generator is not set up on this site yet.',
}

const field = {
  width: '100%',
  boxSizing: 'border-box',
  padding: 10,
  borderRadius: 8,
  border: '1px solid #3b3b6b',
  background: '#1a1a2e',
  color: 'white',
  fontFamily: 'inherit',
}

export default function NotesGenerator({ onBack, onGenerated }) {
  const [text, setText] = useState('')
  const [code, setCode] = useState(() => {
    try {
      return sessionStorage.getItem('genCode') || ''
    } catch {
      return ''
    }
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [step, setStep] = useState(0)

  useEffect(() => {
    if (!busy) return
    setStep(0)
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, steps.length - 1)), 6000)
    return () => clearInterval(timer)
  }, [busy])

  async function generate() {
    if (busy) return
    setError('')
    const clean = text.trim()
    if (clean.length < MIN) return setError(errors.too_short)
    if (clean.length > MAX) return setError(errors.too_long)
    if (!code.trim()) return setError('Please enter the access code.')

    setBusy(true)
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, text: clean }),
        signal: AbortSignal.timeout(130000),
      })

      let data = null
      try {
        data = await res.json()
      } catch {
        data = null
      }

      if (!data) {
        setError('The generator only works on the online test link, not on localhost.')
      } else if (data.ok && data.topic) {
        try {
          sessionStorage.setItem('genCode', code)
        } catch {
          // storage not available, the code just won't be remembered
        }
        let topic = null
        try {
          topic = buildTopic(data.topic)
        } catch {
          topic = null
        }
        if (topic) {
          onGenerated(topic)
          return
        }
        setError('I could not build the map from the answer. Please try again.')
      } else {
        setError(errors[data.error] || 'Something went wrong. Please try again.')
      }
    } catch {
      setError('Could not reach the server. Check your internet and try again.')
    }
    setBusy(false)
  }

  const over = text.length > MAX

  return (
    <div>
      <button
        onClick={onBack}
        disabled={busy}
        style={{ background: 'none', border: 'none', color: '#9a9ab8', cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}
      >
        ← Back
      </button>

      <h2 style={{ marginBottom: 4 }}>Generate from my notes</h2>
      <p style={{ opacity: 0.7, fontSize: 14, marginTop: 0 }}>
        Paste your notes. The AI turns them into a concept map, short notes and a quiz.
      </p>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={busy}
        rows={9}
        placeholder="Paste your notes here..."
        style={field}
      />
      <div style={{ textAlign: 'right', fontSize: 12, marginBottom: 8, color: over ? '#f87171' : '#9a9ab8' }}>
        {text.length} / {MAX}
      </div>

      <input
        type="password"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        disabled={busy}
        placeholder="Access code"
        style={field}
      />

      <button
        className="lift"
        onClick={generate}
        disabled={busy}
        style={{
          width: '100%',
          marginTop: 10,
          padding: 12,
          border: 'none',
          borderRadius: 8,
          background: busy ? '#3b3b6b' : theme.accent,
          color: 'white',
          fontFamily: theme.font,
          fontWeight: 600,
          fontSize: 15,
          cursor: busy ? 'default' : 'pointer',
        }}
      >
        {busy ? steps[step] : '✨ Generate'}
      </button>

      {busy && <p style={{ fontSize: 13, opacity: 0.7 }}>This can take up to a minute. Please keep this page open.</p>}
      {error && <p style={{ color: '#f87171' }}>{error}</p>}

      <p style={{ fontSize: 12, opacity: 0.55, marginTop: 16 }}>
        Your notes are sent to Google's Gemini API (free tier). On the free tier Google may use content to improve its
        products, so don't paste private or sensitive text. Results are AI-generated and may contain mistakes.
      </p>
    </div>
  )
}