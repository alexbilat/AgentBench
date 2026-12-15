import { useEffect, useState } from 'react'
import ColorButton from './components/ColorButton'

function App(): React.JSX.Element {
  const [version, setVersion] = useState('')

  useEffect(() => {
    window.api.getVersion().then(setVersion)
  }, [])

  return (
    <>
      <ColorButton />
      <p>AgentBench v{version}</p>
    </>
  )
}

export default App
