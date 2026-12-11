const GAP_X = 240
const GAP_Y = 110

const WARNING = {
  en: '⚠️ AI-generated from your notes. Please check it against your source.',
  ms: '⚠️ Dijana oleh AI daripada nota anda. Sila semak dengan sumber anda.',
}

// Works out which row each concept sits on. Links that point back (cycles) are ignored for the rows.
function rows(nodes, edges) {
  const out = {}
  nodes.forEach((n) => {
    out[n.id] = []
  })
  edges.forEach((e) => out[e.source].push(e.target))

  const root = nodes.find((n) => n.data.size === 'large') || nodes[0]
  const state = {}
  const back = new Set()

  function visit(id) {
    state[id] = 1
    for (const next of out[id]) {
      if (state[next] === 1) back.add(id + '>' + next)
      else if (!state[next]) visit(next)
    }
    state[id] = 2
  }

  visit(root.id)
  nodes.forEach((n) => {
    if (!state[n.id]) visit(n.id)
  })

  const level = {}
  nodes.forEach((n) => {
    level[n.id] = 0
  })
  const forward = edges.filter((e) => !back.has(e.source + '>' + e.target))
  for (let i = 0; i < nodes.length; i++) {
    let changed = false
    forward.forEach((e) => {
      if (level[e.target] < level[e.source] + 1) {
        level[e.target] = level[e.source] + 1
        changed = true
      }
    })
    if (!changed) break
  }

  return level
}

export function buildTopic(data) {
  const idOf = {}
  data.nodes.forEach((n, i) => {
    idOf[n.key] = String(i + 1)
  })

  let largeUsed = false
  const nodes = data.nodes.map((n, i) => {
    let size = null
    if (n.importance === 3 && !largeUsed) {
      size = 'large'
      largeUsed = true
    } else if (n.importance >= 2) {
      size = 'medium'
    }
    return {
      id: String(i + 1),
      position: { x: 0, y: 0 },
      data: size ? { label: n.label, size } : { label: n.label },
    }
  })

  const edges = data.edges.map((e) => ({
    id: `e${idOf[e.from]}-${idOf[e.to]}`,
    source: idOf[e.from],
    target: idOf[e.to],
  }))

  const level = rows(nodes, edges)
  const byRow = {}
  nodes.forEach((n) => {
    const r = level[n.id]
    if (!byRow[r]) byRow[r] = []
    byRow[r].push(n)
  })
  Object.keys(byRow).forEach((r) => {
    const list = byRow[r]
    list.forEach((n, i) => {
      n.position = { x: (i - (list.length - 1) / 2) * GAP_X, y: Number(r) * GAP_Y }
    })
  })

  const notes = {}
  data.nodes.forEach((n, i) => {
    notes[String(i + 1)] = n.note
  })

  const lang = data.lang === 'ms' ? 'ms' : 'en'

  return {
    id: 'gen-' + Date.now(),
    name: '✨ ' + data.title,
    lang,
    ai: true,
    nodes,
    edges,
    summary: [WARNING[lang], ...data.summary],
    notes,
    mcq: data.mcq.map((q) => ({
      nodeId: idOf[q.node],
      level: q.level,
      question: q.question,
      options: q.options,
      answer: q.answer,
    })),
    written: data.written.map((q) => ({
      nodeId: idOf[q.node],
      level: q.level,
      question: q.question,
      keywords: q.keywords,
      need: q.need,
      modelAnswer: q.modelAnswer,
    })),
    diagram: { type: 'concepts' },
  }
}