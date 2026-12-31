'use client'

import { Suspense, useEffect, useState, type ReactNode } from 'react'
import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Gauge,
  GraduationCap,
  LayoutDashboard,
  Library,
  MessageCircle,
  Settings,
  UserPlus,
} from 'lucide-react'
import Sidebar, { type SidebarGroup } from './Sidebar'
import DemoBanner from './DemoBanner'
import PageLoading from './PageLoading'
import SettingsModal from '../settings/SettingsModal'
import { useSettingsStore } from '../../stores/useSettingsStore'
import { useSidebarStore } from '../../stores/useSidebarStore'

const groups: SidebarGroup[] = [
  {
    items: [
      { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard, end: true },
      { label: 'Prepare', to: '/prepare', icon: BookOpen },
      { label: 'Teach', to: '/teach', icon: GraduationCap },
      { label: 'Assess', to: '/assess', icon: ClipboardCheck },
      { label: 'Level Check', to: '/levels', icon: Gauge },
      { label: 'Monitor', to: '/monitor', icon: BarChart3 },
      { label: 'Ask Martha', to: '/ask-martha', icon: MessageCircle },
    ],
  },
  {
    title: 'Manage',
    items: [
      { label: 'Enroll Students', to: '/enroll', icon: UserPlus },
      { label: 'Curriculum Library', to: '/curriculum-library', icon: Library },
    ],
  },
]

export default function Layout({ children }: { children: ReactNode }) {
  const loadSettings = useSettingsStore((s) => s.loadSettings)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const collapsed = useSidebarStore((s) => s.collapsed)

  useEffect(() => {
    loadSettings()
  }, [loadSettings])

  return (
    <div
      className={`min-h-screen bg-bg-app transition-[padding-left] duration-200 motion-reduce:transition-none ${
        collapsed ? 'lg:pl-[72px]' : 'lg:pl-64'
      } print:!pl-0`}
    >
      <Sidebar
        groups={groups}
        roleLabel="Teacher"
        footer={(isCollapsed) => (
          <button
            onClick={() => setSettingsOpen(true)}
            title={isCollapsed ? 'Settings' : undefined}
            aria-label={isCollapsed ? 'Settings' : undefined}
            className={`flex min-h-[44px] w-full items-center rounded-lg text-sm font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white ${
              isCollapsed ? 'justify-center' : 'gap-3 px-3'
            }`}
          >
            <Settings className="h-5 w-5 shrink-0" aria-hidden="true" />
            {!isCollapsed && 'Settings'}
          </button>
        )}
      />
      <DemoBanner />
      <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8">
        <Suspense fallback={<PageLoading />}>
          {children}
        </Suspense>
      </main>
      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  )
}
