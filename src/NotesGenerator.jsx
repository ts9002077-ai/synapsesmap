import { useEffect, useRef, useState } from 'react'
import { theme } from './theme'
import { buildTopic } from './generator'
import { fileKind, readPdfPages, readTextFile, MAX_FILE_MB } from './readFile'

const MIN = 200
const MAX = 10000

const steps = [
  'Reading your notes...',
  'Finding the key concepts...',
  'Linking them together...',
  'Writing your quiz...',
  'Almost there...',
]

const errors = {
  bad_code: 'That access code is not correct.',
  too_short: `Please add at least ${MIN} characters of notes.`,
  too_long: `That is too long. The limit is ${MAX} characters, so please shorten it or choose fewer pages.`,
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

function join(list, from, to) {
  return list.slice(from - 1, to).join('\n\n')
}

// Finds the last page that still keeps the text under the limit
function fit(list, from) {
  let end = from
  while (end < list.length && join(list, from, end + 1).length <= MAX) end++
  return end
}

export default function NotesGenerator({ onBack, onGenerated, file }) {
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
  const [reading, setReading] = useState(false)
  const [fileName, setFileName] = useState('')
  const [pages, setPages] = useState([])
  const [from, setFrom] = useState(1)
  const [to, setTo] = useState(1)
  const picker = useRef(null)

  useEffect(() => {
    if (!busy) return
    setStep(0)
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, steps.length - 1)), 6000)
    return () => clearInterval(timer)
  }, [busy])

  useEffect(() => {
    if (file) loadFile(file)
  }, [])

  async function loadFile(f) {
    setError('')
    const kind = fileKind(f)
    if (kind === 'other') {
      setError('Please choose a PDF or a .txt file.')
      return
    }
    if (f.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`That file is too big. The limit is ${MAX_FILE_MB} MB.`)
      return
    }

    setReading(true)
    try {
      const list = kind === 'pdf' ? await readPdfPages(f) : await readTextFile(f)
      const total = list.reduce((n, p) => n + p.length, 0)
      if (total < 50) {
        setError(
          'I could not find any text in that file. Scanned PDFs (pictures of pages) cannot be read yet. Try a text-based PDF, or paste your notes.'
        )
      } else {
        const end = fit(list, 1)
        setPages(list)
        setFileName(f.name)
        setFrom(1)
        setTo(end)
        setText(join(list, 1, end))
      }
        } catch (e) {
      setError(
        'I could not read that file: ' +
          (e && e.message ? e.message : 'unknown problem') +
          '. Try another one, or paste your notes.'
      )
    }
    setReading(false)
  }

  function changeRange(nextFrom, nextTo) {
    const f = Math.max(1, Math.min(Number(nextFrom) || 1, pages.length))
    const t = Math.max(f, Math.min(Number(nextTo) || f, pages.length))
    setFrom(f)
    setTo(t)
    setText(join(pages, f, t))
  }

  async function generate() {
    if (busy || reading) return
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
        signal: AbortSignal.timeout(240000),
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
  const locked = busy || reading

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
        Add a PDF or text file, or paste your notes. The AI turns them into a concept map, short notes and a quiz.
      </p>

      <input
        ref={picker}
        type="file"
        accept=".pdf,.txt,.md,application/pdf,text/plain"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files && e.target.files[0]
          e.target.value = ''
          if (f) loadFile(f)
        }}
      />
      <button
        className="lift"
        onClick={() => picker.current.click()}
        disabled={locked}
        style={{
          width: '100%',
          padding: 10,
          marginBottom: 10,
          borderRadius: 8,
          border: `1px dashed ${theme.accent}`,
          background: '#12122a',
          color: 'white',
          cursor: locked ? 'default' : 'pointer',
          fontFamily: theme.font,
        }}
      >
        {reading ? 'Reading your file...' : '📄 Choose a PDF or text file'}
      </button>

      {pages.length > 0 && (
        <div style={{ fontSize: 13, marginBottom: 10, opacity: 0.85 }}>
          📄 {fileName} · {pages.length} {pages.length === 1 ? 'page' : 'pages'}
          {pages.length > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
              Pages
              <select value={from} disabled={locked} onChange={(e) => changeRange(e.target.value, to)} style={{ ...field, width: 'auto', padding: 6 }}>
                {pages.map((p, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
              </select>
              to
              <select value={to} disabled={locked} onChange={(e) => changeRange(from, e.target.value)} style={{ ...field, width: 'auto', padding: 6 }}>
                {pages.map((p, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={locked}
        rows={9}
        placeholder="...or paste your notes here"
        style={field}
      />
      <div style={{ textAlign: 'right', fontSize: 12, marginBottom: 8, color: over ? '#f87171' : '#9a9ab8' }}>
        {text.length} / {MAX}
      </div>

      <input
        type="password"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        disabled={locked}
        placeholder="Access code"
        style={field}
      />

      <button
        className="lift"
        onClick={generate}
        disabled={locked}
        style={{
          width: '100%',
          marginTop: 10,
          padding: 12,
          border: 'none',
          borderRadius: 8,
          background: locked ? '#3b3b6b' : theme.accent,
          color: 'white',
          fontFamily: theme.font,
          fontWeight: 600,
          fontSize: 15,
          cursor: locked ? 'default' : 'pointer',
        }}
      >
        {busy ? steps[step] : '✨ Generate'}
      </button>

            {busy && <p style={{ fontSize: 13, opacity: 0.7 }}>This can take a few minutes for long notes. Please keep this page open.</p>}
      {error && <p style={{ color: '#f87171' }}>{error}</p>}

      <p style={{ fontSize: 12, opacity: 0.55, marginTop: 16 }}>
        Files are read in your browser, and only the text is sent to Google's Gemini API (free tier). On the free tier
        Google may use content to improve its products, so don't use private or sensitive text. Results are AI-generated
        and may contain mistakes.
      </p>
    </div>
  )
}