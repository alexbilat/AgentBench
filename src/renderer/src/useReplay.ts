import { useEffect, useState } from 'react'
import { DURATION } from './simulation'

export interface Replay {
  /** Stays true once opened, even when paused at zero. */
  started: boolean
  time: number
  playing: boolean
  speed: number
  setSpeed: (speed: number) => void
  seek: (time: number) => void
  /** Plays or pauses; starts again from zero once the replay has ended. */
  toggle: () => void
  restart: () => void
}

export function useReplay(initialTime: number, autoplay: boolean): Replay {
  const [time, setTime] = useState(initialTime)
  const [wantsPlay, setPlaying] = useState(autoplay)
  const [started, setStarted] = useState(autoplay || initialTime > 0)
  const [speed, setSpeed] = useState(1)
  const playing = wantsPlay && time < DURATION

  useEffect(() => {
    if (!playing) return
    let frame: number
    let last = performance.now()
    const tick = (now: number): void => {
      const delta = Math.max(0, now - last) / 1000
      last = now
      setTime((t) => Math.min(DURATION, t + delta * speed))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, speed])

  const seek = (next: number): void => {
    setStarted(true)
    setTime(next)
  }

  const restart = (): void => {
    seek(0)
    setPlaying(true)
  }

  return {
    started,
    time,
    playing,
    speed,
    setSpeed,
    seek,
    restart,
    toggle: () => (time >= DURATION ? restart() : setPlaying(!playing))
  }
}
