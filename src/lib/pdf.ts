/**
 * Builds an A4 PDF with the built-in Helvetica fonts, so it works offline with no
 * library and no font files. Widths are measured with Arial, which has the same
 * metrics as Helvetica.
 */
import { layoutBlocks, type Run } from './docMarkdown'
import type { LogoFile, PaperHead } from './school'

const PAGE_W = 595
const PAGE_H = 842
const MARGIN = 56
const TEXT_W = PAGE_W - 2 * MARGIN

// Windows-1252 characters that sit outside Latin-1.
const winAnsi: Record<string, number> = {
  '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99,
}
// What to write instead of characters the built-in fonts do not have.
const spelled: Record<string, string> = {
  '₦': 'N', '→': '->', '←': '<-', '≤': '<=', '≥': '>=', '≈': '~', '≠': '!=', '−': '-', '√': 'sqrt ', 'π': 'pi',
  'ɓ': 'b', 'ɗ': 'd', 'ƙ': 'k', 'Ɓ': 'B', 'Ɗ': 'D', 'Ƙ': 'K',
}

const supported = (c: string) => {
  const code = c.charCodeAt(0)
  return (code >= 32 && code <= 126) || (code >= 160 && code <= 255) || c in winAnsi
}

/** Text reduced to what the fonts can show, e.g. "ẹ" becomes "e" and "₂" becomes "2". */
export function toPdfText(text: string): string {
  return Array.from(text.replace(/\t/g, ' '))
    .map((c) => {
      if (supported(c)) return c
      if (c in spelled) return spelled[c]
      const base = Array.from(c.normalize('NFKD')).filter(supported).join('')
      return base || (/\p{M}/u.test(c) ? '' : '?')
    })
    .join('')
}

const literal = (text: string) =>
  Array.from(text)
    .map((c) => (c in winAnsi ? String.fromCharCode(winAnsi[c]) : c === '(' || c === ')' || c === '\\' ? `\\${c}` : c))
    .join('')

export type Measure = (text: string, bold: boolean, size: number) => number

function canvasMeasure(): Measure {
  const context = document.createElement('canvas').getContext('2d')!
  return (text, bold, size) => {
    context.font = `${bold ? 'bold ' : ''}${size * 10}px Arial, Helvetica, sans-serif`
    return context.measureText(text).width / 10
  }
}

interface Style {
  size: number
  bold?: boolean
  center?: boolean
  italic?: boolean
  indent?: number
  marker?: string
  after?: number
}

