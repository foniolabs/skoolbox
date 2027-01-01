import type { DocumentKind } from '../../lib/documents'

const line = 'h-[5px] rounded-full bg-[#D5DDE9]'

/** A small drawing of each kind of document, used on cards and empty pages. */
export default function MiniPaper({ kind, className = '' }: { kind: DocumentKind; className?: string }) {
  return (
    <div aria-hidden="true" className={`overflow-hidden rounded-md bg-white p-4 shadow-sheet ${className}`}>
      {kind === 'exam' && <div className="mx-auto mb-1.5 h-4 w-3.5 rounded-b-full rounded-t-sm bg-primary" />}
      <div className="mx-auto h-[7px] w-3/5 rounded-full bg-primary-dark" />
      <div className="mx-auto mt-1.5 h-[4px] w-2/5 rounded-full bg-[#D5DDE9]" />
      <div className="mt-4 space-y-2.5">
        {kind === 'note' &&
          [0, 1, 2].map((i) => (
            <div key={i} className="space-y-1.5">
              <div className="h-[6px] w-1/3 rounded-full bg-primary-light" />
              <div className={line} />
              <div className={`${line} w-4/5`} />
            </div>
          ))}
        {kind === 'plan' &&
          [5, 20, 10, 5].map((m, i) => (
            <div key={i} className="flex gap-2">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-accent-light text-[9px] font-bold text-primary">{m}</span>
              <div className="flex-1 space-y-1.5 pt-0.5">
                <div className={line} />
                <div className={`${line} w-2/3`} />
              </div>
            </div>
          ))}
        {(kind === 'questions' || kind === 'exam') &&
          [1, 2, 0].map((right, i) => (
            <div key={i} className="space-y-1.5">
              <div className={`${line} w-11/12`} />
              <div className="flex gap-1.5">
                {[0, 1, 2, 3].map((o) => (
                  <span key={o} className={`h-3.5 w-3.5 rounded-full border-2 ${o === right ? 'border-primary bg-primary' : 'border-[#C3CEDF]'}`} />
                ))}
              </div>
            </div>
          ))}
        {kind === 'quiz' &&
          [1, 2, 3, 4].map((n) => (
            <div key={n} className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-primary">{n}</span>
              <div className={`${line} flex-1`} />
            </div>
          ))}
      </div>
    </div>
  )
}
