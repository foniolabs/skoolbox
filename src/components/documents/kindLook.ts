import { BookOpen, HelpCircle, ListChecks, NotebookPen, ScrollText, type LucideIcon } from 'lucide-react'
import type { DocumentKind } from '../../lib/documents'

/** Icon and wording for each kind of document, the same everywhere in the app. */
export const kindLook: Record<DocumentKind, { icon: LucideIcon; about: string; empty: string }> = {
  note: {
    icon: NotebookPen,
    about: 'Objectives, content and evaluation.',
    empty: 'Your lesson note will appear here',
  },
  plan: {
    icon: BookOpen,
    about: 'Timed steps for you and your pupils.',
    empty: 'Your lesson plan will appear here',
  },
  questions: {
    icon: ListChecks,
    about: 'A short first or second test, with answers.',
    empty: 'Your test will appear here',
  },
  exam: {
    icon: ScrollText,
    about: 'A full term paper on your school letterhead.',
    empty: 'Your exam paper will appear here',
  },
  quiz: {
    icon: HelpCircle,
    about: 'A few quick questions to close a lesson.',
    empty: 'Your quiz will appear here',
  },
}
