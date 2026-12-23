import { Check, CircleDashed, LoaderCircle, X } from 'lucide-react'
import type { ReactNode } from 'react'
import type { CheckState, RunSnapshot } from '../simulation'

export function PageHeader({
  title,
  children
}: {
  title: string
  children?: ReactNode
}): React.JSX.Element {
  return (
    <header className="page-header">
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </header>
  )
}

export function EmptyState({
  title,
  children,
  actions
}: {
  title: string
  children: ReactNode
  actions?: ReactNode
}): React.JSX.Element {
  return (
    <div className="empty">
      <h2>{title}</h2>
      <p>{children}</p>
      {actions && <div className="actions">{actions}</div>}
    </div>
  )
}

const statuses = {
  queued: { icon: CircleDashed, label: 'Queued' },
  running: { icon: LoaderCircle, label: 'Running' },
  succeeded: { icon: Check, label: 'Succeeded' },
  failed: { icon: X, label: 'Failed' }
}

export function RunStatus({ status }: { status: RunSnapshot['status'] }): React.JSX.Element {
  const { icon: Icon, label } = statuses[status]
  return (
    <span className={`status ${status}`}>
      <Icon />
      {label}
    </span>
  )
}

export function Checks({ states }: { states: CheckState[] }): React.JSX.Element {
  const passed = states.filter((s) => s === 'passed').length
  return (
    <span className="checks">
      <span aria-hidden="true">
        {states.map((state, i) => (
          <i key={i} className={state} />
        ))}
      </span>
      {passed}/{states.length}
    </span>
  )
}

export function RunLabel({ id, agent }: { id: string; agent: string }): React.JSX.Element {
  return (
    <span className="run-label">
      <b>{id}</b>
      <span className="truncate">{agent}</span>
    </span>
  )
}
