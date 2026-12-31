import { useEffect, useState } from 'react'
import { Search, Trash2 } from 'lucide-react'
import { Link } from '../lib/router'
import { deleteDocument, kindInfo, listDocuments, type DocumentKind, type TeacherDocument } from '../lib/documents'
import { parseBlocks } from '../lib/docMarkdown'
import MiniPaper from '../components/documents/MiniPaper'
import { useConfirm } from '../components/shared/useConfirm'

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<TeacherDocument[] | null>(null)
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<'all' | DocumentKind>('all')
  const [error, setError] = useState('')
  const confirm = useConfirm()

  useEffect(() => {
    listDocuments()
      .then(setDocuments)
      .catch((e) => {
        setError(String(e))
        setDocuments([])
      })
  }, [])

  const remove = async (doc: TeacherDocument) => {
    const yes = await confirm({
      title: 'Delete document?',
      message: `"${doc.title}" will be deleted for good.`,
      confirmLabel: 'Delete',
      tone: 'danger',
    })
    if (!yes) return
    try {
      await deleteDocument(doc.id)
      setDocuments((all) => (all ?? []).filter((d) => d.id !== doc.id))
    } catch (e) {
      setError(String(e))
    }
  }

  const needle = search.trim().toLowerCase()
  const shown = (documents ?? []).filter(
    (d) => (kind === 'all' || d.kind === kind) && `${d.title} ${d.subject} ${d.class_level}`.toLowerCase().includes(needle),
  )

  return (
    <div className="min-h-[calc(100dvh-1.5rem)] rounded-xl bg-white p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-lg font-semibold text-text-primary">My documents</h1>
        <label className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" aria-hidden="true" />
          <input
            aria-label="Search documents"
            className="h-8 w-full rounded-lg border border-border bg-white pl-9 pr-3 text-[13px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            placeholder="Topic, subject or class"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>

      <div role="group" aria-label="Show" className="mt-4 flex flex-wrap gap-1">
        {(['all', ...Object.keys(kindInfo)] as ('all' | DocumentKind)[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors ${
              kind === k ? 'bg-accent-light text-primary' : 'text-text-secondary hover:bg-bg-app hover:text-text-primary'
            }`}
          >
            {k === 'all' ? 'All' : kindInfo[k].label}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="mt-4 text-sm font-medium text-error">{error}</p>}
      {documents && shown.length === 0 && (
        <div className="py-20 text-center">
          <MiniPaper kind={kind === 'all' ? 'note' : kind} className="mx-auto h-44 w-32 -rotate-3" />
          <p className="mt-6 text-sm font-semibold text-text-primary">{documents.length === 0 ? 'Nothing here yet' : 'No document matches'}</p>
          <p className="mt-1 text-[13px] text-text-secondary">
            {documents.length === 0 ? 'Write a lesson note and it will be saved here.' : 'Try another word, or choose All.'}
          </p>
        </div>
      )}

      <ul className="mt-4 grid gap-x-3 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((doc) => (
          <li key={doc.id} className="group relative">
            <Link to={`${kindInfo[doc.kind].path}?id=${doc.id}`} className="block rounded-xl">
              <div aria-hidden="true" className="h-[150px] overflow-hidden rounded-lg bg-sky-soft px-6 pt-5">
                <div className="h-[200px] rounded-t-md bg-white p-4 text-text-primary shadow-sheet transition-transform duration-300 ease-out group-hover:-translate-y-2 motion-reduce:transition-none">
                  <p className="truncate text-[11px] font-semibold tracking-[-0.02em]">{doc.topic || doc.title}</p>
                  <div className="mt-1.5 space-y-0.5 text-[8px] leading-[1.45] text-text-secondary">
                    {parseBlocks(doc.content.slice(0, 900)).slice(0, 14).map((b) => (
                      <p key={b.line} className={b.type === 'heading' ? 'pt-1 font-bold text-text-primary' : 'line-clamp-2'}>
                        {b.marker ? `${b.marker} ` : ''}
                        {b.runs.map((r) => r.text).join('')}
                      </p>
                    ))}
                  </div>
                </div>
              </div>
              <div className="pr-9 pt-2">
                <p className="truncate text-[13px] font-medium text-text-primary">{doc.title}</p>
                <p className="truncate text-xs text-text-muted">
                  {doc.subject}, {doc.class_level}, {new Date(doc.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                </p>
                <p className={`mt-0.5 text-xs font-medium ${doc.checked_at ? 'text-success' : 'text-warning'}`}>{doc.checked_at ? 'Checked' : 'Not checked'}</p>
              </div>
            </Link>
            <button
              type="button"
              aria-label={`Delete ${doc.title}`}
              onClick={() => remove(doc)}
              className="absolute bottom-3 right-0 flex h-9 w-9 items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-red-50 hover:text-error"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
