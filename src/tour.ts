// The model produces a complete trace before the lesson starts. The player reveals
// that trace at reading speed. Its stage clock is separate from token generation.
export const OUTPUT = 4
export const durations = [6000, 7000, 8000, 8000]
export type Tour = {
  guided: boolean
  stage: number
  playing: boolean
  speed: number
  revision: number
}
export type TourAction =
  | { type: 'mode'; guided: boolean; ready: boolean }
  | { type: 'start' }
  | { type: 'seek'; stage: number }
  | { type: 'advance'; revision: number }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'speed'; speed: number }

export function initialTour(guided: boolean): Tour {
  return { guided, stage: guided ? 0 : 2, playing: false, speed: 1, revision: 0 }
}
export function transition(state: Tour, action: TourAction): Tour {
  function go(stage: number, play: boolean): Tour {
    return {
      ...state,
      stage,
      playing: state.guided && play && stage < OUTPUT,
      revision: state.revision + 1,
    }
  }
  switch (action.type) {
    case 'mode':
      return {
        ...state,
        guided: action.guided,
        stage: action.guided ? 0 : state.stage,
        playing: action.guided && action.ready,
        revision: state.revision + 1,
      }
    case 'start':
      return state.guided ? go(0, true) : state
    case 'seek':
      return go(Math.max(0, Math.min(OUTPUT, action.stage)), false)
    case 'advance':
      if (!state.playing || action.revision !== state.revision) return state
      return go(state.stage + 1, true)
    case 'pause':
      return state.playing ? { ...state, playing: false } : state
    case 'resume':
      return state.guided && state.stage < OUTPUT ? { ...state, playing: true } : state
    case 'speed':
      return { ...state, speed: action.speed }
  }
}
