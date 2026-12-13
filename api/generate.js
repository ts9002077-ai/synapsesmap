const MODELS = [
  process.env.GEMINI_MODEL,
  'gemini-3.5-flash',
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
].filter(Boolean)
const MIN_CHARS = 200
const MAX_CHARS = 10000
const LEVELS = ['easy', 'medium', 'hard']

const SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    lang: { type: 'string', enum: ['en', 'ms'] },
    summary: { type: 'array', items: { type: 'string' } },
    nodes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string' },
          label: { type: 'string' },
          note: { type: 'string' },
          importance: { type: 'integer' },
        },
        required: ['key', 'label', 'note', 'importance'],
      },
    },
    edges: {
      type: 'array',
      items: {
        type: 'object',
        properties: { from: { type: 'string' }, to: { type: 'string' } },
        required: ['from', 'to'],
      },
    },
    mcq: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          node: { type: 'string' },
          level: { type: 'string', enum: LEVELS },
          question: { type: 'string' },
          options: { type: 'array', items: { type: 'string' } },
          answer: { type: 'integer' },
          explain: { type: 'string' },
        },
        required: ['node', 'level', 'question', 'options', 'answer'],
      },
    },
    written: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          node: { type: 'string' },
          level: { type: 'string', enum: LEVELS },
          question: { type: 'string' },
          keywords: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
          need: { type: 'integer' },
          modelAnswer: { type: 'string' },
        },
        required: ['node', 'level', 'question', 'keywords', 'need', 'modelAnswer'],
      },
    },
  },
  required: ['title', 'lang', 'summary', 'nodes', 'edges', 'mcq', 'written'],
}

function send(status, body) {
  return Response.json(body, { status })
}

function str(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function idOf(value) {
  if (typeof value === 'number') return String(value)
  return str(value, 20)
}

function toIndex(value) {
  if (Number.isInteger(value)) return value
  if (typeof value === 'string') {
    const s = value.trim()
    if (/^[0-3]$/.test(s)) return Number(s)
    if (/^[a-d]$/i.test(s)) return s.toUpperCase().charCodeAt(0) - 65
  }
  return -1
}

// Longer notes get a bigger map and more questions
function plan(length) {
  if (length <= 6000) return { nodes: '8 to 10', top: '3 to 4', edges: '9 to 14', mcq: 10, written: 3 }
  return { nodes: '12 to 15', top: '4 to 5', edges: '14 to 20', mcq: 15, written: 4 }
}

function buildPrompt(notes) {
  const p = plan(notes.length)

  return `You are an expert teacher turning a student's study notes into an interactive concept map and quiz.

Use ONLY facts that appear in the notes below. Do not add outside facts. Write everything in the same language as the notes.

Quality matters more than quantity:
- Concept labels are concrete terms taken from the notes, never vague words like "Introduction" or "Overview".
- Each node "note" explains the concept in simple words and says why it matters or how it connects, using details from the notes (1 to 3 sentences).
- Edges show real relationships (cause and effect, part of, leads to, example of) and flow from general to specific.
- At least a third of the questions test understanding (why, how, compare, what would happen) and not only recall of a term.
- Wrong options are believable mistakes a student might make, based on the notes. Never use "all of the above" or "none of the above".
- Every mcq has a short "explain" sentence saying why the correct answer is right, based on the notes.
- Written question keywords use short word stems so different word forms still match (for example "kitar" matches "kitaran" and "mengitar").

Return ONE JSON object with these fields:
- "title": short topic title, max 40 characters
- "lang": "en" or "ms" (the language of the notes; use "en" if it is neither English nor Malay)
- "summary": 5 to 7 short sentences that together tell the main story of the notes
- "nodes": a list of concepts. Each has "key" (like "n1"), "label" (concept name, max 28 characters), "note" and "importance" (1, 2 or 3)
- "edges": a list of links, each with "from" and "to" node keys
- "mcq": a list of multiple choice questions. Each has "node", "level", "question", "options" (exactly 4 strings), "answer" (the number 0 to 3 of the correct option) and "explain"
- "written": a list of written questions. Each has "node", "level", "question", "keywords" (a list of key points; each key point is a list of 1 to 4 lowercase words or short phrases), "need" (how many key points a passing answer must contain, at least 2) and "modelAnswer"

Rules:
- ${p.nodes} nodes covering the main ideas of the whole text, not only the beginning. Exactly one node has importance 3 (the main topic), ${p.top} nodes have importance 2, the rest importance 1.
- Use ${p.edges} edges. Every node must have at least one edge. Never connect a node to itself.
- ${p.mcq} mcq questions with exactly one correct option. Vary the position of the correct answer.
- Levels are "easy", "medium" and "hard". Roughly 40 percent easy, 40 percent medium and 20 percent hard, with at least 3 easy, 3 medium and 2 hard mcq questions.
- ${p.written} written questions, including at least one "easy", one "medium" and one "hard". Each has 3 to 5 key points.
- Every question's "node" must be one of the node keys. Together the questions must cover every node at least once.

NOTES:
"""
${notes}
"""`
}

function readModel(data) {
  const cand = data && data.candidates && data.candidates[0]
  const finish =
    (cand && cand.finishReason) || (data && data.promptFeedback && data.promptFeedback.blockReason) || 'none'
  const parts = cand && cand.content && cand.content.parts
  if (!Array.isArray(parts)) return { json: null, finish, text: '' }

  let text = parts
    .filter((p) => !p.thought)
    .map((p) => p.text || '')
    .join('')
    .trim()
  text = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()

  try {
    return { json: JSON.parse(text), finish, text }
  } catch {
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start >= 0 && end > start) {
      try {
        return { json: JSON.parse(text.slice(start, end + 1)), finish, text }
      } catch {
        return { json: null, finish, text }
      }
    }
    return { json: null, finish, text }
  }
}

