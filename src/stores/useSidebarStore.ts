import { create } from 'zustand'

const KEY = 'skoolbox-sidebar-collapsed'

interface SidebarState {
  collapsed: boolean
  /** Read the saved choice. Called once after mount so server and client markup match. */
  hydrate: () => void
  toggle: () => void
}

export const useSidebarStore = create<SidebarState>((set, get) => ({
  collapsed: false,

  hydrate: () => {
    try {
      if (localStorage.getItem(KEY) === '1') set({ collapsed: true })
    } catch {
      /* storage can be unavailable; the sidebar just starts expanded */
    }
  },

  toggle: () => {
    const next = !get().collapsed
    set({ collapsed: next })
    try {
      localStorage.setItem(KEY, next ? '1' : '0')
    } catch {
      /* not saved, still works for this session */
    }
  },
}))
