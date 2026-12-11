import { theme } from './theme'

const pill = {
  padding: '4px 10px',
  borderRadius: 999,
  border: '1px solid #3b3b6b',
  background: '#12122a',
}

export default function ConceptList({ topic }) {
  const label = {}
  topic.nodes.forEach((n) => {
    label[n.id] = n.data.label
  })
  const ms = topic.lang === 'ms'

  return (
    <>
      <h3 style={{ marginTop: 0 }}>{ms ? 'Pautan konsep' : 'How the concepts connect'}</h3>

      {topic.edges.map((e) => (
        <div
          key={e.id}
          style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10, fontSize: 14 }}
        >
          <span style={pill}>{label[e.source]}</span>
          <span style={{ color: theme.glow }}>→</span>
          <span style={pill}>{label[e.target]}</span>
        </div>
      ))}

      <p style={{ opacity: 0.6, fontSize: 13, marginTop: 16 }}>
        {ms ? 'Dijana oleh AI. Sila semak dengan sumber anda.' : 'AI-generated. Please check against your source.'}
      </p>
    </>
  )
}