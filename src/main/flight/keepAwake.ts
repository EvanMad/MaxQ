import type { PowerSaveBlocker } from 'electron'

/**
 * Keeps the computer and its screen awake while `on`: asleep, it receives nothing. It
 * can't stop a laptop sleeping when its lid is closed.
 */
export class KeepAwake {
  private id: number | null = null

  constructor(private readonly blocker: Pick<PowerSaveBlocker, 'start' | 'stop'>) {}

  set(on: boolean): void {
    if (on && this.id === null) this.id = this.blocker.start('prevent-display-sleep')
    if (!on && this.id !== null) {
      this.blocker.stop(this.id)
      this.id = null
    }
  }
}
