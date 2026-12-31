import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Eye, EyeOff, WifiOff, X } from 'lucide-react'
import { useSettingsStore } from '../../stores/useSettingsStore'
import useTTSStore from '../../stores/useTTSStore'
import Button from '../shared/Button'

interface SettingsModalProps {
  isOpen: boolean
  onClose: () => void
}

const speeds = [
  { value: '-15%', label: 'Slow' },
  { value: '-5%', label: 'Normal' },
  { value: '+5%', label: 'Fast' },
]

const field =
  'min-h-[34px] w-full rounded-lg border border-border bg-white px-2.5 text-[13px] text-text-primary outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20'

export default function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const { claudeApiKey, setClaudeApiKey } = useSettingsStore()
  const { rate, setRate } = useTTSStore()
  const dialog = useRef<HTMLDialogElement>(null)

  const [apiKey, setApiKey] = useState(claudeApiKey)
  const [showKey, setShowKey] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isOpen) return
    dialog.current?.showModal()
    setError('')
  }, [isOpen])

  // The saved key loads after the app starts.
  useEffect(() => setApiKey(claudeApiKey), [claudeApiKey, isOpen])

  if (!isOpen) return null

  const save = async () => {
    try {
      if (apiKey !== claudeApiKey) await setClaudeApiKey(apiKey)
      onClose()
    } catch (e) {
      setError(`Could not save: ${e}`)
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="settings-title"
      onClose={onClose}
      className="w-[calc(100%-2rem)] max-w-sm rounded-xl bg-white p-5 text-text-primary shadow-sheet backdrop:bg-primary-dark/60"
    >
      <div className="flex items-center justify-between">
        <h2 id="settings-title" className="text-base font-semibold">Settings</h2>
        <button type="button" onClick={onClose} aria-label="Close settings" className="-mr-2 grid h-9 w-9 place-items-center rounded-lg text-text-secondary hover:bg-bg-app">
          <X className="h-4 w-4" />
        </button>
      </div>

      <fieldset className="mt-3">
        <legend className="mb-1 text-[13px] font-medium">Martha&apos;s reading speed</legend>
        <div className="flex gap-0.5 rounded-lg bg-[#EFF1F5] p-0.5">
          {speeds.map((s) => (
            <label key={s.value} className="flex-1 cursor-pointer">
              <input type="radio" name="speed" className="peer sr-only" checked={rate === s.value} onChange={() => setRate(s.value)} />
              <span className="grid h-7 place-items-center rounded-lg text-xs font-medium text-text-secondary transition-colors peer-checked:bg-white peer-checked:text-primary peer-checked:shadow-sm peer-focus-visible:ring-2 peer-focus-visible:ring-primary">
                {s.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <p className="mt-4 flex items-center gap-2.5 rounded-lg bg-sky-soft px-3 py-2.5 text-[13px]">
        <WifiOff className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        {claudeApiKey ? 'An online key is saved, so internet may be used.' : 'SkoolBox is working on this laptop, without internet.'}
      </p>

      <details className="group mt-2">
        <summary className="flex min-h-[36px] cursor-pointer list-none items-center gap-1.5 text-[13px] font-medium text-text-secondary">
          Advanced <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <label className="block pt-1 text-[13px] font-medium">
          Claude API key (optional)
          <span className="relative mt-1.5 block">
            <input type={showKey ? 'text' : 'password'} className={`${field} pr-12 font-normal`} value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
            <button type="button" onClick={() => setShowKey(!showKey)} aria-label={showKey ? 'Hide key' : 'Show key'} className="absolute right-0 top-0 grid h-[34px] w-10 place-items-center text-text-muted">
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </span>
          <span className="mt-1 block text-xs font-normal text-text-muted">For developers. SkoolBox does not need this.</span>
        </label>
      </details>

      {error && <p role="alert" className="mt-4 text-sm font-medium text-error">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={save}>Save settings</Button>
      </div>
    </dialog>
  )
}
