import { PanelLeft, Plus } from 'lucide-react'
import { pages, type Navigate, type View } from '../view'

interface Props {
  view: View
  collapsed: boolean
  onToggle: () => void
  onNavigate: Navigate
}

function Sidebar({ view, collapsed, onToggle, onNavigate }: Props): React.JSX.Element {
  const isNew = view.page === 'benchmark' && view.id === 'new'
  const activePage = view.page === 'benchmark' ? (isNew ? null : 'benchmarks') : view.page

  return (
    <nav className="sidebar" aria-label="Main">
      <div className="brand">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M1 3h9v3H1zM1 10h5v3H1z" />
          <path className="brand-clock" d="M12 1h1.5v14H12z" />
        </svg>
        <span className="label">AgentBench</span>
      </div>
      <button
        className="nav-item new"
        aria-label="New benchmark"
        title={collapsed ? 'New benchmark' : undefined}
        aria-current={isNew ? 'page' : undefined}
        onClick={() => onNavigate({ page: 'benchmark', id: 'new', tab: 'setup' })}
      >
        <Plus />
        <span className="label">New benchmark</span>
      </button>
      {pages.map(({ page, label, icon: Icon }) => (
        <button
          key={page}
          className="nav-item"
          aria-label={label}
          title={collapsed ? label : undefined}
          aria-current={activePage === page ? 'page' : undefined}
          onClick={() => onNavigate({ page })}
        >
          <Icon />
          <span className="label">{label}</span>
        </button>
      ))}
      <button
        className="nav-item collapse"
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        title={collapsed ? 'Expand sidebar (Ctrl+B)' : undefined}
        aria-expanded={!collapsed}
        onClick={onToggle}
      >
        <PanelLeft />
        <span className="label">Collapse</span>
        <kbd className="label">Ctrl B</kbd>
      </button>
    </nav>
  )
}

export default Sidebar
