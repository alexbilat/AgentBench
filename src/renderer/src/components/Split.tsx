import { useState, type ReactNode } from 'react'

const clamp = (value: number): number => Math.min(75, Math.max(25, value))

/** Two panes with a divider that can be dragged or moved with the arrow keys. */
function Split({ left, right }: { left: ReactNode; right: ReactNode }): React.JSX.Element {
  const [percent, setPercent] = useState(50)

  return (
    <div
      className="split"
      style={{ gridTemplateColumns: `minmax(0, ${percent}fr) 1px minmax(0, ${100 - percent}fr)` }}
    >
      {left}
      <div
        className="divider"
        role="separator"
        aria-label="Resize panes"
        aria-orientation="vertical"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={25}
        aria-valuemax={75}
        tabIndex={0}
        title="Drag to resize, double-click to reset"
        onDoubleClick={() => setPercent(50)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setPercent(clamp(percent - 2))
          if (e.key === 'ArrowRight') setPercent(clamp(percent + 2))
        }}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const box = e.currentTarget.parentElement!.getBoundingClientRect()
          setPercent(clamp(((e.clientX - box.left) / box.width) * 100))
        }}
      />
      {right}
    </div>
  )
}

export default Split
