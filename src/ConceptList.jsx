import { useState } from 'react'
import { theme } from './theme'

export default function ConceptList({ topic }) {
  const [open, setOpen] = useState({})
  const ms = topic.lang === 'ms'

  return (
    <>
      <h3 style={{ marginTop: 0 }}>{ms ? 'Kad imbasan' : 'Flashcards'}</h3>
      <p style={{ opacity: 0.65, fontSize: 13, marginTop: 0 }}>
        {ms ? 'Ketik kad untuk melihat penerangan.' : 'Tap a card to see the explanation.'}
      </p>

      {topic.nodes.map((n) => {
        const isOpen = !!open[n.id]
        return (
          <button
            key={n.id}
            className="lift"
            onClick={() => setOpen({ ...open, [n.id]: !isOpen })}
            style={{
              display: 'block',
              width: '100%',
              textAlign: 'left',
              padding: '12px 14px',
              marginBottom: 10,
              borderRadius: 12,
              border: `1px solid ${isOpen ? theme.accent : '#2d2d52'}`,
              background: isOpen ? '#1a1a3a' : '#12122a',
              color: 'white',
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            <div style={{ fontWeight: 600 }}>
              {isOpen ? '💡 ' : '🃏 '}
              {n.data.label}
            </div>
            {isOpen && (
              <div style={{ marginTop: 6, fontSize: 14, opacity: 0.9, lineHeight: 1.45, animation: 'fadeUp 0.3s ease both' }}>
                {topic.notes[n.id]}
              </div>
            )}
          </button>
        )
      })}

      <p style={{ opacity: 0.6, fontSize: 13, marginTop: 16 }}>
        {ms ? 'Dijana oleh AI. Sila semak dengan sumber anda.' : 'AI-generated. Please check against your source.'}
      </p>
    </>
  )
}