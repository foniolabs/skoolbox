import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { Link, useNavigate } from '../lib/router'
import { useAuthStore } from '../stores/useAuthStore'
import { kindInfo, listDocuments, type DocumentKind, type TeacherDocument } from '../lib/documents'
import { kindLook } from '../components/documents/kindLook'
import MiniPaper from '../components/documents/MiniPaper'
import Button from '../components/shared/Button'
import board from '../assets/board.webp'
import teacher from '../assets/auth-teacher.webp'

// Two coloured cards among two white ones: lively, but still calm.
const cardColour: Partial<Record<DocumentKind, string>> = { note: 'bg-[#B9D4F4]', questions: 'bg-[#F9C75F]' }

const kinds = Object.keys(kindInfo) as DocumentKind[]

function greeting() {
  const hour = new Date().getHours()
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
}

function Row({ doc }: { doc: TeacherDocument }) {
  const look = kindLook[doc.kind]
  return (
    <Link to={`${kindInfo[doc.kind].path}?id=${doc.id}`} className="flex min-h-[50px] items-center gap-3 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-bg-app">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent-light text-primary">
        <look.icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-text-primary">{doc.topic || doc.title}</span>
        <span className="block truncate text-xs text-text-muted">
          {kindInfo[doc.kind].label}, {doc.subject}, {doc.class_level}
        </span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
    </Link>
  )
}

export default function HomePage() {
  const navigate = useNavigate()
  const name = useAuthStore((s) => s.user?.full_name)
  const [documents, setDocuments] = useState<TeacherDocument[]>([])
  const [error, setError] = useState('')
  const [kind, setKind] = useState<DocumentKind>('note')
  const [topic, setTopic] = useState('')

  useEffect(() => {
    listDocuments()
      .then(setDocuments)
      .catch((e) => setError(`Could not open your documents: ${e}`))
  }, [])

  const start = (e: FormEvent) => {
    e.preventDefault()
    navigate(`${kindInfo[kind].path}?topic=${encodeURIComponent(topic.trim())}`)
  }

  const unchecked = documents.filter((d) => !d.checked_at)

  return (
    <div className="space-y-3">
      <section className="relative overflow-hidden rounded-xl bg-primary-dark bg-cover bg-center text-white" style={{ backgroundImage: `url(${board.src})` }}>
        <img src={teacher.src} alt="" className="absolute inset-y-0 right-0 hidden h-full w-[34%] object-cover object-[50%_28%] xl:block" />
        <div className="relative p-5 sm:p-7 xl:w-[66%]">
          <p className="text-sm text-sky">
            {greeting()}
            {name ? `, ${name}` : ''}
          </p>
          <h1 className="mt-1 text-xl font-semibold leading-tight sm:text-[1.7rem]">What are you teaching next?</h1>

          <form onSubmit={start} className="mt-5 max-w-[540px] rounded-xl bg-white p-2 text-text-primary">
            <div className="flex flex-wrap gap-2">
              <input
                aria-label="Topic"
                required
                maxLength={150}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Topic, like the water cycle"
                className="h-9 min-w-0 flex-1 basis-44 rounded-lg px-2.5 text-sm outline-none placeholder:text-text-muted focus-visible:ring-2 focus-visible:ring-primary/30"
              />
              <Button type="submit" size="lg" className="self-center">
                <span className="flex items-center gap-1.5">
                  Start <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </Button>
            </div>
            <div role="radiogroup" aria-label="What to write" className="mt-2 flex flex-wrap gap-1 border-t border-border pt-2">
              {kinds.map((k) => (
                <label key={k} className="cursor-pointer">
                  <input type="radio" name="kind" className="peer sr-only" checked={kind === k} onChange={() => setKind(k)} />
                  <span className="flex h-7 items-center rounded-md px-2.5 text-xs font-medium text-text-secondary transition-colors hover:bg-bg-app peer-checked:bg-accent-light peer-checked:text-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary">
                    {kindInfo[k].label}
                  </span>
                </label>
              ))}
            </div>
          </form>
        </div>
      </section>

      <section aria-label="Start a document" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {kinds.map((k) => {
          const look = kindLook[k]
          return (
            <Link key={k} to={kindInfo[k].path} className={`group relative h-[156px] overflow-hidden rounded-xl p-4 shadow-card ${cardColour[k] ?? 'bg-white'}`}>
              <h2 className="text-sm font-semibold text-text-primary">{kindInfo[k].label}</h2>
              <p className={`mt-0.5 max-w-[13rem] text-xs leading-normal ${cardColour[k] ? 'text-text-primary' : 'text-text-secondary'}`}>{look.about}</p>
              <MiniPaper
                kind={k}
                className="absolute -bottom-28 right-5 h-44 w-32 rotate-6 border border-border transition-transform duration-300 ease-out group-hover:-translate-y-4 group-hover:rotate-2 motion-reduce:transition-none"
              />
            </Link>
          )
        })}
      </section>

      {error && <p role="alert" className="rounded-xl bg-white px-4 py-3 text-sm font-medium text-error">{error}</p>}

      <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        <section className="min-w-0 rounded-xl bg-white p-3 shadow-card">
          <div className="flex items-center justify-between px-2.5 pb-1">
            <h2 className="text-sm font-semibold text-text-primary">Recent documents</h2>
            {documents.length > 0 && (
              <Link to="/documents" className="flex min-h-[36px] items-center text-xs font-medium text-primary hover:underline">
                See all
              </Link>
            )}
          </div>
          {documents.length === 0 ? (
            <p className="px-2.5 py-6 text-sm text-text-secondary">Everything you write is saved on this laptop and shows up here.</p>
          ) : (
            documents.slice(0, 5).map((doc) => <Row key={doc.id} doc={doc} />)
          )}
        </section>

        <section className="flex flex-col rounded-xl bg-white p-5 shadow-card">
          {unchecked.length > 0 ? (
            <>
              <p className="text-3xl font-semibold tracking-[-0.04em] text-text-primary">{unchecked.length}</p>
              <h2 className="mt-1 text-sm font-semibold text-text-primary">{unchecked.length === 1 ? 'document' : 'documents'} waiting for you to check</h2>
              <p className="mt-1 text-[13px] text-text-secondary">Read each one, correct what is wrong and mark it as checked before class.</p>
              <div className="mt-auto pt-4">
                <Button onClick={() => navigate(`${kindInfo[unchecked[0].kind].path}?id=${unchecked[0].id}`)}>Check the latest one</Button>
              </div>
            </>
          ) : (
            <>
              <CheckCircle2 className="h-7 w-7 text-success" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-semibold text-text-primary">Nothing waiting to be checked</h2>
              <p className="mt-1 text-[13px] text-text-secondary">New drafts wait here until you have read them and corrected any mistakes.</p>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
