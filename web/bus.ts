import type { Route } from './types.js'

let changed: () => void = () => undefined

/** Called whenever analyst state (case resolutions) changes. */
export const onCaseChange = (fn: () => void): void => {
  changed = fn
}
export const notifyCaseChange = (): void => changed()

export interface View {
  id: Route
  root: HTMLElement
  /** Rebuilds the DOM (language change, first render). */
  build(): void
  /** Cheap incremental refresh; `force` bypasses throttles. */
  update(force?: boolean): void
}
