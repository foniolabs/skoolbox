import type { PaperHead } from '../../lib/school'

/** The top of a paper: school, title, subject and class, and a line for the pupil's name. */
export default function Letterhead({ head }: { head: PaperHead }) {
  const { school, letterhead, title, facts, pupilLine, note } = head
  return (
    <header className="mb-5 text-center text-text-primary print:text-black">
      {letterhead && school.name && (
        <div className="mb-4 border-b-[3px] border-double border-text-primary pb-3 print:border-black">
          {school.logo && <img src={school.logo} alt={`${school.name} logo`} className="mx-auto mb-2 h-12 max-w-[110px] print:h-14 object-contain" />}
          <p className="text-balance text-base font-bold uppercase leading-tight tracking-[-0.01em] sm:text-lg print:text-[22px] print:font-extrabold">{school.name}</p>
          {school.address && <p className="mt-1 text-balance text-xs print:text-[13px] leading-snug">{school.address}</p>}
          {school.contact && <p className="text-xs print:text-[13px] leading-snug">{school.contact}</p>}
          {school.motto && <p className="mt-0.5 text-balance text-xs print:text-[13px] italic leading-snug">{school.motto}</p>}
        </div>
      )}
      {!letterhead && school.name && <p className="mb-1 text-sm">{school.name}</p>}
      <h2 className="text-base font-semibold print:text-xl print:font-bold">{title}</h2>
      <p className="mt-2 flex flex-wrap justify-center gap-x-7 gap-y-0.5 text-[13px] print:text-sm">
        {facts.map(([label, value]) => (
          <span key={label}>
            <strong>{label}:</strong> {value}
          </span>
        ))}
      </p>
      {note && <p className="mt-1.5 text-xs font-semibold text-warning print:text-black">{note}</p>}
      {pupilLine && (
        <p className="mt-5 flex items-end gap-5 text-left text-[13px] font-semibold print:text-sm print:font-bold">
          <span className="flex flex-[2.2] items-end gap-2">
            Name: <span className="h-5 flex-1 border-b border-current" />
          </span>
          <span className="flex flex-1 items-end gap-2">
            Date: <span className="h-5 flex-1 border-b border-current" />
          </span>
        </p>
      )}
      {!pupilLine && <div className="mt-3 border-b border-border" />}
    </header>
  )
}
