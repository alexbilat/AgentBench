import { Pause, Play, RotateCcw, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { blankBenchmark, sampleBenchmarks, SIMULATED_ID } from '../benchmarks'
import { seconds } from '../format'
import { DURATION, runs } from '../simulation'
import { useReplay } from '../useReplay'
import type { Navigate, Tab } from '../view'
import Results from './Results'
import RunPane from './RunPane'
import Setup from './Setup'
import Split from './Split'
import Timeline from './Timeline'
import { EmptyState } from './ui'

const tabs: { tab: Tab; label: string }[] = [
  { tab: 'setup', label: 'Setup' },
  { tab: 'run', label: 'Run' },
  { tab: 'results', label: 'Results' }
]

interface Props {
  id: string
  tab: Tab
  onNavigate: Navigate
}

function BenchmarkPage({ id, tab, onNavigate }: Props): React.JSX.Element {
  const benchmark = sampleBenchmarks.find((b) => b.id === id) ?? blankBenchmark
  const simulated = id === SIMULATED_ID
  const [name, setName] = useState(benchmark.name)
  const [blocked, setBlocked] = useState(false)
  // Opening straight on Run plays it; opening straight on Results shows it finished.
  const replay = useReplay(tab === 'results' ? DURATION : 0, simulated && tab === 'run')
  const { started, time, playing, toggle } = replay
  const finished = simulated && time >= DURATION
  const go = (next: Tab): void => onNavigate({ page: 'benchmark', id, tab: next })

  const launch = (): void => {
    if (!simulated) return setBlocked(true)
    replay.restart()
    go('run')
  }

  // Space plays and pauses, unless a control has focus and needs the key itself.
  useEffect(() => {
    if (tab !== 'run' || !started) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== ' ' || (e.target as Element).closest('button, input, select, textarea')) return
      e.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [tab, started, toggle])

  const runButton = (
    <button className="primary" onClick={launch}>
      <Play />
      Run simulation
    </button>
  )
  const noRuns = (
    <EmptyState
      title="No runs yet"
      actions={
        <button className="secondary" onClick={() => go('setup')}>
          Open setup
        </button>
      }
    >
      This benchmark can’t run until the app is connected to the engine. Its setup is ready to edit.
    </EmptyState>
  )

  return (
    <div className="benchmark">
      <header className="benchmark-header">
        <div className="title-row">
          <h1 className="truncate" title={name}>
            {name || 'New benchmark'}
          </h1>
          {id !== 'new' && (
            <span className="tag">{simulated && tab !== 'setup' ? 'Simulation' : 'Sample'}</span>
          )}
        </div>
        <nav className="tabs" aria-label="Benchmark">
          {tabs.map((t) => (
            <button
              key={t.tab}
              aria-current={tab === t.tab ? 'page' : undefined}
              onClick={() => go(t.tab)}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div className="actions">
          {tab === 'setup' && (
            <>
              <p>
                {simulated
                  ? 'Plays a fixed script. Edits don’t change it.'
                  : 'Edits are lost when you leave.'}
              </p>
              <button className="primary" type="submit" form="setup">
                <Play />
                {simulated ? 'Run simulation' : 'Launch benchmark'}
              </button>
            </>
          )}
          {tab === 'run' && finished && (
            <button className="primary" onClick={() => go('results')}>
              Compare results
            </button>
          )}
        </div>
      </header>

      {/* Setup stays mounted so edits survive switching tabs. */}
      <div className="tab-body" hidden={tab !== 'setup'}>
        {blocked && (
          <div className="banner" role="alert">
            <TriangleAlert />
            <p>
              <strong>This benchmark can’t launch yet.</strong> The app isn’t connected to the
              engine. To see a run, open the sumTo sample and play its simulation.
            </p>
            <button
              type="button"
              className="secondary"
              onClick={() => onNavigate({ page: 'benchmark', id: SIMULATED_ID, tab: 'run' })}
            >
              Open simulation
            </button>
          </div>
        )}
        <Setup benchmark={benchmark} onNameChange={setName} onLaunch={launch} />
      </div>

      {tab === 'run' &&
        (started ? (
          <div className="workspace">
            <div className="transport">
              <button
                className="icon-button"
                aria-label={playing ? 'Pause' : 'Play'}
                title={`${playing ? 'Pause' : 'Play'} (Space)`}
                onClick={toggle}
              >
                {playing ? <Pause /> : <Play />}
              </button>
              <button
                className="icon-button"
                aria-label="Restart"
                title="Restart"
                onClick={replay.restart}
              >
                <RotateCcw />
              </button>
              <output className="clock">{seconds(time)}</output>
              <p>Scripted simulation. No agent is running.</p>
              <div className="segmented" role="group" aria-label="Replay speed">
                {[1, 2, 4].map((s) => (
                  <button
                    key={s}
                    aria-pressed={replay.speed === s}
                    onClick={() => replay.setSpeed(s)}
                  >
                    {s}×
                  </button>
                ))}
              </div>
            </div>
            <Timeline time={time} onSeek={replay.seek} />
            <Split
              left={<RunPane run={runs[0]} time={time} />}
              right={<RunPane run={runs[1]} time={time} />}
            />
          </div>
        ) : simulated ? (
          <EmptyState title="Ready to run" actions={runButton}>
            Two mock agents will work on the same bug against one clock. The run is scripted and
            takes {Math.round(DURATION)} seconds.
          </EmptyState>
        ) : (
          noRuns
        ))}

      {tab === 'results' &&
        (finished ? (
          <div className="tab-body">
            <Results />
          </div>
        ) : simulated ? (
          <EmptyState
            title="Results appear when both runs finish"
            actions={
              <>
                {started ? (
                  <button className="primary" onClick={() => go('run')}>
                    Watch the run
                  </button>
                ) : (
                  runButton
                )}
                <button className="secondary" onClick={() => replay.seek(DURATION)}>
                  Skip to results
                </button>
              </>
            }
          >
            They compare checks, time, tokens, patches and review findings.
          </EmptyState>
        ) : (
          noRuns
        ))}
    </div>
  )
}

export default BenchmarkPage
