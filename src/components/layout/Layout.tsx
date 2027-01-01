'use client'

import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { BookOpen, Files, HelpCircle, House, ListChecks, MessageCircle, NotebookPen, School, ScrollText, Settings } from 'lucide-react'
import Sidebar, { type SidebarGroup } from './Sidebar'
import DemoBanner from './DemoBanner'
import PageLoading from './PageLoading'
import SettingsModal from '../settings/SettingsModal'
import { useAuthStore } from '../../stores/useAuthStore'
import { useSchoolStore } from '../../stores/useSchoolStore'
import { useSettingsStore } from '../../stores/useSettingsStore'
import { useSidebarStore } from '../../stores/useSidebarStore'

const groups: SidebarGroup[] = [
  { items: [{ label: 'Home', to: '/home', icon: House }] },
  {
    title: 'Write',
    items: [
      { label: 'Lesson Note', to: '/note', icon: NotebookPen },
      { label: 'Lesson Plan', to: '/plan', icon: BookOpen },
      { label: 'Test Questions', to: '/questions', icon: ListChecks },
      { label: 'Exam Questions', to: '/exam', icon: ScrollText },
      { label: 'Class Quiz', to: '/quiz', icon: HelpCircle },
    ],
  },
  {
    items: [
      { label: 'My Documents', to: '/documents', icon: Files },
      { label: 'Ask Martha', to: '/ask-martha', icon: MessageCircle },
      { label: 'School Setup', to: '/school', icon: School },
    ],
  },
]

export default function Layout({ children }: { children: ReactNode }) {
  const loadSettings = useSettingsStore((s) => s.loadSettings)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const collapsed = useSidebarStore((s) => s.collapsed)

  const userId = useAuthStore((s) => s.user?.id)
  const loadSchool = useSchoolStore((s) => s.load)

  useEffect(() => {
    loadSettings()
  }, [loadSettings])
  useEffect(() => {
    if (userId) loadSchool(userId).catch(() => {})
  }, [userId, loadSchool])

  return (
    <div
      className={`min-h-screen bg-bg-app transition-[padding-left] duration-200 motion-reduce:transition-none ${
        collapsed ? 'lg:pl-[72px]' : 'lg:pl-[224px]'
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
            className={`flex min-h-[34px] w-full items-center rounded-lg text-[13px] font-medium text-text-secondary transition-colors hover:bg-[#ECEFF3] hover:text-text-primary ${
              isCollapsed ? 'justify-center' : 'gap-2.5 px-2.5'
            }`}
          >
            <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!isCollapsed && 'Settings'}
          </button>
        )}
      />
      <DemoBanner />
      <main className="mx-auto max-w-[1240px] px-4 py-5 sm:px-6 lg:py-3 lg:pl-3 lg:pr-3 print:p-0">
        <Suspense fallback={<PageLoading />}>
          {children}
        </Suspense>
      </main>
      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  )
}
