/** Builds a Word (.docx) file: a few XML parts in an uncompressed zip. */
import { layoutBlocks, type Block, type OptionRow, type Run } from './docMarkdown'
import type { LogoFile, PaperHead } from './school'

const xml = (text: string) =>
  text
    // Characters XML 1.0 forbids would stop Word opening the file.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

interface Style {
  size?: number
  bold?: boolean
  italic?: boolean
  indent?: boolean
  center?: boolean
  newPage?: boolean
  keepNext?: boolean
  before?: number
  after?: number
  /** Paragraph properties that come before the spacing. */
  extra?: string
}

function paragraph(
  runs: Run[],
  { size = 22, bold = false, italic = false, indent = false, center = false, newPage = false, keepNext = false, before, after, extra = '' }: Style = {},
): string {
  const props =
    (keepNext ? '<w:keepNext/>' : '') +
    (newPage ? '<w:pageBreakBefore/>' : '') +
    extra +
    `<w:spacing${before ? ` w:before="${before}"` : ''} w:after="${after ?? (bold && size > 22 ? 160 : 100)}"/>` +
    (indent ? '<w:ind w:left="567" w:hanging="283"/>' : '') +
    (center ? '<w:jc w:val="center"/>' : '')
  const body = runs
    .map(
      (run) =>
        `<w:r><w:rPr>${bold || run.bold ? '<w:b/>' : ''}${italic ? '<w:i/>' : ''}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${xml(run.text)}</w:t></w:r>`,
    )
    .join('')
  return `<w:p><w:pPr>${props}</w:pPr>${body}</w:p>`
}

const plain = (text: string): Run[] => [{ text, bold: false }]

/** The logo at 0.65 inches on its longer side, in Word's units. */
function picture(logo: LogoFile): string {
  const scale = 594000 / Math.max(logo.width, logo.height)
  const size = `cx="${Math.round(logo.width * scale)}" cy="${Math.round(logo.height * scale)}"`
  return (
    '<w:p><w:pPr><w:spacing w:after="60"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing>' +
    `<wp:inline><wp:extent ${size}/><wp:docPr id="1" name="School logo" descr="School logo"/>` +
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>' +
    '<pic:nvPicPr><pic:cNvPr id="1" name="logo.jpg"/><pic:cNvPicPr/></pic:nvPicPr>' +
    '<pic:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'
  )
}

function headXml({ school, letterhead, title, facts, pupilLine, note }: PaperHead, logo?: LogoFile): string[] {
  const parts: string[] = []
  if (!letterhead && school.name) parts.push(paragraph(plain(school.name), { center: true, after: 40 }))
  if (letterhead && school.name) {
    if (logo) parts.push(picture(logo))
    parts.push(
      paragraph(plain(school.name.toUpperCase()), { size: 32, bold: true, center: true, after: 40 }),
      ...[school.address, school.contact].filter(Boolean).map((line) => paragraph(plain(line), { size: 19, center: true, after: 0 })),
      school.motto ? paragraph(plain(school.motto), { size: 19, italic: true, center: true, after: 0 }) : '',
      paragraph([], { size: 8, after: 160, extra: '<w:pBdr><w:bottom w:val="double" w:sz="6" w:space="1" w:color="auto"/></w:pBdr>' }),
    )
  }
  parts.push(
    paragraph(plain(title), { size: 30, bold: true, center: true, after: 80 }),
    paragraph(
      facts.flatMap(([label, value], i) => [{ text: `${i ? '        ' : ''}${label}: `, bold: true }, { text: value, bold: false }]),
      { center: true },
    ),
  )
  if (note) parts.push(paragraph(plain(note), { size: 18, bold: true, center: true }))
  if (pupilLine) {
    parts.push(
      '<w:p><w:pPr><w:tabs><w:tab w:val="left" w:leader="underscore" w:pos="6400"/><w:tab w:val="right" w:leader="underscore" w:pos="9638"/></w:tabs>' +
        '<w:spacing w:before="200" w:after="200"/></w:pPr>' +
        '<w:r><w:rPr><w:b/><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">Name: </w:t><w:tab/><w:t xml:space="preserve">   Date: </w:t><w:tab/></w:r></w:p>',
    )
  }
  return parts
}

