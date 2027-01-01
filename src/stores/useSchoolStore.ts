import { create } from 'zustand'
import { getSchool, noSchool, saveSchool, type School } from '../lib/school'

interface SchoolState {
  school: School
  canEdit: boolean
  adminName: string
  loaded: boolean
  load: (userId: string) => Promise<void>
  save: (userId: string, school: School) => Promise<void>
}

export const useSchoolStore = create<SchoolState>()((set) => ({
  school: noSchool,
  canEdit: false,
  adminName: '',
  loaded: false,
  load: async (userId) => {
    const info = await getSchool(userId)
    set({ school: info.school, canEdit: info.can_edit, adminName: info.admin_name, loaded: true })
  },
  save: async (userId, school) => {
    await saveSchool(userId, school)
    set({ school })
  },
}))
