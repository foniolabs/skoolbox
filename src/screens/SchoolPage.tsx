import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ImagePlus, Lock } from 'lucide-react'
import { useAuthStore } from '../stores/useAuthStore'
import { useSchoolStore } from '../stores/useSchoolStore'
import { readLogo, type School } from '../lib/school'
import DocumentPreview from '../components/documents/DocumentPreview'
import Button from '../components/shared/Button'

const field =
  'mt-1 min-h-[34px] w-full rounded-lg border border-border bg-white px-2.5 text-[13px] font-normal text-text-primary placeholder:text-text-muted/80 outline-none transition-colors hover:border-[#B9C5D8] focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:bg-bg-app disabled:text-text-secondary'

const fields: { key: Exclude<keyof School, 'logo'>; label: string; example: string; max: number }[] = [
  { key: 'name', label: 'School name', example: 'Your school\'s full name', max: 100 },
  { key: 'address', label: 'Address (optional)', example: 'Street, town, state', max: 160 },
  { key: 'contact', label: 'Phone or email (optional)', example: '0803 000 0000', max: 100 },
  { key: 'motto', label: 'Motto (optional)', example: 'Knowledge and character', max: 120 },
]

const sample = `## Section A
1. Which of these words is a noun?
A. run
B. market
C. quickly
D. sing

2. Pick the verb: "The farmer planted yams."
A. farmer
B. the
C. planted
D. yams`

export default function SchoolPage() {
  const userId = useAuthStore((s) => s.user?.id)
  const { school, canEdit, adminName, loaded, save } = useSchoolStore()
  const [draft, setDraft] = useState(school)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const picker = useRef<HTMLInputElement>(null)

  useEffect(() => setDraft(school), [school])

  const change = (part: Partial<School>) => {
    setDraft((now) => ({ ...now, ...part }))
    setMessage('')
    setError('')
  }

  const choose = async (file?: File) => {
    if (!file) return
    try {
      change({ logo: await readLogo(file) })
    } catch (e) {
      setError(String(e))
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    try {
      await save(userId ?? '', draft)
      setMessage('Saved. It now prints at the top of every exam paper.')
    } catch (err) {
      setError(String(err))
    }
  }

  const locked = loaded && !canEdit

  return (
    <div className="grid gap-3 lg:grid-cols-[310px_minmax(0,1fr)]">
      <form onSubmit={submit} className="self-start rounded-xl bg-white p-4 shadow-card">
        <h1 className="text-base font-semibold leading-tight">School setup</h1>
        <p className="mt-1 text-xs leading-normal text-text-secondary">Fill this in once. It prints at the top of every exam paper made on this computer.</p>

        {locked && (
          <p className="mt-4 flex gap-2.5 rounded-lg bg-sky-soft px-3 py-2.5 text-[13px]">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            Only {adminName || 'the first account on this computer'} can change these details.
          </p>
        )}

        <fieldset disabled={!canEdit} className="mt-4 space-y-3">
          <div>
            <p className="text-[13px] font-medium">School logo</p>
            <div className="mt-1 flex items-center gap-3">
              <div className="grid h-16 w-16 shrink-0 place-items-center rounded-lg border border-border bg-bg-app p-1.5">
                {draft.logo ? <img src={draft.logo} alt="School logo" className="max-h-full max-w-full object-contain" /> : <ImagePlus className="h-6 w-6 text-text-muted" aria-hidden="true" />}
              </div>
              {canEdit && (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => picker.current?.click()}>
                    {draft.logo ? 'Change logo' : 'Choose logo'}
                  </Button>
                  {draft.logo && (
                    <Button type="button" size="sm" variant="ghost" onClick={() => change({ logo: '' })}>
                      Remove
                    </Button>
                  )}
                  <p className="w-full text-xs text-text-muted">PNG, JPG or SVG</p>
                </div>
              )}
              <input
                ref={picker}
                type="file"
                aria-label="School logo file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  void choose(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </div>
          </div>

          {fields.map(({ key, label, example, max }) => (
            <label key={key} className="block text-[13px] font-medium">
              {label}
              <input className={field} required={key === 'name'} maxLength={max} value={draft[key]} placeholder={example} onChange={(e) => change({ [key]: e.target.value })} />
            </label>
          ))}
        </fieldset>

        {error && <p role="alert" className="mt-3 text-[13px] font-medium text-error">{error}</p>}
        {message && <p role="status" className="mt-3 text-[13px] font-medium text-success">{message}</p>}
        {canEdit && (
          <div className="mt-4">
            <Button type="submit" fullWidth>Save school details</Button>
          </div>
        )}
      </form>

      <section aria-label="Example paper" className="min-w-0 rounded-xl bg-sky-soft p-3">
        <p className="mb-2 px-1 text-xs font-medium text-text-secondary">How an exam paper will look</p>
        <div className="mx-auto max-w-[720px] rounded-md bg-white px-5 py-7 shadow-sheet sm:px-11 sm:py-9">
          <DocumentPreview
            head={{
              school: { ...draft, name: draft.name.trim() || 'Your school name' },
              letterhead: true,
              title: 'First term examination',
              facts: [['Subject', 'English Studies'], ['Class', 'Pry 6']],
              pupilLine: true,
              note: '',
            }}
            content={sample}
          />
        </div>
      </section>
    </div>
  )
}
