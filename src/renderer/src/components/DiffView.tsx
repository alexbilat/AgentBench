import { parsePatch } from '../simulation'

interface Props {
  patch: string
  /** Show one side of the change and leave gaps where the other side has lines. */
  side?: 'before' | 'after'
  /** Line number in the patched file to mark. */
  marked?: number
  /** Share of the lines to show, for a patch that is still being written. */
  progress?: number
}

const signs = { add: '+', del: '−', context: '' }

function DiffView({ patch, side, marked, progress = 1 }: Props): React.JSX.Element {
  const lines = parsePatch(patch)
  const hidden = side === 'before' ? 'add' : side === 'after' ? 'del' : null

  return (
    <div className="diff" tabIndex={0} role="group" aria-label="Changes to sum.js">
      <div>
        {lines.slice(0, Math.ceil(lines.length * progress)).map((line, i) =>
          line.type === hidden ? (
            <div key={i} className="gap" />
          ) : (
            <div
              key={i}
              className={line.type}
              data-marked={(marked !== undefined && line.new === marked) || undefined}
            >
              <span>{side === 'before' ? line.old : (line.new ?? line.old)}</span>
              <span>{signs[line.type]}</span>
              <code>{line.text}</code>
            </div>
          )
        )}
      </div>
    </div>
  )
}

export default DiffView
