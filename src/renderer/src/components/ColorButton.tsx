import { useState } from 'react'

// A TypeScript "union type": the button color can ONLY be one of these strings.
// Try writing setColor('blue') below — TypeScript will flag it as an error.
type ButtonColor = 'gray' | 'red' | 'green'

function ColorButton(): React.JSX.Element {
  // React state: `color` holds the current value, `setColor` changes it.
  // Changing state makes React re-draw the button with the new color.
  const [color, setColor] = useState<ButtonColor>('gray')

  const handleClick = (): void => {
    // First click (gray) -> red. After that, flip between red and green.
    setColor(color === 'red' ? 'green' : 'red')
  }

  return (
    <button
      onClick={handleClick}
      style={{
        backgroundColor: color,
        color: 'white',
        fontSize: '24px',
        padding: '20px 40px',
        border: 'none',
        borderRadius: '12px',
        cursor: 'pointer'
      }}
    >
      Click me ({color})
    </button>
  )
}

export default ColorButton
