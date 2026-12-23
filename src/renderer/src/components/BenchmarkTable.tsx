import { day } from '../format'
import type { BenchmarkDraft } from '../benchmarks'

interface Props {
  benchmarks: BenchmarkDraft[]
  onOpen: (id: string) => void
}

function BenchmarkTable({ benchmarks, onOpen }: Props): React.JSX.Element {
  return (
    <table className="list benchmarks-list">
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Repository</th>
          <th scope="col">Competitors</th>
          <th scope="col">Status</th>
          <th scope="col">Updated</th>
        </tr>
      </thead>
      <tbody>
        {benchmarks.map(({ id, name, repository, competitors, updatedOn }) => (
          <tr key={id}>
            <td>
              <button className="row-link truncate" title={name} onClick={() => onOpen(id)}>
                {name}
              </button>
            </td>
            <td>
              <code className="truncate" title={`${repository.path} at ${repository.commit}`}>
                {repository.path} <span>{repository.commit}</span>
              </code>
            </td>
            <td>{competitors.length}</td>
            <td>Draft</td>
            <td>
              <time dateTime={updatedOn}>{day(updatedOn)}</time>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default BenchmarkTable
