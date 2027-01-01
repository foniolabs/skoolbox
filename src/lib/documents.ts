/** The teacher's documents. In the desktop app they live in SQLite; the web demo keeps them in the browser. */
import { isTauri } from './tauri/commands'

export type DocumentKind = 'note' | 'plan' | 'questions' | 'exam' | 'quiz'

export interface TeacherDocument {
  id: string
  kind: DocumentKind
  title: string
  class_level: string
  subject: string
  topic: string
  content: string
  updated_at: string
  /** The AI's first version, kept beside the teacher's corrections. */
  original_content: string
  /** When the teacher confirmed the current text; empty means not checked. */
  checked_at: string
}

export interface GenerateRequest {
  kind: DocumentKind
  classLevel: string
  subject: string
  topic: string
  minutes: number
  objectives: number
  essays: number
  extra: string
}

export const kindInfo: Record<DocumentKind, { label: string; path: string }> = {
  note: { label: 'Lesson note', path: '/note' },
  plan: { label: 'Lesson plan', path: '/plan' },
  questions: { label: 'Test questions', path: '/questions' },
  exam: { label: 'Exam questions', path: '/exam' },
  quiz: { label: 'Class quiz', path: '/quiz' },
}

const WEB_KEY = 'skoolbox-documents'

function webRead(): TeacherDocument[] {
  try {
    return JSON.parse(localStorage.getItem(WEB_KEY) || '[]')
  } catch {
    return []
  }
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<T>(cmd, args)
}

/** Writes a document, calling `onText` with each new piece. Resolves with the whole text. */
export async function generateDocument(request: GenerateRequest, onText: (piece: string) => void): Promise<string> {
  if (!isTauri) throw 'Writing documents needs the SkoolBox desktop app.'
  const { Channel } = await import('@tauri-apps/api/core')
  const channel = new Channel<string>()
  channel.onmessage = onText
  return call<string>('generate_document', { request, onText: channel })
}

export async function cancelGeneration(): Promise<void> {
  if (isTauri) await call('cancel_generation')
}

export async function listDocuments(): Promise<TeacherDocument[]> {
  if (isTauri) return call('list_documents')
  return webRead().sort((a, b) => b.updated_at.localeCompare(a.updated_at))
}

export async function saveDocument(document: TeacherDocument): Promise<TeacherDocument> {
  if (isTauri) return call('save_document', { document })
  const earlier = webRead().find((d) => d.id === document.id)
  const saved = {
    ...document,
    id: document.id || crypto.randomUUID(),
    updated_at: new Date().toISOString(),
    original_content: earlier?.original_content ?? document.original_content,
  }
  localStorage.setItem(WEB_KEY, JSON.stringify([saved, ...webRead().filter((d) => d.id !== saved.id)]))
  return saved
}

export async function deleteDocument(id: string): Promise<void> {
  if (isTauri) return call('delete_document', { id })
  localStorage.setItem(WEB_KEY, JSON.stringify(webRead().filter((d) => d.id !== id)))
}

export interface SaveFormat {
  extension: 'docx' | 'pdf'
  build: () => Uint8Array | Promise<Uint8Array>
}

/**
 * Opens the Windows "Save As" window so the teacher picks the folder and name.
 * The first format is the one offered. Returns a sentence about what happened.
 */
export async function saveAs(name: string, formats: SaveFormat[]): Promise<string> {
  if (isTauri) {
    const choice = await call<{ name: string; extension: string } | null>('choose_save_path', {
      name,
      extensions: formats.map((f) => f.extension),
    })
    if (!choice) return 'Not saved to a folder.'
    const format = formats.find((f) => f.extension === choice.extension) ?? formats[0]
    await call('write_chosen_file', { bytes: Array.from(await format.build()) })
    return `Saved to ${choice.name}`
  }
  // The web demo can only download.
  const { extension, build } = formats[0]
  const url = URL.createObjectURL(new Blob([(await build()) as BlobPart]))
  const link = document.createElement('a')
  link.href = url
  link.download = `${name.replace(/[\\/:*?"<>|]+/g, ' ')}.${extension}`
  link.click()
  URL.revokeObjectURL(url)
  return 'Downloaded'
}
