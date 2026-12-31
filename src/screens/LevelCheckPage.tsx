import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, ChevronLeft, Gauge, Printer, RotateCcw, X } from 'lucide-react'
import {
  deleteLevelCheck, getAllStudents, getLevelChecks, saveLevelCheck,
  type LevelCheck, type Student,
} from '../lib/tauri/commands'
import {
  LEVEL_NAMES, STEPS, SUBJECT_LABELS, TARGET_LEVEL, checkState, levelsByPupil, scoreStep, summariseProgress,
  type Level, type LevelSubject, type PupilLevels, type StepId, type StepResult,
} from '../lib/levels/scoring'
import { ITEMS, ITEM_SET_IDS, type ItemSetId } from '../lib/levels/items'
import Button from '../components/shared/Button'
import CustomDropdown from '../components/shared/CustomDropdown'

const PRIMARY_CLASSES = ['Pry 1', 'Pry 2', 'Pry 3', 'Pry 4', 'Pry 5', 'Pry 6']
const ALL = 'all'
const classOptions = [
  { label: 'All primary classes', value: ALL },
  ...PRIMARY_CLASSES.map((c) => ({ label: c, value: c })),
]
const SUBJECTS: LevelSubject[] = ['reading', 'numeracy']

interface Session {
  student: Student
  subject: LevelSubject
  itemSet: ItemSetId
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })

