import { ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { sampleBenchmarks } from './benchmarks'
import BenchmarkPage from './components/BenchmarkPage'
import ErrorBoundary from './components/ErrorBoundary'
import { Agents, Benchmarks, Overview, Repositories, SettingsPage } from './components/pages'
import Sidebar from './components/Sidebar'
import { pages, type View } from './view'

function App(): React.JSX.Element {
  const [version, setVersion] = useState<string | null>()
  const [view, setView] = useState<View>({ page: 'overview' })
  const [collapsed, setCollapsed] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  const screen = view.page === 'benchmark' ? view.id : view.page

  useEffect(() => {
    window.api.getVersion().then(setVersion, () => setVersion(null))
  }, [])

  // The control that was clicked can disappear with its screen, so move focus to the new one.
  useEffect(() => {
    mainRef.current?.focus()
  }, [screen])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
      const target = pages[Number(e.key) - 1]
      if (e.key === 'b') setCollapsed((c) => !c)
      else if (e.key === 'n') setView({ page: 'benchmark', id: 'new', tab: 'setup' })
      else if (target) setView({ page: target.page })
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const list = { benchmarks: sampleBenchmarks, onNavigate: setView }
  const toggleSidebar = (): void => setCollapsed(!collapsed)

  return (
    <div className="app" data-collapsed={collapsed || undefined}>
      <Sidebar view={view} collapsed={collapsed} onToggle={toggleSidebar} onNavigate={setView} />
      <div className="topbar">
        {view.page === 'benchmark' ? (
          <>
            <button onClick={() => setView({ page: 'benchmarks' })}>Benchmarks</button>
            <ChevronRight />
            <span>{sampleBenchmarks.find((b) => b.id === view.id)?.name ?? 'New benchmark'}</span>
          </>
        ) : (
          <span>{pages.find((p) => p.page === view.page)!.label}</span>
        )}
      </div>
      {/* The key resets scroll position and unsaved edits when the screen changes. */}
      <main key={screen} ref={mainRef} tabIndex={-1}>
        <ErrorBoundary>
          {view.page === 'overview' && <Overview {...list} />}
          {view.page === 'benchmarks' && <Benchmarks {...list} />}
          {view.page === 'agents' && <Agents benchmarks={sampleBenchmarks} />}
          {view.page === 'repositories' && <Repositories {...list} />}
          {view.page === 'settings' && (
            <SettingsPage version={version} collapsed={collapsed} onToggleSidebar={toggleSidebar} />
          )}
          {view.page === 'benchmark' && (
            <BenchmarkPage id={view.id} tab={view.tab} onNavigate={setView} />
          )}
        </ErrorBoundary>
      </main>
    </div>
  )
}

export default App
