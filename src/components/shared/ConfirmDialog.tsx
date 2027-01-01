'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, HelpCircle } from 'lucide-react'
import { ConfirmContext, type ConfirmFn, type ConfirmOptions } from './useConfirm'

interface Pending {
  options: ConfirmOptions
  resolve: (value: boolean) => void
}

/** Replaces the browser's confirm() popup, which says "tauri.localhost says" in the desktop app. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null)
  const pendingRef = useRef<Pending | null>(null)
  pendingRef.current = pending

  const confirm = useCallback<ConfirmFn>((options) => {
    return new Promise<boolean>((resolve) => {
      // A second request while one is open cancels the first rather than hanging it.
      pendingRef.current?.resolve(false)
      setPending({ options, resolve })
    })
  }, [])

  const settle = useCallback((value: boolean) => {
    pendingRef.current?.resolve(value)
    setPending(null)
  }, [])

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && <Dialog options={pending.options} onSettle={settle} />}
    </ConfirmContext.Provider>
  )
}

function Dialog({ options, onSettle }: { options: ConfirmOptions; onSettle: (value: boolean) => void }) {
  const {
    title,
    message,
    confirmLabel = 'OK',
    cancelLabel = 'Cancel',
    tone = 'default',
    dismissible = true,
  } = options
  const danger = tone === 'danger'
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)

  // Danger dialogs start on Cancel so a stray Enter can't delete anything.
  useEffect(() => {
    ;(danger ? cancelRef : confirmRef).current?.focus()
  }, [danger])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) {
        e.preventDefault()
        onSettle(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dismissible, onSettle])

  const Icon = danger ? AlertTriangle : HelpCircle

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 px-4 animate-in fade-in duration-150"
      onMouseDown={(e) => {
        if (dismissible && e.target === e.currentTarget) onSettle(false)
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-message"
        className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl animate-in zoom-in-95 fade-in duration-150"
      >
        <div className="flex gap-4">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
              danger ? 'bg-red-100 text-red-600' : 'bg-bg-secondary text-primary'
            }`}
          >
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 id="confirm-title" className="text-lg font-semibold text-text-primary">
              {title ?? (danger ? 'Are you sure?' : 'Please confirm')}
            </h2>
            <p id="confirm-message" className="mt-1 whitespace-pre-line text-sm text-text-secondary">
              {message}
            </p>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => onSettle(false)}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-bg-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={() => onSettle(true)}
            className={`rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
              danger
                ? 'bg-red-600 hover:bg-red-700 focus-visible:ring-red-600'
                : 'bg-primary hover:bg-primary-dark focus-visible:ring-primary'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
