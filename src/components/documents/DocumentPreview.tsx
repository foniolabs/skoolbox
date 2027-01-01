import { useRef, useState, type ReactNode } from 'react'
import { layoutBlocks, splitLine, type Run } from '../../lib/docMarkdown'
import type { PaperHead } from '../../lib/school'
import Letterhead from './Letterhead'

function Runs({ runs }: { runs: Run[] }) {
  return runs.map((run, i) => (run.bold ? <strong key={i}>{run.text}</strong> : <span key={i}>{run.text}</span>))
}

/** The box that replaces a line while the teacher corrects it. */
function LineEditor({ value, onDone }: { value: string; onDone: (text: string | null) => void }) {
  const [text, setText] = useState(value)
  // Enter and Escape close the box, which also fires blur; only the first one counts.
  const closed = useRef(false)
  const close = (result: string | null) => {
    if (closed.current) return
    closed.current = true
    onDone(result)
  }

  return (
    <textarea
      autoFocus
      aria-label="Correct this line. Press Enter to keep it or Escape to cancel."
      rows={Math.max(1, Math.ceil(value.length / 70))}
      className="mb-2 w-full resize-y rounded-lg border border-primary bg-white px-2.5 py-1.5 text-[13.5px] outline-none ring-2 ring-primary/20"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => close(text)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') close(null)
        if (e.key === 'Enter') {
          e.preventDefault()
          close(text)
        }
      }}
    />
  )
}

const optionGrid = {
  1: '',
  2: 'sm:grid-cols-2 print:grid-cols-2',
  4: 'grid-cols-2 sm:grid-cols-4 print:grid-cols-4',
}

interface Props {
  head: PaperHead
  content: string
  /** Given when the teacher may correct lines by clicking them. */
  onCorrect?: (line: number, text: string) => void
  /** Lines that differ from what the AI wrote. */
  changed?: Set<string>
}

export default function DocumentPreview({ head, content, onCorrect, changed }: Props) {
  const [editing, setEditing] = useState<number | null>(null)
  const lines = content.split('\n')

  const line = (index: number, shown: ReactNode, keep = false) => {
    if (onCorrect && editing === index) {
      return (
        <LineEditor
          key={index}
          value={splitLine(lines[index]).text}
          onDone={(text) => {
            setEditing(null)
            if (text !== null) onCorrect(index, text)
          }}
        />
      )
    }
    const corrected = changed?.has(lines[index].trim())
    return (
      <div
        key={index}
        role={onCorrect ? 'button' : undefined}
        tabIndex={onCorrect ? 0 : undefined}
        title={onCorrect ? (corrected ? 'You corrected this line. Click to change it.' : 'Click to correct this line') : undefined}
        onClick={onCorrect ? () => setEditing(index) : undefined}
        onKeyDown={
          onCorrect
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setEditing(index)
                }
              }
            : undefined
        }
        className={`${keep ? 'break-after-avoid' : ''} -mx-2 rounded-r-md border-l-2 px-2 ${corrected ? 'border-primary print:border-transparent' : 'border-transparent'} ${onCorrect ? 'cursor-text hover:bg-accent-light' : ''}`}
      >
        {shown}
      </div>
    )
  }

  return (
    <article className="text-[13.5px] leading-relaxed text-text-primary print:text-[13.5px] print:leading-normal print:text-black">
      <Letterhead head={head} />
      {layoutBlocks(content).map((block) => {
        if (block.type === 'options')
          return (
            <div key={block.line} className={`mb-3 grid break-inside-avoid gap-x-6 pl-9 ${optionGrid[block.columns]}`}>
              {block.options.map((option) =>
                line(
                  option.line,
                  <p className="mb-1 flex gap-2">
                    <span className="shrink-0">{option.marker}</span>
                    <span>
                      <Runs runs={option.runs} />
                    </span>
                  </p>,
                ),
              )}
            </div>
          )
        if (block.type === 'heading')
          return (
            <div key={block.line} className={`break-after-avoid ${block.newPage ? 'print:break-before-page' : ''}`}>
              {line(
                block.line,
                <h3 className="mb-1.5 mt-3.5 text-sm font-semibold print:font-bold">
                  <Runs runs={block.runs} />
                </h3>,
              )}
            </div>
          )
        if (block.type === 'text')
          return line(
            block.line,
            <p className="mb-2">
              <Runs runs={block.runs} />
            </p>,
          )
        return line(
          block.line,
          <p className={`mb-1 flex gap-2 pl-2 ${block.keepWithNext ? 'mt-2 font-medium' : ''}`}>
            <span className="min-w-[1.25rem] shrink-0">{block.type === 'bullet' ? '•' : block.marker}</span>
            <span>
              <Runs runs={block.runs} />
            </span>
          </p>,
          block.keepWithNext,
        )
      })}
    </article>
  )
}