/** Two or more equal choices, shown side by side. */
function Choice<T extends string>({
  label, options, value, onChange,
}: {
  label: string
  options: { label: string; value: T }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-border bg-white p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`min-h-[40px] rounded-md px-4 text-sm font-semibold transition-colors ${
            value === option.value ? 'bg-primary text-white' : 'text-text-secondary hover:bg-bg-secondary'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

// ── Running one check ─────────────────────────────────

function Task({ step, itemSet, onDone }: { step: StepId; itemSet: ItemSetId; onDone: (r: StepResult) => void }) {
  const { title, ask, rule } = STEPS[step]
  const items = ITEMS[itemSet][step]
  const passage = step === 'paragraph' || step === 'story'
  const [marks, setMarks] = useState<(boolean | null)[]>(() => items.map(() => null))
  const complete = marks.every((m) => m !== null)

  const mark = (index: number, right: boolean) => {
    if (passage) return onDone(scoreStep(step, [right]))
    setMarks((prev) => prev.map((m, i) => (i === index ? right : m)))
  }

  const markButton = (index: number, right: boolean, text?: string) => {
    const chosen = marks[index] === right
    const colour = right ? 'border-primary text-primary' : 'border-error text-error'
    const filled = right ? 'border-primary bg-primary text-white' : 'border-error bg-error text-white'
    const Icon = right ? Check : X
    return (
      <button
        type="button"
        onClick={() => mark(index, right)}
        aria-pressed={passage ? undefined : chosen}
        aria-label={text ?? `${items[index]}: ${right ? 'correct' : 'not correct'}`}
        className={`flex min-h-[48px] min-w-[48px] items-center justify-center gap-2 rounded-lg border-2 px-4 font-semibold ${
          chosen ? filled : colour
        }`}
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
        {text}
      </button>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-[20px] bg-white p-6 shadow-card">
        <p className="text-sm font-semibold text-text-secondary">{title} · Say to the child: “{ask}”</p>
        {passage ? (
          <p className="mx-auto mt-6 max-w-3xl text-3xl leading-relaxed text-text-primary">{items[0]}</p>
        ) : (
          <ul className="mt-6 flex flex-wrap justify-center gap-6">
            {items.map((item, i) => (
              <li key={item} className="flex min-w-[120px] flex-col items-center gap-4">
                <span className="text-5xl font-semibold text-text-primary">{item}</span>
                <span className="flex gap-2">
                  {markButton(i, true)}
                  {markButton(i, false)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col items-start justify-between gap-3 md:flex-row md:items-center">
        <p className="text-sm text-text-secondary">{rule}</p>
        {passage ? (
          <span className="flex gap-3">
            {markButton(0, true, 'Passed')}
            {markButton(0, false, 'Not yet')}
          </span>
        ) : (
          <Button disabled={!complete} onClick={() => onDone(scoreStep(step, marks as boolean[]))}>
            Continue
          </Button>
        )}
      </div>
    </div>
  )
}

function CheckRunner({ session, onClose }: { session: Session; onClose: () => void }) {
  const { student, subject, itemSet } = session
  const [results, setResults] = useState<StepResult[]>([])
  const [saved, setSaved] = useState<LevelCheck | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const state = checkState(subject, results)

  const save = async () => {
    if (state.level === undefined) return
    setSaving(true)
    setError('')
    try {
      setSaved(await saveLevelCheck({
        studentId: student.id,
        subject,
        level: state.level,
        itemSet,
        responses: JSON.stringify(results),
      }))
    } catch (err) {
      setError(`Could not save the result. ${String(err)}`)
    } finally {
      setSaving(false)
    }
  }

  const discard = async () => {
    if (saved) {
      try {
        await deleteLevelCheck(saved.id)
      } catch (err) {
        setError(`Could not remove the result. ${String(err)}`)
        return
      }
    }
    onClose()
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-text-primary">
          {student.full_name} · {SUBJECT_LABELS[subject]}
        </h2>
        {!saved && (
          <span className="flex gap-2">
            {results.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setResults(results.slice(0, -1))}>
                <RotateCcw className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
                Redo last task
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onClose}>Cancel check</Button>
          </span>
        )}
      </div>

      {state.step ? (
        <Task key={state.step} step={state.step} itemSet={itemSet} onDone={(r) => setResults([...results, r])} />
      ) : (
        <div className="rounded-[20px] bg-white p-8 text-center shadow-card">
          <p className="text-sm font-semibold text-text-secondary">{saved ? 'Saved level' : 'Level'}</p>
          <p className="mt-2 text-4xl font-bold text-primary">{LEVEL_NAMES[subject][state.level]}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {saved ? (
              <>
                <Button onClick={onClose}>Next pupil</Button>
                <Button variant="ghost" onClick={discard}>Delete this result</Button>
              </>
            ) : (
              <Button disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save result'}</Button>
            )}
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm font-medium text-error">{error}</p>}
    </div>
  )
}

// ── Pupil list ────────────────────────────────────────

function PupilList({
  students, subject, pupils, onStart,
}: {
  students: Student[]
  subject: LevelSubject
  pupils: Map<string, PupilLevels<LevelCheck>>
  onStart: (student: Student) => void
}) {
  return (
    <ul className="divide-y divide-border rounded-[20px] bg-white shadow-card">
      {students.map((student) => {
        const record = pupils.get(student.id)
        return (
          <li key={student.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-text-primary">{student.full_name}</p>
              <p className="text-sm text-text-secondary">
                {student.class_level}
                {record
                  ? ` · ${LEVEL_NAMES[subject][record.latest.level as Level]} on ${formatDate(record.latest.checked_at)}`
                  : ' · Not checked yet'}
              </p>
            </div>
            <Button size="sm" variant={record ? 'outline' : 'primary'} onClick={() => onStart(student)}>
              {record ? 'Check again' : 'Start check'}
            </Button>
          </li>
        )
      })}
    </ul>
  )
}

// ── Groups ────────────────────────────────────────────

function Groups({
  students, subject, pupils, classLabel,
}: {
  students: Student[]
  subject: LevelSubject
  pupils: Map<string, PupilLevels<LevelCheck>>
  classLabel: string
}) {
  const checked = students.flatMap((student) => {
    const record = pupils.get(student.id)
    return record ? [{ student, record }] : []
  })
  const unchecked = students.filter((s) => !pupils.has(s.id))
  const progress = summariseProgress(checked.map((c) => c.record))
  const target = LEVEL_NAMES[subject][TARGET_LEVEL]

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-text-secondary">
          {SUBJECT_LABELS[subject]} · {classLabel} · {checked.length} of {students.length} pupils checked ·{' '}
          {formatDate(new Date().toISOString())}
        </p>
        <span className="print:hidden">
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
            Print groups
          </Button>
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5 print:grid-cols-2">
        {LEVEL_NAMES[subject].map((name, level) => {
          const group = checked.filter((c) => c.record.latest.level === level)
          return (
            <section key={name} className="break-inside-avoid rounded-[20px] bg-white p-4 shadow-card">
              <h2 className="font-bold text-text-primary">
                {name} <span className="font-medium text-text-secondary">({group.length})</span>
              </h2>
              {group.length === 0 ? (
                <p className="mt-2 text-sm text-text-muted">No pupils</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {group.map(({ student, record }) => (
                    <li key={student.id} className="text-sm text-text-primary">
                      {student.full_name}
                      <span className="text-text-secondary"> · {student.class_level}</span>
                      {record.latest.level > record.first.level && (
                        <span className="block text-xs font-semibold text-primary">
                          Up from {LEVEL_NAMES[subject][record.first.level as Level]}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )
        })}
      </div>

      {unchecked.length > 0 && (
        <p className="text-sm text-text-secondary">
          <span className="font-semibold text-text-primary">Not checked yet:</span>{' '}
          {unchecked.map((s) => s.full_name).join(', ')}
        </p>
      )}

      <section className="break-inside-avoid rounded-[20px] bg-white p-5 shadow-card">
        <h2 className="font-bold text-text-primary">Progress since first check</h2>
        {progress.rechecked === 0 ? (
          <p className="mt-2 text-sm text-text-secondary">This appears once pupils have been checked a second time.</p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm text-text-primary">
            <li>Pupils checked at least twice: {progress.rechecked}</li>
            <li>
              At {target} level or higher: {progress.atTargetFirst} at first check, {progress.atTargetLatest} at latest
            </li>
            <li>
              Moved up: {progress.movedUp} · Moved down: {progress.movedDown}
            </li>
          </ul>
        )}
      </section>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────

export default function LevelCheckPage() {
  const [students, setStudents] = useState<Student[]>([])
  const [checks, setChecks] = useState<LevelCheck[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [view, setView] = useState<'check' | 'groups'>('check')
  const [subject, setSubject] = useState<LevelSubject>('reading')
  const [classLevel, setClassLevel] = useState(ALL)
  const [session, setSession] = useState<Session | null>(null)

  const load = useCallback(async () => {
    try {
      const [allStudents, allChecks] = await Promise.all([getAllStudents(), getLevelChecks()])
      setStudents(allStudents)
      setChecks(allChecks)
      setError('')
    } catch (err) {
      setError(`Could not load pupils. ${String(err)}`)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const shown = useMemo(
    () =>
      students.filter(
        (s) =>
          s.status !== 'suspended' &&
          PRIMARY_CLASSES.includes(s.class_level) &&
          (classLevel === ALL || s.class_level === classLevel),
      ),
    [students, classLevel],
  )
  const pupils = useMemo(() => levelsByPupil(checks, subject), [checks, subject])

  const start = (student: Student) => {
    // Alternate the item sets so a re-check shows something new.
    const taken = pupils.get(student.id)?.checks ?? 0
    setSession({ student, subject, itemSet: ITEM_SET_IDS[taken % ITEM_SET_IDS.length] })
  }

  const finish = () => {
    setSession(null)
    load()
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        {session ? (
          <button
            type="button"
            onClick={finish}
            aria-label="Back to pupils"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-text-primary hover:bg-bg-secondary"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        ) : (
          <Gauge className="h-7 w-7 text-primary" aria-hidden="true" />
        )}
        <h1 className="text-2xl font-bold text-text-primary">Level Check</h1>
      </div>

      {session ? (
        <CheckRunner session={session} onClose={finish} />
      ) : (
        <>
          <p className="max-w-2xl text-sm text-text-secondary print:hidden">
            Sit with one child at a time and find what they can read and calculate. SkoolBox then groups pupils by
            level, whatever their class.
          </p>
          <div className="flex flex-wrap items-center gap-3 print:hidden">
            <Choice
              label="View"
              value={view}
              onChange={setView}
              options={[{ label: 'Check pupils', value: 'check' }, { label: 'Groups', value: 'groups' }]}
            />
            <Choice
              label="Subject"
              value={subject}
              onChange={setSubject}
              options={SUBJECTS.map((s) => ({ label: SUBJECT_LABELS[s], value: s }))}
            />
            <CustomDropdown options={classOptions} value={classLevel} onChange={setClassLevel} className="w-56" />
          </div>

          {error && <p role="alert" className="text-sm font-medium text-error">{error}</p>}

          {loading ? (
            <p className="text-sm text-text-secondary">Loading pupils…</p>
          ) : shown.length === 0 ? (
            <p className="rounded-[20px] bg-white p-6 text-sm text-text-secondary shadow-card">
              No primary pupils here yet. Add them under Enroll Students.
            </p>
          ) : view === 'check' ? (
            <PupilList students={shown} subject={subject} pupils={pupils} onStart={start} />
          ) : (
            <Groups
              students={shown}
              subject={subject}
              pupils={pupils}
              classLabel={classOptions.find((o) => o.value === classLevel)?.label ?? classLevel}
            />
          )}
        </>
      )}
    </div>
  )
}
