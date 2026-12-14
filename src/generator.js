const GAP_X = 56
const ROW_GAP = 135
const MAX_ROW = 1500

// Same sizes the map uses for the three node sizes
const PAD = { large: 36, medium: 26, small: 20 }
const FONT = { large: 20, medium: 16, small: 14 }

const WARNING = {
  en: '⚠️ AI-generated from your notes. Please check it against your source.',
  ms: '⚠️ Dijana oleh AI daripada nota anda. Sila semak dengan sumber anda.',
}

// Estimates how wide a node will be on screen, so neighbours never overlap
function widthOf(node) {
  const size = node.data.size || 'small'
  return Math.round(node.data.label.length * FONT[size] * 0.66 + PAD[size] * 2 + 8)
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

// Places each row left to right using real widths, ordered to keep lines from crossing
function place(nodes, edges, level) {
  const width = {}
  const parents = {}
  nodes.forEach((n) => {
    width[n.id] = widthOf(n)
    parents[n.id] = []
  })
  edges.forEach((e) => parents[e.target].push(e.source))

  const maxLevel = Math.max(...nodes.map((n) => level[n.id]))
  const centerX = {}
  let y = 0

  for (let r = 0; r <= maxLevel; r++) {
    const row = nodes.filter((n) => level[n.id] === r)
    if (row.length === 0) continue

    const score = (n) => {
      const xs = parents[n.id].filter((p) => centerX[p] !== undefined).map((p) => centerX[p])
      return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0
    }
    row.sort((a, b) => score(a) - score(b))

    const lines = []
    let line = []
    let used = 0
    row.forEach((n) => {
      if (line.length && used + GAP_X + width[n.id] > MAX_ROW) {
        lines.push(line)
        line = []
        used = 0
      }
      used += (line.length ? GAP_X : 0) + width[n.id]
      line.push(n)
    })
    lines.push(line)

    lines.forEach((ln) => {
      const total = ln.reduce((s, n) => s + width[n.id], 0) + GAP_X * (ln.length - 1)
      let x = -total / 2
      ln.forEach((n) => {
        n.position = { x: Math.round(x), y }
        centerX[n.id] = x + width[n.id] / 2
        x += width[n.id] + GAP_X
      })
      y += ROW_GAP
    })
  }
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
  place(nodes, edges, level)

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
      explain: q.explain || '',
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