/** The small part of Markdown the model is asked to use: headings, lists, bold and paragraphs. */

export interface Run {
  text: string
  bold: boolean
}

export interface Block {
  type: 'heading' | 'bullet' | 'number' | 'text'
  /** The list marker as written, e.g. "3." or "B." */
  marker?: string
  /** Which line of the source this came from, so one line can be corrected. */
  line: number
  /** Set on the answer key heading, so pupils can be handed the question pages alone. */
  newPage?: boolean
  /** Set on a question followed by its options: it stands apart, and stays on their page. */
  keepWithNext?: boolean
  runs: Run[]
}

/** Removes *italic* markers, which we do not set, and leaves sums like 3 * 4 alone. */
export const dropItalics = (text: string) =>
  text.replace(/(?<![*\w])\*(?![*\s])([^*\n]+?)(?<![*\s])\*(?![*\w])/g, '$1')

function toRuns(text: string): Run[] {
  return dropItalics(text)
    .split('**')
    .map((part, i) => ({ text: part.replace(/`/g, ''), bold: i % 2 === 1 }))
    .filter((run) => run.text)
}

export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = []
  for (const [index, raw] of source.split('\n').entries()) {
    const line = raw.trim()
    if (!line || /^([-*_])\1{2,}$/.test(line)) continue
    let match: RegExpMatchArray | null
    if ((match = line.match(/^#{1,6}\s+(.*)$/))) {
      const heading = match[1].replace(/\*\*/g, '')
      const answers = /^(answers?( key)?|marking scheme)\b/i.test(heading) && !blocks.some((b) => b.newPage)
      blocks.push({ line: index, type: 'heading', newPage: answers, runs: toRuns(heading) })
    } else if ((match = line.match(/^[-*•]\s+(.*)$/))) {
      blocks.push({ line: index, type: 'bullet', runs: toRuns(match[1]) })
    } else if ((match = line.match(/^(\d{1,2}[.)]|[A-Da-d][.)])\s+(.*)$/))) {
      blocks.push({ line: index, type: 'number', marker: match[1], runs: toRuns(match[2]) })
    } else {
      blocks.push({ line: index, type: 'text', runs: toRuns(line) })
    }
  }
  return blocks
}

/** Options A to D set in columns under their question, the way exam papers set them. */
export interface OptionRow {
  type: 'options'
  line: number
  columns: 1 | 2 | 4
  options: Block[]
}

/** Blocks as they are laid out on paper, with short options side by side. */
export function layoutBlocks(source: string): (Block | OptionRow)[] {
  const blocks = parseBlocks(source)
  const out: (Block | OptionRow)[] = []
  for (let i = 0; i < blocks.length; i++) {
    const four = blocks.slice(i, i + 4)
    const isSet = four.length === 4 && four.every((b, n) => b.marker?.[0].toUpperCase() === 'ABCD'[n])
    const longest = isSet ? Math.max(...four.map((b) => b.runs.reduce((sum, run) => sum + run.text.length, 0))) : Infinity
    if (!isSet) {
      out.push(blocks[i])
      continue
    }
    const before = out[out.length - 1]
    if (before && (before.type === 'number' || before.type === 'text')) out[out.length - 1] = { ...before, keepWithNext: true }
    // Very long options would be a narrow ribbon of text in two columns.
    out.push({ type: 'options', line: four[0].line, columns: longest <= 15 ? 4 : longest <= 90 ? 2 : 1, options: four })
    i += 3
  }
  return out
}

/** A source line split into its heading or list marker and the words the teacher edits. */
export function splitLine(raw: string): { prefix: string; text: string } {
  const match = raw.match(/^(\s*(?:#{1,6}\s+|[-*•]\s+|(?:\d{1,2}|[A-Da-d])[.)]\s+)?)(.*?)\s*$/)
  return match ? { prefix: match[1], text: match[2] } : { prefix: '', text: raw }
}

/** Replaces one line; clearing the text removes the line. */
export function correctLine(source: string, index: number, text: string): string {
  const lines = source.split('\n')
  const words = text.replace(/\s*\n\s*/g, ' ').trim()
  if (words) lines[index] = splitLine(lines[index]).prefix + words
  else lines.splice(index, 1)
  return lines.join('\n')
}

const written = (source: string) => source.split('\n').map((l) => l.trim()).filter(Boolean)

/** Lines of `content` the AI did not write, and how many lines the teacher corrected in all. */
export function corrections(original: string, content: string): { changed: Set<string>; count: number } {
  if (!original) return { changed: new Set(), count: 0 }
  const left = new Map<string, number>()
  for (const line of written(original)) left.set(line, (left.get(line) ?? 0) + 1)
  const changed = new Set<string>()
  let added = 0
  for (const line of written(content)) {
    const n = left.get(line) ?? 0
    if (n > 0) left.set(line, n - 1)
    else {
      changed.add(line)
      added++
    }
  }
  const removed = [...left.values()].reduce((sum, n) => sum + n, 0)
  return { changed, count: Math.max(added, removed) }
}
