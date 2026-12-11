const MODELS = [process.env.GEMINI_MODEL, 'gemini-3.8-flash', 'gemini-3.5-flash-lite'].filter(Boolean)
const MIN_CHARS = 200
const MAX_CHARS = 6000
const LEVELS = ['easy', 'medium', 'hard']

function send(status, body) {
  return Response.json(body, { status })
}

function str(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function buildPrompt(notes) {
  return `You are helping a student turn study notes into an interactive concept map and quiz.

Use ONLY facts that appear in the notes below. Do not add outside facts. Write everything in the same language as the notes.

Return ONE JSON object with exactly this shape:
{
  "title": "short topic title, max 40 characters",
  "lang": "en" or "ms" (the language of the notes; use "en" if it is neither English nor Malay),
  "summary": ["5 to 7 short sentences summarising the notes"],
  "nodes": [
    { "key": "n1", "label": "concept name, max 28 characters", "note": "1 to 3 sentence explanation taken from the notes", "importance": 1 }
  ],
  "edges": [ { "from": "n1", "to": "n2" } ],
  "mcq": [
    { "node": "n1", "level": "easy", "question": "...", "options": ["...", "...", "...", "..."], "answer": 0 }
  ],
  "written": [
    { "node": "n1", "level": "easy", "question": "...", "keywords": [["word or phrase", "synonym"], ["another key point"]], "need": 2, "modelAnswer": "..." }
  ]
}

Rules:
- 8 to 10 nodes. Exactly one node has importance 3 (the main topic), 3 to 4 nodes have importance 2, the rest importance 1.
- Edges show how concepts relate and flow from general to specific, or from cause to effect. Use 9 to 14 edges. Every node must have at least one edge. Never connect a node to itself.
- 10 mcq questions, each with exactly 4 options and exactly one correct option. "answer" is the index 0 to 3 of the correct option. Vary the position of the correct answer. Wrong options must be plausible but clearly wrong according to the notes.
- Levels are "easy", "medium" and "hard". Include at least 3 easy, 3 medium and 2 hard mcq questions.
- 3 written questions: one "easy", one "medium", one "hard". Each has 3 to 5 key points in "keywords". Each key point is a list of 1 to 4 lowercase words or short phrases that show the student mentioned that point. "need" is how many key points a passing answer must contain (at least 2). "modelAnswer" is a short correct answer based on the notes.
- Every question's "node" must be one of the node keys. Together the questions must cover every node at least once.
- Output only the JSON, with no explanations and no code fences.

NOTES:
"""
${notes}
"""`
}

function readModelText(data) {
  const parts =
    data &&
    data.candidates &&
    data.candidates[0] &&
    data.candidates[0].content &&
    data.candidates[0].content.parts
  if (!Array.isArray(parts)) return null

  let text = parts.map((p) => p.text || '').join('').trim()
  text = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()

  try {
    return JSON.parse(text)
  } catch {
    return null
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
  if (!d || typeof d !== 'object') return null
  if (!Array.isArray(d.nodes) || !Array.isArray(d.mcq)) return null

  const nodes = []
  const seen = new Set()
  for (const n of d.nodes.slice(0, 14)) {
    const key = str(n && n.key, 20)
    const label = str(n && n.label, 32)
    const note = str(n && n.note, 450)
    if (!key || !label || !note || seen.has(key)) continue
    seen.add(key)
    nodes.push({ key, label, note, importance: [1, 2, 3].includes(n.importance) ? n.importance : 1 })
  }

  const mcq = []
  for (const q of d.mcq.slice(0, 14)) {
    const question = str(q && q.question, 300)
    const options = Array.isArray(q && q.options) ? q.options.map((o) => str(o, 200)) : []
    if (!question || options.length !== 4 || options.some((o) => !o)) continue
    if (new Set(options).size !== 4) continue
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) continue
    if (!seen.has(q.node)) continue
    mcq.push({
      node: q.node,
      level: LEVELS.includes(q.level) ? q.level : 'medium',
      question,
      options,
      answer: q.answer,
    })
  }

  const written = []
  for (const q of Array.isArray(d.written) ? d.written.slice(0, 5) : []) {
    const question = str(q && q.question, 300)
    const modelAnswer = str(q && q.modelAnswer, 600)
    if (!question || !modelAnswer || !seen.has(q.node)) continue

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
      node: q.node,
      level: LEVELS.includes(q.level) ? q.level : 'medium',
      question,
      keywords,
      need,
      modelAnswer,
    })
  }

  if (mcq.length < 6 || written.length < 3) return null
  ensureLevels(mcq)
  ensureLevels(written)

  const used = new Set([...mcq, ...written].map((x) => x.node))
  const keptNodes = nodes.filter((n) => used.has(n.key))
  if (keptNodes.length < 4) return null
  const keep = new Set(keptNodes.map((n) => n.key))

  const edges = []
  const edgeIds = new Set()
  for (const e of Array.isArray(d.edges) ? d.edges.slice(0, 40) : []) {
    const from = e && e.from
    const to = e && e.to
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
    title: str(d.title, 40) || 'My notes',
    lang: d.lang === 'ms' ? 'ms' : 'en',
    summary,
    nodes: keptNodes,
    edges,
    mcq,
    written,
  }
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
    let sawRateLimit = false
    let badOutput = false
    let lastStatus = 0
    let lastDetail = ''

    for (const model of MODELS) {
      let res
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: 8192 },
          }),
          signal: AbortSignal.timeout(50000),
        })
      } catch {
        lastDetail = 'timeout or network error'
        continue
      }

      if (res.ok) {
        const data = await res.json()
        const clean = validate(readModelText(data))
        if (clean) return send(200, { ok: true, model, topic: clean })
        badOutput = true
        continue
      }

      lastStatus = res.status
      if (res.status === 429) sawRateLimit = true
      try {
        const err = await res.json()
        lastDetail = str(err && err.error && err.error.message, 200)
      } catch {
        lastDetail = ''
      }
    }

    console.error('generate failed', lastStatus, lastDetail)
    if (badOutput) return send(502, { error: 'bad_ai' })
    if (sawRateLimit) return send(429, { error: 'rate_limited' })
    return send(502, { error: 'ai_error', detail: `${lastStatus} ${lastDetail}`.trim() })
  },
}