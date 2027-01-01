/** The school whose name and logo head every exam paper. */
import { isTauri } from './tauri/commands'

export interface School {
  name: string
  address: string
  contact: string
  motto: string
  /** A picture as a data URL (or a file in the web demo). */
  logo: string
}

export interface SchoolInfo {
  school: School
  can_edit: boolean
  admin_name: string
}

export const noSchool: School = { name: '', address: '', contact: '', motto: '', logo: '' }

/** Everything printed above the first question or objective. */
export interface PaperHead {
  school: School
  /** Exam papers carry the full letterhead; everything else just names the school. */
  letterhead: boolean
  title: string
  /** Label and value pairs, e.g. Subject and Basic Science. */
  facts: [string, string][]
  /** A line for the pupil's name and the date. */
  pupilLine: boolean
  /** Printed until the teacher has checked the paper. */
  note: string
}

// The web demo shows a real school so visitors can see a finished letterhead.
let demo: School = {
  name: 'Firm Foundation and Dominion Academy',
  address: 'No. 4 Kim Bot Fwati, Opposite TCNN, Bukuru, Jos South LGA, Plateau State',
  contact: '08036803974, 09032621846',
  motto: 'Building strong foundations for a life of dominion',
  logo: '/demo/firm-foundation-crest.svg',
}

export async function getSchool(userId: string): Promise<SchoolInfo> {
  if (!isTauri) return { school: demo, can_edit: true, admin_name: '' }
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke('get_school', { userId })
}

export async function saveSchool(userId: string, school: School): Promise<void> {
  if (!isTauri) {
    demo = school
    return
  }
  const { invoke } = await import('@tauri-apps/api/core')
  await invoke('save_school', { userId, school })
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject('That picture could not be opened. Try a PNG or JPG.')
    image.src = src
  })
}

function draw(image: HTMLImageElement, max: number, background?: string): HTMLCanvasElement {
  // Some SVG files do not say how big they are.
  const w = image.naturalWidth || max
  const h = image.naturalHeight || max
  const vector = image.src.startsWith('data:image/svg') || image.src.endsWith('.svg')
  const scale = vector ? max / Math.max(w, h) : Math.min(1, max / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * scale))
  canvas.height = Math.max(1, Math.round(h * scale))
  const context = canvas.getContext('2d')!
  if (background) {
    context.fillStyle = background
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** Turns a chosen picture into a small PNG that is stored with the school. */
export async function readLogo(file: File): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject('That picture could not be opened.')
    reader.readAsDataURL(file)
  })
  return draw(await loadImage(url), 480).toDataURL('image/png')
}

export interface LogoFile {
  bytes: Uint8Array
  width: number
  height: number
}

/** The logo as a JPEG on white, the one format Word and PDF files both take as it is. */
export async function logoForExport(src: string): Promise<LogoFile | undefined> {
  if (!src) return undefined
  const canvas = draw(await loadImage(src), 480, '#ffffff')
  const data = atob(canvas.toDataURL('image/jpeg', 0.92).split(',')[1])
  return { bytes: Uint8Array.from(data, (c) => c.charCodeAt(0)), width: canvas.width, height: canvas.height }
}
