'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from '../../lib/router'
import { ChevronLeft, ChevronRight, LogOut, Menu, X, type LucideIcon } from 'lucide-react'
import logo from '../../assets/logo.svg'
import { useAuthStore } from '../../stores/useAuthStore'
import { useSidebarStore } from '../../stores/useSidebarStore'

export interface SidebarItem {
  label: string
  to: string
  icon: LucideIcon
  /** Match this path exactly, so a parent route doesn't stay highlighted. */
  end?: boolean
}

export interface SidebarGroup {
  title?: string
  items: SidebarItem[]
}

interface SidebarProps {
  groups: SidebarGroup[]
  roleLabel: string
  /** Extra controls above the user card, e.g. Settings. A function receives whether the sidebar is collapsed. */
  footer?: ReactNode | ((collapsed: boolean) => ReactNode)
}

function SidebarContent({
  groups,
  roleLabel,
  footer,
  onClose,
  collapsed = false,
}: SidebarProps & { onClose?: () => void; collapsed?: boolean }) {
  const { user: signedInUser, logout } = useAuthStore()
  const navigate = useNavigate()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const user = mounted ? signedInUser : null

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  const initials = (user?.full_name || roleLabel)
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  const name = user?.full_name || roleLabel

  return (
    <div className="flex h-full flex-col overflow-hidden bg-bg-app text-text-primary">
      <div
        className={`flex h-[56px] shrink-0 items-center ${collapsed ? 'justify-center' : 'justify-between px-4'}`}
      >
        <div className="flex items-center gap-2.5">
          <img src={logo.src} alt="" className="h-6 w-auto" />
          {!collapsed && <span className="text-base font-bold tracking-[-0.03em]">SkoolBox</span>}
        </div>
        {onClose && (
          <button
            onClick={onClose}
            aria-label="Close menu"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-text-secondary hover:bg-[#ECEFF3]"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <nav aria-label="Main" className={`flex-1 space-y-4 overflow-y-auto overflow-x-hidden py-3 ${collapsed ? 'px-2' : 'px-3'}`}>
        {groups.map((group, i) => (
          <div key={group.title ?? i}>
            {group.title &&
              (collapsed ? (
                <div aria-hidden="true" className="mx-2 mb-2 h-px bg-border" />
              ) : (
                <p className="mb-1 px-2.5 text-xs font-medium text-text-muted">
                  {group.title}
                </p>
              ))}
            <ul className="space-y-0.5">
              {group.items.map(({ label, to, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    title={collapsed ? label : undefined}
                    aria-label={collapsed ? label : undefined}
                    className={({ isActive }) =>
                      `flex min-h-[34px] items-center rounded-lg text-[13px] transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        collapsed ? 'justify-center' : 'gap-2.5 px-2.5'
                      } ${
                        isActive
                          ? 'bg-white font-medium text-primary shadow-card'
                          : 'font-medium text-text-secondary hover:bg-[#ECEFF3] hover:text-text-primary'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {!collapsed && <span className="whitespace-nowrap">{label}</span>}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className={`shrink-0 space-y-1 border-t border-border ${collapsed ? 'p-2' : 'p-3'}`}>
        {typeof footer === 'function' ? footer(collapsed) : footer}
        {collapsed ? (
          <div className="flex flex-col items-center gap-1 py-1">
            <div
              title={`${name} (${roleLabel})`}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-light text-xs font-medium text-primary"
            >
              {initials}
            </div>
            <button
              onClick={handleLogout}
              aria-label="Sign out"
              title="Sign out"
              className="flex h-11 w-11 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-[#ECEFF3] hover:text-text-primary"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-lg py-2 pl-1">
            <div
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-light text-[11px] font-medium text-primary"
            >
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium">{name}</p>
              <p className="text-[11px] text-text-muted">{roleLabel}</p>
            </div>
            <button
              onClick={handleLogout}
              aria-label="Sign out"
              title="Sign out"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-[#ECEFF3] hover:text-text-primary"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Shared app navigation for teachers and students, on desktop and web: a fixed
 * sidebar from 1024px up that can collapse to icons, and a slide-in drawer
 * behind a top bar below that.
 */
export default function Sidebar(props: SidebarProps) {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const collapsed = useSidebarStore((s) => s.collapsed)
  const toggle = useSidebarStore((s) => s.toggle)
  const hydrate = useSidebarStore((s) => s.hydrate)

  useEffect(() => hydrate(), [hydrate])
  useEffect(() => setOpen(false), [pathname])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const CollapseIcon = collapsed ? ChevronRight : ChevronLeft

  return (
    <>
      <aside
        className={`fixed inset-y-3 left-3 z-40 hidden print:!hidden transition-[width] duration-200 motion-reduce:transition-none lg:block ${
          collapsed ? 'w-[56px]' : 'w-[204px]'
        }`}
      >
        <SidebarContent {...props} collapsed={collapsed} />
        <button
          onClick={toggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="absolute -right-3 top-[16px] z-10 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-white text-text-secondary shadow transition-colors hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <CollapseIcon className="h-4 w-4" aria-hidden="true" />
        </button>
      </aside>

      <header className="print:!hidden sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-border bg-white px-2 lg:hidden">
        <button
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          aria-expanded={open}
          className="flex h-11 w-11 items-center justify-center rounded-lg text-text-primary hover:bg-bg-secondary"
        >
          <Menu className="h-6 w-6" />
        </button>
        <img src={logo.src} alt="" className="h-7 w-auto" />
        <span className="font-bold tracking-tight text-text-primary">SkoolBox</span>
      </header>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button
            aria-label="Close menu"
            onClick={() => setOpen(false)}
            className="absolute inset-0 h-full w-full bg-black/50"
          />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw]">
            <SidebarContent {...props} onClose={() => setOpen(false)} />
          </div>
        </div>
      )}
    </>
  )
}
