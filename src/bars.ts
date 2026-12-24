// SPDX-License-Identifier: GPL-3.0-or-later
// Additional terms under GPL section 7: see ADDITIONAL-TERMS.md
//
// The bars, which live as long as the plugin: one at a time, the one that changed last, or both while the panel is open.
import { Bar, DEFAULTS, Look } from "./bar";
import { compositionStore, Level, STEAM_BAR_MS, VolumeWatch, watchBrightness } from "./steam";

/** Below the brightness bar, whose height never changes. */
const SECOND_TOP = 50;

export class Bars {
  private look: Look = DEFAULTS;
  private readonly bar = new Bar(() => this.look);
  private readonly preview = {
    brightness: new Bar(() => this.look, "decky-levels-brightness", undefined, true),
    volume: new Bar(() => this.look, "decky-levels-volume", SECOND_TOP, true),
  };
  private previewing = false;
  private stopped = false;
  private brightness?: Level;
  private stopBrightness?: () => void;
  private volume!: VolumeWatch;

  constructor() { this.start(); }

  apply(look: Look) {
    this.look = look;
    this.updatePreview();
  }

  /** Both bars with the levels there are now, until it is turned off again. */
  setPreview(on: boolean) {
    this.previewing = on && !this.stopped;  // Decky may keep the page of an unloaded plugin open
    this.bar.remove();
    this.updatePreview();
  }

  /** What does not work with this Steam. */
  problems() {
    const found: [string, string][] = [];
    if (!this.stopBrightness) found.push(["The brightness bar is off", "This version of Steam does not report the brightness shortcut."]);
    else if (!compositionStore()) found.push(["The brightness bar does not show in games", "Steam offers no way to draw over a game right now."]);
    if (this.volume.failed) found.push(["Steam shows its own volume bar", "Decky Levels cannot replace it right now."]);
    return found;
  }

  /** Builds everything anew; resolves once it is known what works. */
  async reload() {
    const { previewing } = this;
    this.end();
    if (!this.stopped) this.start();
    this.setPreview(previewing);
    await new Promise(resolve => setTimeout(resolve, STEAM_BAR_MS + 100));
  }

  /** For good. */
  stop() {
    this.stopped = true;
    this.end();
  }

  private end() {
    this.stopBrightness?.();
    this.volume.stop();
    this.setPreview(false);
  }

  private start() {
    this.stopBrightness = watchBrightness(this.show, level => {
      this.brightness = level;
      this.updatePreview();
    });
    this.volume = new VolumeWatch(this.show, () => {
      this.bar.remove();
      this.preview.volume.remove();
    }, this.updatePreview);
  }

  private show = (level: Level) => this.previewing ? this.updatePreview() : this.bar.show(level);

  /** False when a bar could not be drawn. Without the preview while Steam's own bar may be in the same place. */
  private updatePreview = (): boolean => {
    const levels = !this.previewing || this.volume.pending ? {}
      : { brightness: this.brightness, volume: this.volume.failed ? undefined : this.volume.current() };
    let drawn = true;
    for (const kind of ["brightness", "volume"] as const) {
      const level = (levels as Partial<Record<Level["kind"], Level>>)[kind];
      if (!level) this.preview[kind].remove();
      else if (!this.preview[kind].show(level)) drawn = false;
    }
    return drawn;
  };
}
