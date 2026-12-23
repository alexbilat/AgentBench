import { Plus, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { agents, rubric, sampleBenchmarks, type BenchmarkDraft } from '../benchmarks'

const MIN_COMPETITORS = 2
const repositories = [...new Set(sampleBenchmarks.map((b) => b.repository.path))]

interface Props {
  benchmark: BenchmarkDraft
  onNameChange: (name: string) => void
  /** Called once the browser has accepted every field. */
  onLaunch: () => void
}

/** The form behind the page header's launch button, which submits it by id. */
function Setup({ benchmark, onNameChange, onLaunch }: Props): React.JSX.Element {
  const [competitors, setCompetitors] = useState(benchmark.competitors)
  const addRef = useRef<HTMLButtonElement>(null)

  const add = (): void =>
    setCompetitors([...competitors, { id: crypto.randomUUID(), agent: agents[0].id, model: '' }])

  const remove = (id: string): void => {
    setCompetitors(competitors.filter((c) => c.id !== id))
    // The clicked button is about to disappear; keep keyboard focus in this section.
    addRef.current?.focus()
  }

  return (
    <form
      id="setup"
      className="setup"
      onSubmit={(e) => {
        e.preventDefault()
        onLaunch()
      }}
    >
      <fieldset>
        <legend>Repository</legend>
        <p>Every run starts from this commit.</p>
        <div className="fields two-one">
          <label>
            Path
            <input
              className="code"
              required
              list="repositories"
              spellCheck={false}
              placeholder="~/code/my-project"
              defaultValue={benchmark.repository.path}
            />
          </label>
          <datalist id="repositories">
            {repositories.map((path) => (
              <option key={path} value={path} />
            ))}
          </datalist>
          <label>
            Starting commit
            <input
              className="code"
              required
              spellCheck={false}
              placeholder="HEAD"
              defaultValue={benchmark.repository.commit}
            />
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Task</legend>
        <p>Every competitor gets exactly the same description.</p>
        <div className="fields">
          <label>
            Name
            <input
              required
              defaultValue={benchmark.name}
              onChange={(e) => onNameChange(e.target.value)}
            />
          </label>
          <label>
            Description
            <textarea
              required
              placeholder="What should the agent change, and how will you know it worked?"
              defaultValue={benchmark.prompt}
            />
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Competitors</legend>
        <p>At least two agent and model pairs. Only mock agents exist so far.</p>
        <div className="lineup">
          <ol>
            {competitors.map(({ id, agent, model }, i) => (
              <li key={id}>
                <b aria-hidden="true">{String.fromCharCode(65 + i)}</b>
                <select
                  className="code"
                  aria-label={`Competitor ${i + 1} agent`}
                  defaultValue={agent}
                >
                  {agents.map((a) => (
                    <option key={a.id}>{a.id}</option>
                  ))}
                </select>
                <input
                  className="code"
                  required
                  aria-label={`Competitor ${i + 1} model`}
                  placeholder="Model name"
                  spellCheck={false}
                  defaultValue={model}
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove competitor ${i + 1}`}
                  title="Remove"
                  disabled={competitors.length <= MIN_COMPETITORS}
                  onClick={() => remove(id)}
                >
                  <X />
                </button>
              </li>
            ))}
          </ol>
          <button type="button" ref={addRef} className="add-competitor" onClick={add}>
            <Plus />
            Add competitor
          </button>
        </div>
      </fieldset>

      <fieldset>
        <legend>Environment</legend>
        <p>The same for every competitor. Containers aren’t built yet.</p>
        <div className="fields three">
          <label>
            Container image
            <input className="code" required spellCheck={false} defaultValue="node:24" />
          </label>
          <label>
            Network
            <select defaultValue="Blocked">
              <option>Blocked</option>
              <option>Allowed</option>
            </select>
          </label>
          <label>
            Time limit, seconds
            <input
              className="code"
              type="number"
              required
              min={1}
              step={1}
              defaultValue={benchmark.timeoutSeconds}
            />
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Evaluation</legend>
        <p>Fixed before launch, so no run can change how it is judged.</p>
        <div className="fields">
          <label>
            Test command
            <input
              className="code"
              required
              spellCheck={false}
              placeholder="npm test"
              defaultValue={benchmark.testCommand}
            />
          </label>
          <div className="criteria" role="group" aria-label="Rubric criteria">
            {rubric.map(({ id, name, requirement }) => (
              <label key={id}>
                <input type="checkbox" defaultChecked />
                <span>
                  {name}
                  <small>{requirement}</small>
                </span>
              </label>
            ))}
          </div>
        </div>
      </fieldset>
    </form>
  )
}

export default Setup
