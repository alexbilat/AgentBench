// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from './App'
import { sampleBenchmarks, SIMULATED_ID } from './benchmarks'
import { Benchmarks, Overview } from './components/pages'

const simulated = sampleBenchmarks.find((b) => b.id === SIMULATED_ID)!
const sample = sampleBenchmarks.find((b) => b.competitors.length === 3)!
let root: Root

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('api', { getVersion: async () => '1.2.3' })
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => root.render(<App />))
})

afterEach(() => {
  act(() => root.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

const heading = (): string | null => document.querySelector('h1')!.textContent
const mainText = (): string => document.querySelector('main')!.textContent!
const nameInput = (): HTMLInputElement =>
  [...document.querySelectorAll('label')]
    .find((l) => l.textContent === 'Name')!
    .querySelector('input')!
const removeButtons = (): HTMLButtonElement[] => [
  ...document.querySelectorAll<HTMLButtonElement>('[aria-label^="Remove competitor"]')
]

function click(text: string, within = 'main'): void {
  const button = [...document.querySelectorAll<HTMLButtonElement>(`${within} button`)].find(
    (b) => (b.getAttribute('aria-label') ?? b.textContent) === text
  )
  if (!button) throw new Error(`No "${text}" button in ${within}`)
  act(() => button.click())
}

const submit = (): void =>
  act(() => {
    document
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })

function press(key: string, ctrlKey = false): void {
  act(() => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true }))
  })
}

test('moves between pages from the sidebar and the keyboard', () => {
  for (const page of ['Benchmarks', 'Agents', 'Repositories', 'Settings', 'Overview']) {
    click(page, '.sidebar')
    expect(heading()).toBe(page)
  }
  press('3', true)
  expect(heading()).toBe('Agents')
  press('n', true)
  expect(heading()).toBe('New benchmark')
  expect(nameInput().value).toBe('')
  press('b', true)
  expect(document.querySelector('[data-collapsed]')).not.toBeNull()
})

test('adds competitors and removes the chosen one, but never below two', () => {
  click(sample.name)
  click('Add competitor')
  expect(removeButtons()).toHaveLength(4)

  act(() => removeButtons()[0].click())
  const models = [...document.querySelectorAll<HTMLInputElement>('[aria-label$="model"]')]
  expect(models.map((m) => m.value)).toEqual([
    ...sample.competitors.slice(1).map((c) => c.model),
    ''
  ])
  expect(document.activeElement?.textContent).toBe('Add competitor')

  act(() => removeButtons()[0].click())
  expect(removeButtons().map((b) => b.disabled)).toEqual([true, true])
})

test('keeps edits between tabs and discards them on leaving', () => {
  click(sample.name)
  nameInput().value = 'Edited'
  click('Run')
  expect(mainText()).toContain('No runs yet')
  click('Setup')
  expect(nameInput().value).toBe('Edited')

  click('Overview', '.sidebar')
  click(sample.name)
  expect(nameInput().value).toBe(sample.name)
})

test('refuses to launch a benchmark that has no simulation', () => {
  click(sample.name)
  submit()
  expect(document.querySelector('[role="alert"]')!.textContent).toContain('can’t launch yet')
  expect(document.querySelector('.run-pane')).toBeNull()
})

test('launches the sample as a labelled simulation, and shows results only at the end', () => {
  click(simulated.name)
  submit()
  expect(document.querySelectorAll('.run-pane')).toHaveLength(2)
  expect(mainText()).toContain('No agent is running')

  click('Results')
  expect(mainText()).toContain('Results appear when both runs finish')
  click('Skip to results')
  expect(mainText()).toContain('mock-fixer passed all 3 checks')
  expect(mainText()).toContain('invented for this simulation')
  expect(document.querySelector('.benchmark-header .tag')!.textContent).toBe('Simulation')
})

function seek(time: number): void {
  const slider = document.querySelector<HTMLInputElement>('[aria-label="Replay position"]')!
  act(() => {
    // React ignores a value set through its own tracked property, so use the native setter.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      slider,
      String(time)
    )
    slider.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

test.each([
  ['Setup', () => (click(simulated.name), submit())],
  ['Overview', () => click('Watch run')]
])('keeps the replay open when paused at zero, opened from %s', (_, open) => {
  const elapsed = (): string[] =>
    [...document.querySelectorAll('.metrics div:first-child dd')].map((e) => e.textContent!)
  open()
  click('Pause')
  seek(7)
  expect(elapsed()).toEqual(['7.0 s', '7.0 s'])
  seek(0)
  expect(elapsed()).toEqual(['0.0 s', '0.0 s'])
  seek(5)
  expect(elapsed()).toEqual(['5.0 s', '5.0 s'])
  seek(0)
  press(' ')
  expect(document.querySelector('[aria-label="Pause"]')).not.toBeNull()
  expect(document.querySelectorAll('.run-pane')).toHaveLength(2)
})

test('a finding marks its line in the patch', () => {
  click('Compare results')
  click('Show B, line 3')
  const marked = document.querySelectorAll('.diff [data-marked]')
  expect(marked).toHaveLength(1)
  expect(marked[0].textContent).toContain('if (n === 1) return 1')
})

test('shows an empty state when there are no benchmarks', () => {
  for (const Page of [Overview, Benchmarks]) {
    act(() => root.render(<Page benchmarks={[]} onNavigate={() => {}} />))
    expect(document.body.textContent).toContain('No benchmarks yet')
    expect(document.querySelector('table')).toBeNull()
  }
})