// Makes sure each level has at least one question, so the quiz never has an empty group
function ensureLevels(list) {
  for (const lv of LEVELS) {
    if (list.some((x) => x.level === lv)) continue
    const counts = {}
    list.forEach((x) => {
      counts[x.level] = (counts[x.level] || 0) + 1
    })
    const donor = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0]
    const pick = [...list].reverse().find((x) => x.level === donor)
    if (pick) pick.level = lv
  }
}

// Checks everything the AI returned and keeps only what the app can safely use
function validate(d) {
  if (!d || typeof d !== 'object') return { reason: 'answer is not a JSON object' }
  if (!Array.isArray(d.nodes) || !Array.isArray(d.mcq)) return { reason: 'nodes or mcq missing' }

  const nodes = []
  const seen = new Set()
  for (const n of d.nodes.slice(0, 20)) {
    const key = idOf(n && n.key)
    const label = str(n && n.label, 32)
    const note = str(n && n.note, 450)
    if (!key || !label || !note || seen.has(key)) continue
    seen.add(key)
    const imp = Number(n.importance)
    nodes.push({ key, label, note, importance: [1, 2, 3].includes(imp) ? imp : 1 })
  }

  const mcq = []
  for (const q of d.mcq.slice(0, 22)) {
    const question = str(q && q.question, 300)
    const options = Array.isArray(q && q.options) ? q.options.map((o) => str(o, 200)) : []
    const answer = toIndex(q && q.answer)
    const node = idOf(q && q.node)
    if (!question || options.length !== 4 || options.some((o) => !o)) continue
    if (new Set(options).size !== 4) continue
    if (answer < 0 || answer > 3) continue
    if (!seen.has(node)) continue
    mcq.push({
      node,
      level: LEVELS.includes(q.level) ? q.level : 'medium',
      question,
      options,
      answer,
      explain: str(q.explain, 300),
    })
  }

  const written = []
  const rawWritten = Array.isArray(d.written) ? d.written : []
  for (const q of rawWritten.slice(0, 6)) {
    const question = str(q && q.question, 300)
    const modelAnswer = str(q && q.modelAnswer, 600)
    const node = idOf(q && q.node)
    if (!question || !modelAnswer || !seen.has(node)) continue

    const keywords = (Array.isArray(q.keywords) ? q.keywords : [])
      .map((g) =>
        (Array.isArray(g) ? g : [g])
          .map((w) => str(w, 40).toLowerCase())
          .filter(Boolean)
          .slice(0, 5)
      )
      .filter((g) => g.length > 0)
      .slice(0, 6)
    if (keywords.length < 2) continue

    let need = Number.isInteger(q.need) ? q.need : Math.ceil(keywords.length * 0.6)
    need = Math.max(1, Math.min(need, keywords.length))

    written.push({
      node,
      level: LEVELS.includes(q.level) ? q.level : 'medium',
      question,
      keywords,
      need,
      modelAnswer,
    })
  }

  const diag = `nodes ${nodes.length}/${d.nodes.length}, mcq ${mcq.length}/${d.mcq.length}, written ${written.length}/${rawWritten.length}`
  if (mcq.length < 6) return { reason: 'too few valid mcq (' + diag + ')' }
  if (written.length < 3) return { reason: 'too few valid written (' + diag + ')' }

  ensureLevels(mcq)
  ensureLevels(written)

  const used = new Set([...mcq, ...written].map((x) => x.node))
  const keptNodes = nodes.filter((n) => used.has(n.key))
  if (keptNodes.length < 4) return { reason: 'too few nodes with questions (' + diag + ')' }
  const keep = new Set(keptNodes.map((n) => n.key))

  const edges = []
  const edgeIds = new Set()
  for (const e of Array.isArray(d.edges) ? d.edges.slice(0, 40) : []) {
    const from = idOf(e && e.from)
    const to = idOf(e && e.to)
    if (!keep.has(from) || !keep.has(to) || from === to) continue
    if (edgeIds.has(from + '>' + to) || edgeIds.has(to + '>' + from)) continue
    edgeIds.add(from + '>' + to)
    edges.push({ from, to })
  }

  const root = keptNodes.find((n) => n.importance === 3) || keptNodes[0]
  for (const n of keptNodes) {
    if (n.key !== root.key && !edges.some((e) => e.from === n.key || e.to === n.key)) {
      edges.push({ from: root.key, to: n.key })
    }
  }

  let summary = Array.isArray(d.summary) ? d.summary.map((s) => str(s, 220)).filter(Boolean).slice(0, 7) : []
  if (summary.length === 0) summary = keptNodes.slice(0, 5).map((n) => n.note)

  return {
    clean: {
      title: str(d.title, 40) || 'My notes',
      lang: d.lang === 'ms' ? 'ms' : 'en',
      summary,
      nodes: keptNodes,
      edges,
      mcq,
      written,
    },
  }
}

