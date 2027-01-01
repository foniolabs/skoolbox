import { createContext, useContext } from 'react'

export interface ConfirmOptions {
  title?: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  /** 'danger' makes the confirm button red and focuses Cancel, so Enter never deletes. */
  tone?: 'danger' | 'default'
  /** When false the dialog can only be closed with one of its two buttons. Default true. */
  dismissible?: boolean
}

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>

export const ConfirmContext = createContext<ConfirmFn | null>(null)

/** Ask the user to confirm. Resolves true on confirm, false on cancel/dismiss. */
export function useConfirm(): ConfirmFn {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('useConfirm must be used inside <ConfirmProvider>')
  return confirm
}
