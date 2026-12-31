'use client'

import { useEffect, useState } from 'react'
import { isTauri } from '../../lib/tauri/commands'

/** Web-only notice: there is no backend yet, so nothing here is real or saved. */
export default function DemoBanner() {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  if (!mounted || isTauri) return null
  return (
    <div className="print:hidden border-b border-border bg-white px-4 py-1.5 text-center text-xs text-text-secondary">
      Demo with sample data. Nothing you change is saved, and writing documents needs the{' '}
      <a href="https://skoolbox.xyz/#download" className="font-semibold underline">
        desktop app
      </a>
      .
    </div>
  )
}
