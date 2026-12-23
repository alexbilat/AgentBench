import { ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { rubric } from '../benchmarks'
import { count, seconds, usd } from '../format'
import {
  assessments,
  checks,
  costOf,
  DURATION,
  findings,
  parsePatch,
  runs,
  snapshotAt,
  type Finding
} from '../simulation'
import DiffView from './DiffView'
import Split from './Split'
import Timeline from './Timeline'
import { Checks, RunLabel, RunStatus } from './ui'

const [a, b] = runs.map((run) => {
  const { status, elapsed, tokens, checks } = snapshotAt(run, DURATION)
  const lines = parsePatch(run.patch)
  return {
    status,
    elapsed,
    tokens,
    checks,
    passed: checks.filter((c) => c === 'passed').length,
    cost: costOf(tokens),
    added: lines.filter((l) => l.type === 'add').length,
    removed: lines.filter((l) => l.type === 'del').length
  }
})

/** How B differs from A. */
function difference(from: number, to: number, format: (value: number) => string): string {
  if (from === to) return 'Same'
  return `${to > from ? '+' : '−'}${format(Math.abs(to - from))}`
}

const measures = [
  { label: 'Time', a: a.elapsed, b: b.elapsed, format: seconds },
  { label: 'Input tokens', a: a.tokens[0], b: b.tokens[0], format: count },
  { label: 'Output tokens', a: a.tokens[1], b: b.tokens[1], format: count },
  { label: 'Estimated cost', a: a.cost, b: b.cost, format: usd }
]

const verdicts = { met: 'Met', partly: 'Partly met', missed: 'Not met' }

function Results(): React.JSX.Element {
  const [shown, setShown] = useState<'both' | 'A' | 'B'>('both')
  const [evidence, setEvidence] = useState<Finding | null>(null)
  const patchesRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (evidence) patchesRef.current?.scrollIntoView({ block: 'nearest' })
  }, [evidence])

  const single = runs.find((r) => r.id === shown)
  const markedIn = (id: string): number | undefined =>
    evidence?.run === id ? evidence.line : undefined

  return (
    <div className="results">
      <p className="verdict">
        {runs[0].agent} passed all {checks.length} checks. {runs[1].agent} passed {b.passed} and
        stopped without a working fix.
      </p>

      <section aria-labelledby="comparison">
        <h2 id="comparison">Comparison</h2>
        <table className="compare">
          <thead>
            <tr>
              <th scope="col">Measure</th>
              {runs.map((run) => (
                <th key={run.id} scope="col">
                  <RunLabel id={run.id} agent={run.agent} />
                </th>
              ))}
              <th scope="col">B against A</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Outcome</th>
              <td>
                <RunStatus status={a.status} />
              </td>
              <td>
                <RunStatus status={b.status} />
              </td>
              <td />
            </tr>
            <tr>
              <th scope="row">Checks passed</th>
              <td>
                <Checks states={a.checks} />
              </td>
              <td>
                <Checks states={b.checks} />
              </td>
              <td>{difference(a.passed, b.passed, count)}</td>
            </tr>
            {measures.map((m) => (
              <tr key={m.label}>
                <th scope="row">{m.label}</th>
                <td className={m.a < m.b ? 'better' : undefined}>{m.format(m.a)}</td>
                <td className={m.b < m.a ? 'better' : undefined}>{m.format(m.b)}</td>
                <td>{difference(m.a, m.b, m.format)}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">Lines changed</th>
              {[a, b].map((r, i) => (
                <td key={i}>
                  +{r.added} −{r.removed}
                </td>
              ))}
              <td />
            </tr>
          </tbody>
        </table>
        <p className="footnote">
          Times, tokens and cost are invented for this simulation. Cost uses a made-up rate of $3
          per million input tokens and $15 per million output tokens.
        </p>
        <Timeline time={DURATION} />
      </section>

      <section aria-labelledby="checks">
        <h2 id="checks">Checks</h2>
        <table className="compare">
          <thead>
            <tr>
              <th scope="col">Call</th>
              {runs.map((run) => (
                <th key={run.id} scope="col">
                  <RunLabel id={run.id} agent={run.agent} />
                </th>
              ))}
              <th scope="col">Expected</th>
            </tr>
          </thead>
          <tbody>
            {checks.map(({ call, expected, actual }) => (
              <tr key={call}>
                <th scope="row">
                  <code>{call}</code>
                </th>
                {runs.map(({ id }) => (
                  <td key={id} className={actual[id] === expected ? 'passed' : 'failed'}>
                    {actual[id]} {actual[id] === expected ? 'Pass' : 'Fail'}
                  </td>
                ))}
                <td>{expected}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="patches" ref={patchesRef}>
        <div className="section-head">
          <h2 id="patches">Patches</h2>
          <div className="segmented" role="group" aria-label="Patches shown">
            {(['both', 'A', 'B'] as const).map((option) => (
              <button key={option} aria-pressed={shown === option} onClick={() => setShown(option)}>
                {option === 'both' ? 'Side by side' : `${option} before and after`}
              </button>
            ))}
          </div>
        </div>
        <div className="patches">
          {single ? (
            <Split
              key="single"
              left={
                <div>
                  <h3>sum.js before</h3>
                  <DiffView patch={single.patch} side="before" />
                </div>
              }
              right={
                <div>
                  <h3>
                    <RunLabel id={single.id} agent="sum.js after" />
                  </h3>
                  <DiffView patch={single.patch} side="after" marked={markedIn(single.id)} />
                </div>
              }
            />
          ) : (
            <Split
              key="both"
              left={<Patch index={0} marked={markedIn('A')} />}
              right={<Patch index={1} marked={markedIn('B')} />}
            />
          )}
        </div>
      </section>

      <section aria-labelledby="findings">
        <h2 id="findings">Reviewer findings</h2>
        <p>Scripted for this simulation. Judgments are kept apart from check results.</p>
        <ul className="findings">
          {findings.map((finding) => (
            <li key={finding.title}>
              <span className={`severity ${finding.severity}`}>
                {finding.severity === 'problem' ? 'Problem' : 'Note'}
              </span>
              <div>
                <h3>{finding.title}</h3>
                <p>{finding.detail}</p>
              </div>
              <button
                className="secondary"
                aria-pressed={evidence === finding}
                onClick={() => {
                  setEvidence(finding)
                  if (shown !== finding.run) setShown('both')
                }}
              >
                Show {finding.run}, line {finding.line}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="rubric">
        <h2 id="rubric">Rubric</h2>
        <div className="rubric">
          {rubric.map(({ id, name, requirement }) => (
            <details key={id}>
              <summary>
                <ChevronRight className="chevron" />
                <span>{name}</span>
                {runs.map((run) => {
                  const { verdict } = assessments[id][run.id]
                  return (
                    <span key={run.id} className={`verdict-${verdict}`}>
                      <b>{run.id}</b> {verdicts[verdict]}
                    </span>
                  )
                })}
              </summary>
              <p>{requirement}</p>
              <dl>
                {runs.map((run) => (
                  <div key={run.id}>
                    <dt>
                      <RunLabel id={run.id} agent={run.agent} />
                    </dt>
                    <dd>{assessments[id][run.id].reason}</dd>
                  </div>
                ))}
              </dl>
            </details>
          ))}
        </div>
      </section>
    </div>
  )
}

function Patch({ index, marked }: { index: number; marked?: number }): React.JSX.Element {
  const run = runs[index]
  return (
    <div>
      <h3>
        <RunLabel id={run.id} agent={run.agent} />
      </h3>
      <DiffView patch={run.patch} marked={marked} />
    </div>
  )
}

export default Results
