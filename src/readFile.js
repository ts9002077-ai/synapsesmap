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

// Reads the text of a PDF, one entry per page. Only text-based PDFs work, not scanned pictures.
export async function readPdfPages(file) {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default

  const data = new Uint8Array(await file.arrayBuffer())
  const doc = await pdfjs.getDocument({ data }).promise
  const pages = []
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
        .replace(/[ \t]+/g, ' ')
        .replace(/ ?\n ?/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    )
  }

  doc.destroy()
  return pages
}