/** Options in the columns of a table without borders, so long ones wrap inside their column. */
function optionRows({ columns, options }: OptionRow): string {
  const width = 9071 // the text width less the indent
  const column = Math.floor(width / columns)
  const run = (part: Run) => `<w:r><w:rPr>${part.bold ? '<w:b/>' : ''}<w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${xml(part.text)}</w:t></w:r>`
  const cell = (option: Block | undefined, last: boolean) =>
    `<w:tc><w:tcPr><w:tcW w:w="${column}" w:type="dxa"/></w:tcPr>` +
    `<w:p><w:pPr>${last ? '' : '<w:keepNext/>'}<w:spacing w:after="${last ? 160 : 40}"/><w:ind w:left="340" w:hanging="340"/></w:pPr>` +
    (option ? [...plain(`${option.marker}  `), ...option.runs].map(run).join('') : '') +
    '</w:p></w:tc>'
  let rows = ''
  for (let i = 0; i < options.length; i += columns) {
    const last = i + columns >= options.length
    rows += '<w:tr><w:trPr><w:cantSplit/></w:trPr>' + Array.from({ length: columns }, (_, n) => cell(options[i + n], last)).join('') + '</w:tr>'
  }
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${width}" w:type="dxa"/><w:tblInd w:w="567" w:type="dxa"/><w:tblLayout w:type="fixed"/>` +
    '<w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="170" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
    `<w:tblGrid>${`<w:gridCol w:w="${column}"/>`.repeat(columns)}</w:tblGrid>${rows}</w:tbl>`
  )
}

function documentXml(head: PaperHead, content: string, logo?: LogoFile): string {
  const parts = [
    ...headXml(head, logo),
    ...layoutBlocks(content).map((block) => {
      if (block.type === 'options') return optionRows(block)
      if (block.type === 'heading') return paragraph(block.runs, { size: 26, bold: true, newPage: block.newPage })
      if (block.type === 'bullet') return paragraph([...plain('•  '), ...block.runs], { indent: true })
      if (block.type === 'number') return paragraph([...plain(`${block.marker}  `), ...block.runs], { indent: true, keepNext: block.keepWithNext, before: block.keepWithNext ? 80 : 0 })
      return paragraph(block.runs)
    }),
  ]
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>' +
    parts.join('') +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr>' +
    '</w:body></w:document>'
  )
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function zip(files: [string, string | Uint8Array][]): Uint8Array {
  const encoder = new TextEncoder()
  const out: number[] = []
  const directory: number[] = []
  const u16 = (to: number[], v: number) => to.push(v & 0xff, (v >>> 8) & 0xff)
  const u32 = (to: number[], v: number) => to.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff)
  const bytes = (to: number[], data: Uint8Array) => data.forEach((b) => to.push(b))

  for (const [name, body] of files) {
    const nameBytes = encoder.encode(name)
    const data = typeof body === 'string' ? encoder.encode(body) : body
    const crc = crc32(data)
    const offset = out.length
    // Sizes and checksum, shared by the local header and the directory entry.
    const facts = (to: number[]) => {
      u16(to, 20) // version needed
      u16(to, 0x0800) // UTF-8 names
      u16(to, 0) // stored
      u32(to, 0x00210000) // 1 Jan 1980
      u32(to, crc)
      u32(to, data.length)
      u32(to, data.length)
      u16(to, nameBytes.length)
      u16(to, 0) // extra
    }
    u32(out, 0x04034b50)
    facts(out)
    bytes(out, nameBytes)
    bytes(out, data)
    u32(directory, 0x02014b50)
    u16(directory, 20)
    facts(directory)
    u16(directory, 0) // comment
    u16(directory, 0) // disk
    u16(directory, 0) // internal attributes
    u32(directory, 0) // external attributes
    u32(directory, offset)
    bytes(directory, nameBytes)
  }

  const start = out.length
  directory.forEach((b) => out.push(b))
  u32(out, 0x06054b50)
  u16(out, 0)
  u16(out, 0)
  u16(out, files.length)
  u16(out, files.length)
  u32(out, directory.length)
  u32(out, start)
  u16(out, 0)
  return new Uint8Array(out)
}

export function buildDocx(head: PaperHead, content: string, logo?: LogoFile): Uint8Array {
  return zip([
    [
      '[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ],
    [
      '_rels/.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    ],
    ['word/document.xml', documentXml(head, content, logo)],
    ...(logo
      ? ([
          [
            'word/_rels/document.xml.rels',
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
              '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.jpg"/></Relationships>',
          ],
          ['word/media/logo.jpg', logo.bytes],
        ] as [string, string | Uint8Array][])
      : []),
  ])
}
