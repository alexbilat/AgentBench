import { Bot, FlaskConical, FolderGit2, LayoutDashboard, Settings } from 'lucide-react'

export type Tab = 'setup' | 'run' | 'results'
export type Page = 'overview' | 'benchmarks' | 'agents' | 'repositories' | 'settings'
export type View = { page: Page } | { page: 'benchmark'; id: string; tab: Tab }
export type Navigate = (view: View) => void

/** Sidebar order; Ctrl+1 to Ctrl+5 follow it. */
export const pages: { page: Page; label: string; icon: typeof Bot }[] = [
  { page: 'overview', label: 'Overview', icon: LayoutDashboard },
  { page: 'benchmarks', label: 'Benchmarks', icon: FlaskConical },
  { page: 'agents', label: 'Agents', icon: Bot },
  { page: 'repositories', label: 'Repositories', icon: FolderGit2 },
  { page: 'settings', label: 'Settings', icon: Settings }
]
