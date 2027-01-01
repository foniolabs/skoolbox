import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Check, CheckCircle2, FileDown, FileText, Loader2, Pencil, PenLine, Printer, Save, Square, type LucideIcon } from 'lucide-react'
import { Link, useSearchParams } from '../lib/router'
import { useAuthStore } from '../stores/useAuthStore'
import { useSchoolStore } from '../stores/useSchoolStore'
import { logoForExport, type PaperHead } from '../lib/school'
import { getSubjects } from '../lib/tauri/commands'
import {
  cancelGeneration,
  saveAs,
  type SaveFormat,
  generateDocument,
  kindInfo,
  listDocuments,
  saveDocument,
  type DocumentKind,
} from '../lib/documents'
import { buildDocx } from '../lib/docx'
import { buildPdf } from '../lib/pdf'
import { correctLine, corrections } from '../lib/docMarkdown'
import DocumentPreview from '../components/documents/DocumentPreview'
import MiniPaper from '../components/documents/MiniPaper'
import { kindLook } from '../components/documents/kindLook'
import Button from '../components/shared/Button'

const classes = [
  'Nursery 1', 'Nursery 2', 'Nursery 3',
  'Pry 1', 'Pry 2', 'Pry 3', 'Pry 4', 'Pry 5', 'Pry 6',
  'JSS1', 'JSS2', 'JSS3', 'SS1', 'SS2', 'SS3',
]

const commonSubjects = ['Mathematics', 'English Studies', 'Basic Science', 'Social Studies', 'Civic Education']

// Which test or exam it is. The choice becomes the heading on the paper.
const sittings: Partial<Record<DocumentKind, string[]>> = {
  questions: ['First test', 'Second test'],
  exam: ['First term examination', 'Second term examination', 'Third term examination'],
}

type Style = 'objective' | 'essay' | 'both'
const styleNames: Record<Style, string> = { objective: 'Objective', essay: 'Essay', both: 'Both' }

// The numbers offered on each paper, and what it starts with.
const papers: Partial<Record<DocumentKind, { objectives: number[]; essays: number[]; start: [Style, number, number] }>> = {
  questions: { objectives: [5, 10, 15, 20], essays: [1, 2, 3, 5], start: ['both', 10, 2] },
  exam: { objectives: [10, 15, 20, 30], essays: [2, 3, 4, 5, 6], start: ['both', 20, 5] },
  quiz: { objectives: [3, 5, 7, 10], essays: [1, 2, 3, 5], start: ['objective', 5, 2] },
}

const examples = [
  { topic: 'The water cycle', subject: 'Basic Science', classLevel: 'Pry 4' },
  { topic: 'Adding fractions', subject: 'Mathematics', classLevel: 'JSS1' },
  { topic: 'Nouns and verbs', subject: 'English Studies', classLevel: 'Pry 6' },
]

const field =
  'min-h-[34px] w-full rounded-lg border border-border bg-white px-2.5 text-[13px] font-normal text-text-primary placeholder:text-text-muted/80 outline-none transition-colors hover:border-[#B9C5D8] focus:border-primary focus:ring-2 focus:ring-primary/20'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[13px] font-medium text-text-primary">
      {label}
      {children}
    </label>
  )
}

