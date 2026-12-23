import { ChevronRight, FileText, FlaskConical, Pencil, SquareTerminal } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { count, seconds } from '../format'
import { progressOf, snapshotAt, type RunEvent, type SimulatedRun } from '../simulation'
import DiffView from './DiffView'
import { Checks, RunLabel, RunStatus } from './ui'

const tools = {
  read: { icon: FileText, label: 'Read' },
  command: { icon: SquareTerminal, label: 'Run' },
  edit: { icon: Pencil, label: 'Edit' },
  check: { icon: FlaskConical, label: 'Check' }
}

const reveal = (text: string, progress: number): string =>
  text.slice(0, Math.ceil(text.length * progress))

interface EntryProps {
  event: RunEvent
  patch: string
  time: number
  open: boolean
  onToggle: () => void
}

function Entry({ event, patch, time, open, onToggle }: EntryProps): React.JSX.Element {
  const progress = progressOf(event, time)
  if (event.kind === 'message') {
    return <p className="message">{reveal(event.title, progress)}</p>
  }

  const { icon: Icon, label } = tools[event.kind]
  const done = progress === 1
  const failed = done && !!event.exitCode
  return (
    <div className="tool" data-active={!done || undefined}>
      <button aria-expanded={open} onClick={onToggle}>
        <ChevronRight className="chevron" />
        <Icon />
        <span className="tool-kind">{label}</span>
        <code className="truncate" title={event.title}>
          {event.title}
        </code>
        <span className={failed ? 'tool-end failed' : 'tool-end'}>
          {!done ? 'Running' : failed ? `Exit ${event.exitCode}` : seconds(event.end - event.start)}
        </span>
      </button>
      {open &&
        (event.kind === 'edit' ? (
          <DiffView patch={patch} progress={progress} />
        ) : (
          <pre tabIndex={0}>{reveal(event.output ?? '', progress)}</pre>
        ))}
    </div>
  )
}

function RunPane({ run, time }: { run: SimulatedRun; time: number }): React.JSX.Element {
  const { status, events, elapsed, tokens, checks } = snapshotAt(run, time)
  // Files that were read start closed; everything else is evidence worth seeing as it arrives.
  const [toggled, setToggled] = useState<Record<number, boolean>>({})
  const isOpen = (e: RunEvent): boolean => toggled[e.start] ?? e.kind !== 'read'
  const toolCalls = run.events.filter((e) => e.kind !== 'message')
  const allOpen = toolCalls.every(isOpen)

  const logRef = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  // Follow new output until the reader scrolls up.
  useLayoutEffect(() => {
    const log = logRef.current
    if (log && following.current) log.scrollTop = log.scrollHeight
  }, [time])

  return (
    <section className="run-pane" aria-label={`${run.id}, ${run.agent}`}>
      <header>
        <RunLabel id={run.id} agent={run.agent} />
        <code className="model truncate">{run.model}</code>
        <RunStatus status={status} />
      </header>
      <dl className="metrics">
        <div>
          <dt>Elapsed</dt>
          <dd>{seconds(elapsed)}</dd>
        </div>
        <div>
          <dt>Tokens</dt>
          <dd>{count(tokens[0] + tokens[1])}</dd>
        </div>
        <div>
          <dt>Checks</dt>
          <dd>
            <Checks states={checks} />
          </dd>
        </div>
        <button
          className="quiet"
          onClick={() => setToggled(Object.fromEntries(toolCalls.map((e) => [e.start, !allOpen])))}
        >
          {allOpen ? 'Collapse all' : 'Expand all'}
        </button>
      </dl>
      <div
        ref={logRef}
        className="log"
        tabIndex={0}
        role="group"
        aria-label={`${run.agent} activity`}
        onScroll={(e) => {
          const el = e.currentTarget
          following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
        }}
      >
        {events.length === 0 && (
          <div className="skeleton" role="status" aria-label="Preparing workspace">
            <i />
            <i />
            <i />
          </div>
        )}
        {events.map((event) => (
          <Entry
            key={event.start}
            event={event}
            patch={run.patch}
            time={time}
            open={isOpen(event)}
            onToggle={() => setToggled({ ...toggled, [event.start]: !isOpen(event) })}
          />
        ))}
        {status === 'succeeded' && <p className="outcome succeeded">Finished with a patch</p>}
        {status === 'failed' && <p className="outcome failed">{run.error}</p>}
      </div>
    </section>
  )
}

export default RunPane