export function buildPdf(head: PaperHead, content: string, logo?: LogoFile, measure: Measure = canvasMeasure()): Uint8Array {
  const pages: string[][] = [[]]
  let y = PAGE_H - MARGIN

  const draw = (text: string, x: number, bold: boolean, size: number, italic = false) =>
    pages[pages.length - 1].push(`BT /${italic ? 'F3' : bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${literal(text)}) Tj ET`)

  const rule = (x1: number, x2: number, at: number, weight = 0.7) =>
    pages[pages.length - 1].push(`${weight} w ${x1.toFixed(2)} ${at.toFixed(2)} m ${x2.toFixed(2)} ${at.toFixed(2)} l S`)

  const paragraph = (runs: Run[], { size, bold = false, italic = false, center = false, indent = 0, marker, after = 6 }: Style) => {
    const lineHeight = size * 1.4
    const width = TEXT_W - indent

    // Words (with their trailing spaces), broken further if one is wider than the line.
    const words = runs.flatMap((run) => {
      const heavy = bold || run.bold
      return (toPdfText(run.text).match(/\S+\s*|\s+/g) ?? []).flatMap((word) => {
        if (measure(word, heavy, size) <= width) return [{ text: word, bold: heavy }]
        const pieces = ['']
        for (const c of word) {
          if (measure(pieces[pieces.length - 1] + c, heavy, size) > width) pieces.push('')
          pieces[pieces.length - 1] += c
        }
        return pieces.map((text) => ({ text, bold: heavy }))
      })
    })

    const lines: { text: string; bold: boolean }[][] = [[]]
    let used = 0
    for (const word of words) {
      const w = measure(word.text.trimEnd(), word.bold, size)
      if (used + w > width && used > 0) {
        lines.push([])
        used = 0
      }
      lines[lines.length - 1].push(word)
      used += measure(word.text, word.bold, size)
    }

    lines.forEach((line, i) => {
      if (y - lineHeight < MARGIN) {
        pages.push([])
        y = PAGE_H - MARGIN
      }
      y -= lineHeight
      const total = line.reduce((sum, word) => sum + measure(word.text, word.bold, size), 0)
      let x = MARGIN + (center ? (TEXT_W - total) / 2 : indent)
      if (marker && i === 0) draw(toPdfText(marker), MARGIN + 6, false, size)
      // Neighbouring words in the same weight are written as one string.
      for (let n = 0; n < line.length; ) {
        let text = line[n].text
        const heavy = line[n].bold
        for (n++; n < line.length && line[n].bold === heavy; n++) text += line[n].text
        draw(text, x, heavy, size, italic)
        x += measure(text, heavy, size)
      }
    })
    y -= after
  }

  const plain = (text: string): Run[] => [{ text, bold: false }]

  const { school, letterhead, title, facts, pupilLine, note } = head
  if (!letterhead && school.name) paragraph(plain(school.name), { size: 11, center: true, after: 2 })
  if (letterhead && school.name) {
    const small = { size: 9.5, center: true, after: 0 }
    if (logo) {
      const scale = 46 / Math.max(logo.width, logo.height)
      const w = logo.width * scale
      const h = logo.height * scale
      y -= h
      pages[0].push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${((PAGE_W - w) / 2).toFixed(2)} ${y.toFixed(2)} cm /Logo Do Q`)
      y -= 2
    }
    paragraph(plain(school.name.toUpperCase()), { size: 16, center: true, bold: true, after: 2 })
    if (school.address) paragraph(plain(school.address), small)
    if (school.contact) paragraph(plain(school.contact), small)
    if (school.motto) paragraph(plain(school.motto), { ...small, italic: true })
    y -= 9
    rule(MARGIN, PAGE_W - MARGIN, y, 1.6)
    rule(MARGIN, PAGE_W - MARGIN, y - 3, 0.6)
    y -= 12
  }
  paragraph(plain(title), { size: 15, center: true, bold: true, after: 4 })
  paragraph(
    facts.flatMap(([label, value], i) => [{ text: `${i ? '      ' : ''}${label}: `, bold: true }, { text: value, bold: false }]),
    { size: 10.5, center: true, after: 3 },
  )
  if (note) paragraph(plain(note), { size: 9, center: true, bold: true, after: 2 })
  if (pupilLine) {
    y -= 24
    const date = PAGE_W - MARGIN - 140
    draw('Name:', MARGIN, true, 11)
    rule(MARGIN + 38, date - 14, y - 2)
    draw('Date:', date, true, 11)
    rule(date + 33, PAGE_W - MARGIN, y - 2)
  }
  y -= 14
  for (const block of layoutBlocks(content)) {
    if (block.type === 'options') {
      const size = 11
      const cells = block.options.map((o) => ({ label: toPdfText(`${o.marker}  `), text: toPdfText(o.runs.map((run) => run.text).join('')) }))
      const room = TEXT_W - 26
      // Wide letters can need more room than the character count suggests.
      const columns = block.columns === 4 && cells.some((c) => measure(c.label + c.text, false, size) + 10 > room / 4) ? 2 : block.columns
      const column = room / columns
      for (let i = 0; i < cells.length; i += columns) {
        const row = cells.slice(i, i + columns).map(({ label, text }) => {
          const indent = measure(label, false, size)
          // Words that do not fit in the column carry on underneath, clear of the letter.
          const lines = ['']
          for (const word of text.split(' ')) {
            const last = lines[lines.length - 1]
            const longer = last ? `${last} ${word}` : word
            if (last && measure(longer, false, size) > column - indent - 12) lines.push(word)
            else lines[lines.length - 1] = longer
          }
          return { label, indent, lines }
        })
        const height = Math.max(...row.map((cell) => cell.lines.length))
        if (y - height * size * 1.4 < MARGIN) {
          pages.push([])
          y = PAGE_H - MARGIN
        }
        for (let n = 0; n < height; n++) {
          y -= size * 1.4
          row.forEach((cell, c) => {
            const x = MARGIN + 26 + c * column
            if (n === 0) draw(cell.label, x, false, size)
            if (cell.lines[n]) draw(cell.lines[n], x + cell.indent, false, size)
          })
        }
        y -= 2
      }
      y -= 6
      continue
    }
    // A question moves to the next page rather than leave its options behind.
    if (block.type !== 'heading' && block.keepWithNext && y - 100 < MARGIN) {
      pages.push([])
      y = PAGE_H - MARGIN
    }
    if (block.type === 'heading') {
      // Keep a heading with at least two lines of what follows it.
      if (block.newPage || y - 70 < MARGIN) {
        pages.push([])
        y = PAGE_H - MARGIN
      }
      y -= 6
      paragraph(block.runs, { size: 13, bold: true, after: 5 })
    } else if (block.type === 'text') {
      if (block.keepWithNext) y -= 5
      paragraph(block.runs, { size: 11 })
    }
    else {
      if (block.keepWithNext) y -= 5
      paragraph(block.runs, { size: 11, indent: 26, marker: block.type === 'bullet' ? '•' : block.marker, after: 3 })
    }
  }

  // Objects: 1 catalog, 2 page list, 3 to 5 fonts, the logo if there is one, then a page and its text for each page.
  const firstPage = logo ? 7 : 6
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${firstPage + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>',
    ...(logo
      ? [
          `<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.bytes.length} >>\nstream\n` +
            `${Array.from(logo.bytes, (b) => String.fromCharCode(b)).join('')}\nendstream`,
        ]
      : []),
    ...pages.flatMap((lines, i) => {
      const stream = lines.join('\n')
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >>${logo ? ' /XObject << /Logo 6 0 R >>' : ''} >> /Contents ${firstPage + 1 + i * 2} 0 R >>`,
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
      ]
    }),
  ]

  // Every character from here on is one byte, so string length is the byte offset.
  let out = '%PDF-1.4\n'
  const offsets = objects.map((body, i) => {
    const offset = out.length
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
    return offset
  })
  const xref = out.length
  out +=
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return Uint8Array.from(out, (c) => c.charCodeAt(0))
}