async function attempt(model, useSchema, key, prompt) {
  const generationConfig = { responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: 16384 }
  if (useSchema) generationConfig.responseJsonSchema = SCHEMA

  let res
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig }),
      signal: AbortSignal.timeout(100000),
    })
  } catch {
    return { kind: 'net' }
  }

  if (!res.ok) {
    let detail = ''
    try {
      const err = await res.json()
      detail = str(err && err.error && err.error.message, 160)
    } catch {
      detail = ''
    }
    return { kind: 'http', status: res.status, detail }
  }

  const data = await res.json()
  const out = readModel(data)
  const result = out.json ? validate(out.json) : { reason: 'could not read the answer as JSON' }
  if (result.clean) return { kind: 'ok', topic: result.clean }

  const preview = out.text.length > 300 ? out.text.slice(0, 160) + ' ... ' + out.text.slice(-120) : out.text
  return { kind: 'bad', reason: `finish=${out.finish}; ${result.reason}`, preview }
}

export default {
  async fetch(request) {
    if (request.method !== 'POST') return send(405, { error: 'method_not_allowed' })

    const key = process.env.GEMINI_API_KEY
    const access = process.env.ACCESS_CODE
    if (!key || !access) return send(500, { error: 'not_configured' })

    let body
    try {
      body = await request.json()
    } catch {
      return send(400, { error: 'bad_request' })
    }
    if (!body || typeof body !== 'object') return send(400, { error: 'bad_request' })

    const code = typeof body.code === 'string' ? body.code.trim() : ''
    if (code !== access.trim()) {
      await new Promise((resolve) => setTimeout(resolve, 800))
      return send(401, { error: 'bad_code' })
    }

    const text = typeof body.text === 'string' ? body.text.trim() : ''
    if (text.length < MIN_CHARS) return send(400, { error: 'too_short', min: MIN_CHARS })
    if (text.length > MAX_CHARS) return send(400, { error: 'too_long', max: MAX_CHARS })

    const prompt = buildPrompt(text)
    const started = Date.now()
    const tried = []
    let sawRateLimit = false
    let badOutput = false
    let lastPreview = ''

    for (const model of MODELS) {
      if (Date.now() - started > 200000) {
        tried.push('stopped: taking too long')
        break
      }

      let out = await attempt(model, true, key, prompt)
      if (out.kind === 'http' && out.status === 400) {
        tried.push(`${model} (with schema): 400 ${out.detail}`)
        out = await attempt(model, false, key, prompt)
      }

      if (out.kind === 'ok') return send(200, { ok: true, model, topic: out.topic })

      if (out.kind === 'net') {
        tried.push(`${model}: timeout or network error`)
      } else if (out.kind === 'http') {
        tried.push(`${model}: ${out.status} ${out.detail}`)
        if (out.status === 429) sawRateLimit = true
      } else {
        badOutput = true
        tried.push(`${model}: ${out.reason}`)
        lastPreview = out.preview
      }
    }

    console.error('generate failed', tried.join(' | '))
    if (badOutput) return send(502, { error: 'bad_ai', tried, preview: lastPreview })
    if (sawRateLimit) return send(429, { error: 'rate_limited', tried })
    return send(502, { error: 'ai_error', tried })
  },
}