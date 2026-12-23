export const seconds = (value: number): string => `${value.toFixed(1)} s`
export const count = (value: number): string => value.toLocaleString('en')
export const usd = (value: number): string => `$${value.toFixed(4)}`

// Draft dates have no time of day, so format them in UTC or they shift by a day.
const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' })
export const day = (value: string): string => dateFormat.format(new Date(value))
