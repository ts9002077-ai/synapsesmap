export const MAX_FILE_MB = 15
const MAX_PAGES = 200

export function fileKind(file) {
  const name = (file.name || '').toLowerCase()
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf'
  if (file.type === 'text/plain' || name.endsWith('.txt') || name.endsWith('.md')) return 'text'
  return 'other'
}

export async function readTextFile(file) {
  const text = (await file.text()).replace(/\r\n/g, '\n').trim()
  return [text]
}

function why(e) {
  if (!e) return 'unknown error'
  const name = e.name && e.name !== 'Error' ? e.name + ': ' : ''
  return (name + (e.message || String(e))).slice(0, 140)
}

// Reads the text of a PDF, one entry per page. Only text-based PDFs work, not scanned pictures.
export async function readPdfPages(file) {
  let pdfjs
  try {
    const [lib, worker] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.mjs?url'),
    ])
    lib.GlobalWorkerOptions.workerSrc = worker.default
    pdfjs = lib
  } catch (e) {
    throw new Error('the PDF reader did not load (' + why(e) + ')')
  }

  let task = null
  let doc = null
  try {
    const data = new Uint8Array(await file.arrayBuffer())
    task = pdfjs.getDocument({ data })
    doc = await task.promise
  } catch (e) {
    throw new Error('the PDF could not be opened (' + why(e) + ')')
  }

  const pages = []
  try {
    const count = Math.min(doc.numPages, MAX_PAGES)
    for (let i = 1; i <= count; i++) {
      const page = await doc.getPage(i)
      const content = await page.getTextContent()
      let text = ''
      for (const item of content.items) {
        if (!('str' in item)) continue
        text += item.str
        text += item.hasEOL ? '\n' : ' '
      }
      pages.push(
        text
          .replace(/[\uE000-\uF8FF\uFFFD]/g, '•')
          .replace(/[ \t]+/g, ' ')
          .replace(/ ?\n ?/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim()
      )
    }
  } catch (e) {
    throw new Error('reading the pages failed (' + why(e) + ')')
  } finally {
    // Cleaning up is optional, so a failure here must never lose the text we already read
    try {
      if (task && typeof task.destroy === 'function') await task.destroy()
      else if (doc && typeof doc.destroy === 'function') await doc.destroy()
    } catch {
      // ignore cleanup problems
    }
  }

  return pages
}