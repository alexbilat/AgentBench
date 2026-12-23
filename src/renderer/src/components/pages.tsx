import { Play, Plus } from 'lucide-react'
import { useState } from 'react'
import { agents, SIMULATED_ID, type BenchmarkDraft } from '../benchmarks'
import { DURATION } from '../simulation'
import type { Navigate } from '../view'
import BenchmarkTable from './BenchmarkTable'
import Timeline from './Timeline'
import { EmptyState, PageHeader } from './ui'

interface Props {
  benchmarks: BenchmarkDraft[]
  onNavigate: Navigate
}

function NewButton({ onNavigate }: { onNavigate: Navigate }): React.JSX.Element {
  return (
    <button
      className="primary"
      onClick={() => onNavigate({ page: 'benchmark', id: 'new', tab: 'setup' })}
    >
      <Plus />
      New benchmark
    </button>
  )
}

function NoBenchmarks({ onNavigate }: { onNavigate: Navigate }): React.JSX.Element {
  return (
    <EmptyState title="No benchmarks yet" actions={<NewButton onNavigate={onNavigate} />}>
      Give two or more coding agents the same repository task and compare what they do.
    </EmptyState>
  )
}

export function Overview({ benchmarks, onNavigate }: Props): React.JSX.Element {
  if (benchmarks.length === 0) return <NoBenchmarks onNavigate={onNavigate} />
  const openSimulation = (tab: 'run' | 'results'): void =>
    onNavigate({ page: 'benchmark', id: SIMULATED_ID, tab })

  return (
    <div className="page">
      <PageHeader title="Overview" />
      <section className="feature" aria-labelledby="simulation">
        <div className="section-head">
          <div>
            <h2 id="simulation">
              Two agents, one bug <span className="tag">Simulation</span>
            </h2>
            <p>
              A scripted run of the sumTo sample. One agent fixes the loop; the other patches the
              symptom.
            </p>
          </div>
          <div className="actions">
            <button className="secondary" onClick={() => openSimulation('results')}>
              Compare results
            </button>
            <button className="primary" onClick={() => openSimulation('run')}>
              <Play />
              Watch run
            </button>
          </div>
        </div>
        <Timeline time={DURATION} />
      </section>
      <section aria-labelledby="recent">
        <div className="section-head">
          <h2 id="recent">
            Recent benchmarks <span className="tag">Sample</span>
          </h2>
          <button className="quiet" onClick={() => onNavigate({ page: 'benchmarks' })}>
            View all {benchmarks.length}
          </button>
        </div>
        <BenchmarkTable
          benchmarks={benchmarks.slice(0, 3)}
          onOpen={(id) => onNavigate({ page: 'benchmark', id, tab: 'setup' })}
        />
      </section>
    </div>
  )
}

export function Benchmarks({ benchmarks, onNavigate }: Props): React.JSX.Element {
  const [filter, setFilter] = useState('')
  if (benchmarks.length === 0) return <NoBenchmarks onNavigate={onNavigate} />
  const query = filter.trim().toLowerCase()
  const matches = benchmarks.filter((b) =>
    `${b.name} ${b.repository.path}`.toLowerCase().includes(query)
  )

  return (
    <div className="page">
      <PageHeader title="Benchmarks">
        <span className="tag">Sample</span> These drafts are made up, and none has been run.
      </PageHeader>
      <input
        className="filter"
        type="search"
        aria-label="Filter benchmarks"
        placeholder="Filter by name or repository"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {matches.length > 0 ? (
        <BenchmarkTable
          benchmarks={matches}
          onOpen={(id) => onNavigate({ page: 'benchmark', id, tab: 'setup' })}
        />
      ) : (
        <EmptyState
          title="No matches"
          actions={
            <button className="secondary" onClick={() => setFilter('')}>
              Clear filter
            </button>
          }
        >
          No benchmark name or repository contains “{filter.trim()}”.
        </EmptyState>
      )}
    </div>
  )
}

export function Agents({ benchmarks }: { benchmarks: BenchmarkDraft[] }): React.JSX.Element {
  return (
    <div className="page">
      <PageHeader title="Agents">
        Only the engine’s built-in mock agents are available. Real agents can’t be connected yet.
      </PageHeader>
      <table className="list agents-list">
        <thead>
          <tr>
            <th scope="col">Agent</th>
            <th scope="col">Behaviour</th>
            <th scope="col">Type</th>
            <th scope="col">Used in</th>
          </tr>
        </thead>
        <tbody>
          {agents.map(({ id, behaviour }) => (
            <tr key={id}>
              <td>
                <code>{id}</code>
              </td>
              <td className="wrap">{behaviour}</td>
              <td>Mock</td>
              <td>
                {benchmarks.filter((b) => b.competitors.some((c) => c.agent === id)).length} drafts
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Repositories({ benchmarks, onNavigate }: Props): React.JSX.Element {
  if (benchmarks.length === 0) return <NoBenchmarks onNavigate={onNavigate} />
  return (
    <div className="page">
      <PageHeader title="Repositories">
        <span className="tag">Sample</span> Repositories used by your benchmarks, and the commit
        each one starts from.
      </PageHeader>
      <table className="list repositories-list">
        <thead>
          <tr>
            <th scope="col">Path</th>
            <th scope="col">Commit</th>
            <th scope="col">Benchmark</th>
          </tr>
        </thead>
        <tbody>
          {benchmarks.map(({ id, name, repository }) => (
            <tr key={id}>
              <td>
                <code className="truncate">{repository.path}</code>
              </td>
              <td>
                <code>{repository.commit}</code>
              </td>
              <td>
                <button
                  className="row-link truncate"
                  title={name}
                  onClick={() => onNavigate({ page: 'benchmark', id, tab: 'setup' })}
                >
                  {name}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const shortcuts = [
  ['Open a page from the sidebar', 'Ctrl 1–5'],
  ['New benchmark', 'Ctrl N'],
  ['Collapse or expand the sidebar', 'Ctrl B'],
  ['Play or pause a run', 'Space'],
  ['Resize focused panes', '← →']
]

export function SettingsPage({
  version,
  collapsed,
  onToggleSidebar
}: {
  /** Undefined while loading, null if it could not be read. */
  version: string | null | undefined
  collapsed: boolean
  onToggleSidebar: () => void
}): React.JSX.Element {
  return (
    <div className="page settings">
      <PageHeader title="Settings" />
      <section aria-labelledby="interface">
        <h2 id="interface">Interface</h2>
        <label className="setting">
          Collapse the sidebar to icons
          <input type="checkbox" checked={collapsed} onChange={onToggleSidebar} />
        </label>
      </section>
      <section aria-labelledby="shortcuts">
        <h2 id="shortcuts">Keyboard shortcuts</h2>
        <dl>
          {shortcuts.map(([action, keys]) => (
            <div key={action} className="setting">
              <dt>{action}</dt>
              <dd>
                <kbd>{keys}</kbd>
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="about">
        <h2 id="about">About</h2>
        <div className="setting">
          Version
          {version === undefined ? (
            <span className="skeleton" role="status" aria-label="Loading version">
              <i />
            </span>
          ) : (
            <code>{version ?? 'Could not read the version'}</code>
          )}
        </div>
      </section>
    </div>
  )
}