/** A few sensible numbers to pick from, instead of typing one. */
function Choices<T extends string | number>({ label, options, value, onChange, show = String }: { label: string; options: T[]; value: T; onChange: (n: T) => void; show?: (n: T) => string }) {
  return (
    <fieldset>
      <legend className="mb-1 text-[13px] font-medium text-text-primary">{label}</legend>
      <div className="flex gap-0.5 rounded-lg bg-[#EFF1F5] p-0.5">
        {options.map((n) => (
          <label key={n} className="flex-1 cursor-pointer">
            <input type="radio" name={label} className="peer sr-only" checked={value === n} onChange={() => onChange(n)} />
            <span className="grid h-7 place-items-center rounded-lg text-xs font-medium text-text-secondary transition-colors hover:text-text-primary peer-checked:bg-white peer-checked:text-primary peer-checked:shadow-sm peer-focus-visible:ring-2 peer-focus-visible:ring-primary">
              {show(n)}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function Tool({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-text-primary transition-colors hover:bg-bg-app">
      <Icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> {label}
    </button>
  )
}

export default function CreatePage({ kind }: { kind: DocumentKind }) {
  const [params] = useSearchParams()
  const openId = params.get('id')
  const teacher = useAuthStore((s) => s.user?.full_name)

  const [classLevel, setClassLevel] = useState('Pry 4')
  const [subject, setSubject] = useState('')
  const [topic, setTopic] = useState(params.get('topic') ?? '')
  const [minutes, setMinutes] = useState(40)
  const paper = papers[kind]
  const [style, setStyle] = useState<Style>(paper?.start[0] ?? 'both')
  const [objectives, setObjectives] = useState(paper?.start[1] ?? 0)
  const [essays, setEssays] = useState(paper?.start[2] ?? 0)
  const [extra, setExtra] = useState('')
  const [sitting, setSitting] = useState(sittings[kind]?.[0] ?? '')
  const { school, canEdit, loaded } = useSchoolStore()
  const [subjects, setSubjects] = useState(commonSubjects)

  const [docId, setDocId] = useState('')
  const [content, setContent] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  // The AI's first version, and when the teacher confirmed the current text.
  const [original, setOriginal] = useState('')
  const [checkedAt, setCheckedAt] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  // A stopped or abandoned run must not write into the page afterwards.
  const run = useRef(0)

  const label = kindInfo[kind].label
  const look = kindLook[kind]
  const heading = sitting || label
  const title = topic.trim() ? `${heading}: ${topic.trim()}` : heading
  const head: PaperHead = {
    school,
    letterhead: kind === 'exam',
    // Pupils should not see the topics on an exam; they stay in the saved title.
    title: kind === 'exam' ? heading : title,
    facts: ([['Subject', subject.trim()], ['Class', classLevel], ['Teacher', kind === 'exam' ? '' : (teacher ?? '')]] as [string, string][]).filter(([, value]) => value),
    pupilLine: !!paper,
    // Printed and exported with the document until the teacher has confirmed it.
    note: checkedAt ? '' : 'NOT YET CHECKED BY THE TEACHER',
  }
  const wordFile: SaveFormat = { extension: 'docx', build: async () => buildDocx(head, content, await logoForExport(school.logo)) }
  const pdfFile: SaveFormat = { extension: 'pdf', build: async () => buildPdf(head, content, await logoForExport(school.logo)) }
  const review = corrections(original, content)

  useEffect(() => {
    getSubjects()
      .then((list) => setSubjects([...new Set([...commonSubjects, ...list.map((s) => s.name)])].sort()))
      .catch(() => {})
    return () => {
      run.current += 1
      cancelGeneration().catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (!openId) return
    listDocuments()
      .then((all) => {
        const doc = all.find((d) => d.id === openId)
        if (!doc) return setError('That document is no longer there.')
        setDocId(doc.id)
        setClassLevel(doc.class_level)
        setSubject(doc.subject)
        setTopic(doc.topic)
        // Which test or exam it was is kept in the title, in front of the topic.
        setSitting(sittings[doc.kind]?.find((s) => doc.title.startsWith(`${s}:`)) ?? '')
        setContent(doc.content)
        setOriginal(doc.original_content)
        setCheckedAt(doc.checked_at)
      })
      .catch((e) => setError(String(e)))
  }, [openId])

  // Warn before the window closes on unsaved work.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const save = useCallback(
    async (text: string, id: string, checked: string, first: string) => {
      const saved = await saveDocument({
        id,
        kind,
        title,
        class_level: classLevel,
        subject: subject.trim(),
        topic: topic.trim(),
        content: text,
        updated_at: '',
        original_content: first,
        checked_at: checked,
      })
      setDocId(saved.id)
      setDirty(false)
      return saved.id
    },
    [kind, title, classLevel, subject, topic],
  )

  const write = async (e: FormEvent) => {
    e.preventDefault()
    const mine = ++run.current
    setBusy(true)
    setEditing(false)
    setError('')
    setMessage('')
    setContent('')
    setOriginal('')
    setCheckedAt('')
    // Writing again makes a new document, so the earlier one is not lost.
    setDocId('')
    let text = ''
    try {
      await generateDocument(
        { kind, classLevel, subject: subject.trim(), topic: topic.trim(), minutes, objectives: style === 'essay' ? 0 : objectives, essays: style === 'objective' ? 0 : essays, extra },
        (piece) => {
          if (run.current !== mine) return
          text += piece
          setContent(text)
        },
      )
    } catch (err) {
      if (run.current === mine) setError(String(err))
    }
    if (run.current !== mine) return
    setBusy(false)
    if (!text.trim()) return
    setDirty(true)
    setOriginal(text)
    try {
      await save(text, '', '', text)
      setMessage('Saved to My documents.')
    } catch (err) {
      setError(`Could not save: ${err}`)
    }
  }

  const stop = async () => {
    run.current += 1
    setBusy(false)
    setDirty(!!content.trim())
    setOriginal(content)
    setMessage('Stopped. Save it if you want to keep this part.')
    await cancelGeneration().catch(() => {})
  }

  const correct = (line: number, words: string) => {
    const next = correctLine(content, line, words)
    if (next === content) return
    setContent(next)
    setCheckedAt('')
    setDirty(true)
    void action(async () => (await save(next, docId, '', original), 'Correction saved.'))
  }

  const markChecked = () =>
    action(async () => {
      const now = new Date().toISOString()
      await save(content, docId, now, original)
      setCheckedAt(now)
      setEditing(false)
      return 'Marked as checked.'
    })

  const action = async (work: () => Promise<string>) => {
    setError('')
    try {
      setMessage(await work())
    } catch (err) {
      setError(String(err))
    }
  }


  return (
    <div className="grid gap-3 lg:grid-cols-[290px_minmax(0,1fr)] print:block">
      <form onSubmit={write} className="self-start rounded-xl bg-white p-4 shadow-card print:hidden lg:sticky lg:top-3">
        <h1 className="flex items-center gap-2 text-base font-semibold leading-tight text-text-primary">
          <look.icon className="h-4 w-4 text-primary" aria-hidden="true" /> {label}
        </h1>
        <p className="mt-1 text-xs text-text-secondary">{look.about}</p>

        <div className="mt-4 space-y-3">
          {sittings[kind] && (
            <Choices label={kind === 'exam' ? 'Which exam?' : 'Which test?'} options={sittings[kind]} value={sitting} onChange={setSitting} show={(s) => s.replace(' examination', '')} />
          )}
          <Field label={kind === 'exam' ? 'Topics covered this term' : 'Topic'}>
            <input className={field} required maxLength={150} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={kind === 'exam' ? 'Nouns, verbs, comprehension' : 'The water cycle'} />
          </Field>
          <div className="grid grid-cols-[1fr_1.35fr] gap-3">
            <Field label="Class">
              <select className={field} value={classLevel} onChange={(e) => setClassLevel(e.target.value)}>
                {classes.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Subject">
              <input className={field} list="subjects" required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Basic Science" />
              <datalist id="subjects">
                {subjects.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </Field>
          </div>
          {paper ? (
            <>
              <Choices label="Type of questions" options={Object.keys(styleNames) as Style[]} value={style} onChange={setStyle} show={(s) => styleNames[s]} />
              {style !== 'essay' && <Choices label="How many objective questions?" options={paper.objectives} value={objectives} onChange={setObjectives} />}
              {style !== 'objective' && <Choices label="How many essay questions?" options={paper.essays} value={essays} onChange={setEssays} />}
            </>
          ) : (
            <Choices label="Lesson length in minutes" options={[30, 40, 60, 80]} value={minutes} onChange={setMinutes} />
          )}
          <Field label="Anything to include? (optional)">
            <textarea className={`${field} resize-none py-1.5`} rows={2} maxLength={800} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="A simple class activity" />
          </Field>
          {kind === 'exam' && loaded && !school.name && canEdit && (
            <p className="text-xs text-text-secondary">
              <Link to="/school" className="font-semibold text-primary hover:underline">Add your school&apos;s name and logo</Link> to print them on the exam paper.
            </p>
          )}
        </div>

        <div className="mt-4">
          {busy ? (
            <Button fullWidth variant="outline" onClick={stop}>
              <span className="flex items-center justify-center gap-1.5">
                <Square className="h-3.5 w-3.5" /> Stop writing
              </span>
            </Button>
          ) : (
            <Button fullWidth type="submit">
              <span className="flex items-center justify-center gap-1.5">
                <PenLine className="h-3.5 w-3.5" /> Write {label.toLowerCase()}
              </span>
            </Button>
          )}
        </div>
      </form>

      <section className="min-w-0 rounded-xl bg-sky-soft p-3 print:rounded-none print:bg-transparent print:p-0">
        {error && (
          <p role="alert" className="mb-3 rounded-xl bg-white px-3.5 py-2.5 text-[13px] font-medium text-error print:hidden">
            {error}
          </p>
        )}

        {busy && kind === 'note' && (
          <p className="mb-3 rounded-xl bg-white px-3.5 py-2.5 text-[13px] text-text-secondary print:hidden">
            A full lesson note can take 10 minutes or more on a school laptop. You can read it as it is written.
          </p>
        )}

        {content && !busy && (
          <div className="z-20 mb-4 lg:sticky lg:top-3 rounded-xl bg-white p-1.5 shadow-card print:hidden">
            <div className="flex flex-wrap items-center gap-1">
              <Tool icon={editing ? Check : Pencil} label={editing ? 'Done editing' : 'Edit'} onClick={() => setEditing((v) => !v)} />
              <Tool
                icon={Save}
                label={dirty ? 'Save changes' : 'Save'}
                onClick={() => action(async () => {
                  // Keep the corrections in My Documents; with nothing to correct, choose a folder.
                  await save(content, docId, checkedAt, original)
                  return dirty ? 'Saved.' : saveAs(title, [wordFile, pdfFile])
                })}
              />
              <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
              <Tool icon={FileDown} label="Word" onClick={() => action(() => saveAs(title, [wordFile]))} />
              <Tool icon={FileText} label="PDF" onClick={() => action(() => saveAs(title, [pdfFile]))} />
              <Tool
                icon={Printer}
                label="Print"
                onClick={() => {
                  setEditing(false)
                  setTimeout(() => window.print(), 100)
                }}
              />
              <div className="ml-auto">
                {checkedAt ? (
                  <span className="flex h-7 items-center gap-1.5 rounded-md bg-[#E8F3EC] px-2.5 text-xs font-medium text-success">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Checked
                  </span>
                ) : (
                  <button type="button" onClick={markChecked} className="flex h-7 items-center gap-1.5 rounded-md bg-primary px-2.5 text-xs font-medium text-white transition-colors hover:bg-primary-dark">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Mark as checked
                  </button>
                )}
              </div>
            </div>
            <p className={`px-2 pb-1 pt-1.5 text-xs ${checkedAt ? 'text-text-secondary' : 'font-medium text-warning'}`}>
              {checkedAt
                ? `Checked by you on ${new Date(checkedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.`
                : `Not checked yet. Click any line to correct it${paper ? ', and check every answer' : ''}.`}
              {review.count > 0 && ` ${review.count} ${review.count === 1 ? 'line' : 'lines'} corrected.`}
              {message && <span role="status" className="font-normal text-text-muted"> {message}</span>}
            </p>
          </div>
        )}
        {busy && (
          <p role="status" className="z-20 mb-4 print:hidden lg:sticky lg:top-3 flex items-center gap-2.5 rounded-xl bg-white px-3.5 py-2.5 text-[13px] font-medium text-text-primary shadow-card">
            <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
            {content ? 'Writing your draft...' : 'Getting ready. The first words can take a minute or two.'}
          </p>
        )}

        {content ? (
          <div className="mx-auto min-h-[70vh] max-w-[720px] rounded-md bg-white px-5 py-7 shadow-sheet sm:px-11 sm:py-9 print:min-h-0 print:max-w-none print:p-0 print:shadow-none">
            {editing ? (
              <textarea
                aria-label="Document text"
                className="h-[65vh] w-full resize-y text-[13.5px] leading-relaxed outline-none"
                value={content}
                onChange={(e) => {
                  setContent(e.target.value)
                  setCheckedAt('')
                  setDirty(true)
                }}
              />
            ) : (
              <DocumentPreview head={head} content={content} onCorrect={busy ? undefined : correct} changed={review.changed} />
            )}
          </div>
        ) : (
          !busy && (
            <div className="grid min-h-[calc(100dvh-56px)] place-items-center px-4 py-10 print:hidden">
              <div className="max-w-md text-center">
                <MiniPaper kind={kind} className="mx-auto h-44 w-32 -rotate-3" />
                <h2 className="mt-7 text-base font-semibold text-text-primary">{look.empty}</h2>
                <p className="mt-1 text-[13px] text-text-secondary">Add a topic on the left, or start with one of these.</p>
                <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                  {examples.map((example) => (
                    <button
                      key={example.topic}
                      type="button"
                      onClick={() => {
                        setTopic(example.topic)
                        setSubject(example.subject)
                        setClassLevel(example.classLevel)
                      }}
                      className="h-8 rounded-lg bg-white px-3 text-xs font-medium text-text-primary shadow-card transition-colors hover:text-primary"
                    >
                      {example.topic}, {example.classLevel}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )
        )}
        {content && !busy && (
          <p className="mt-3 text-center text-xs text-text-secondary print:hidden">AI can make mistakes. Read it through before using it in class.</p>
        )}
      </section>
    </div>
  )
}
