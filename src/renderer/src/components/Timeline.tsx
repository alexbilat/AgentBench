import { DURATION, endOf, progressOf, runs, type RunEvent } from '../simulation'
import { seconds } from '../format'

const percent = (time: number): string => `${(time / DURATION) * 100}%`
const ticks = Array.from({ length: Math.floor(DURATION / 5) + 1 }, (_, i) => i * 5)

function tone(event: RunEvent, time: number): string {
  if (time < event.end) return 'active'
  if (event.kind === 'check') return event.exitCode ? 'failed' : 'passed'
  return event.kind
}

/** Both runs drawn against one clock. With `onSeek`, the clock can be moved. */
function Timeline({
  time,
  onSeek
}: {
  time: number
  onSeek?: (time: number) => void
}): React.JSX.Element {
  return (
    <div className="timeline">
      <div className="timeline-names" aria-hidden="true">
        {runs.map((run) => (
          <b key={run.id}>{run.id}</b>
        ))}
      </div>
      <div className="timeline-plot">
        {runs.map((run) => (
          <div key={run.id} className="lane" aria-hidden="true">
            {run.events
              .filter((e) => e.start < time)
              .map((event) => (
                <i
                  key={event.start}
                  className={tone(event, time)}
                  style={{
                    left: percent(event.start),
                    width: percent((event.end - event.start) * progressOf(event, time))
                  }}
                />
              ))}
            {time >= endOf(run) && (
              <span className="lane-end" style={{ left: percent(endOf(run)) }} />
            )}
          </div>
        ))}
        <div className="axis" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} style={{ left: percent(t) }}>
              {t}s
            </span>
          ))}
        </div>
        {onSeek && (
          <>
            <div className="playhead" style={{ left: percent(time) }} />
            <input
              type="range"
              aria-label="Replay position"
              aria-valuetext={seconds(time)}
              min={0}
              max={DURATION}
              step={0.1}
              value={time}
              onChange={(e) => onSeek(Number(e.target.value))}
            />
          </>
        )}
      </div>
      <ul className="legend">
        <li className="message">Thinking</li>
        <li className="read">Read or command</li>
        <li className="edit">Edit</li>
        <li className="passed">Checks passed</li>
        <li className="failed">Checks failed</li>
      </ul>
    </div>
  )
}

export default Timeline
