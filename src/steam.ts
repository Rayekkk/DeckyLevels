// SPDX-License-Identifier: GPL-3.0-or-later
// Additional terms under GPL section 7: see ADDITIONAL-TERMS.md
//
// Everything that depends on Steam's own UI, in one place: its window and the request that shows it over a game, the
// brightness shortcut, the volume, and turning Steam's own volume bar off. None of this is Decky's API: when a Steam
// update takes a part away nothing throws, and Steam's volume bar stays.
import { findSP, findVar } from "@decky/ui";

/** A change to show; device names an output other than the built-in speakers. value is 0 to 1. */
export interface Level { kind: "brightness" | "volume"; value: number; device?: string }
/** Draws a level; false when it could not. */
export type Show = (level: Level) => boolean;

let said = "";
/** Says each problem once, not at every event. */
export const attempt = <T,>(what: () => T): T | undefined => {
  try {
    return what();
  } catch (e) {
    if (said !== String(e)) console.warn("[DeckyLevels] Steam", said = String(e));
    return undefined;
  }
};

interface CompositionStore {
  AddMinimumCompositionStateRequest(level: number, token: string): void;
  RemoveMinimumCompositionStateRequest(level: number, token: string): void;
}
interface MainWindow { BrowserWindow?: Window; CompositionStateStore?: Partial<CompositionStore> }
interface Registration { unregister?(): void }
interface Subscribable<T> { Register(handler: (value: T) => void): { Unregister(): void } }
interface Device {
  m_VolumeChangedSubscribable: Subscribable<number>;
  getDeviceVolume(channel: number): number | undefined;
  BOnboardAudio(): boolean;
  GetName(direction: number): string;
}
interface Audio {
  m_mapAudioDevices: { values(): Iterable<Device>; observe_?(handler: () => void): () => void };
  m_VolumePressedSubscribable: Subscribable<boolean>;
  m_nSuppressVolumeOverlayRefCount: number;
  getActiveDeviceId(direction: number): number;
  getDevice(id: number): Device | undefined;
  SuppressVolumeOverlay(): void;
  UnSuppressVolumeOverlay(): void;
}
interface SteamGlobals {
  SteamUIStore?: { WindowStore?: { GamepadUIMainWindowInstance?: MainWindow } };
  securitystore?: { IsLockScreenActive?(): boolean };
  SteamClient?: {
    Input?: { RegisterForActiveConfigLoadedMessages?(handler: (appid: number, pad: number) => void): Registration };
    System?: { Display?: { RegisterForBrightnessChanges?(handler: (change: { flBrightness: number }) => void): Registration } };
  };
}
const steam = () => window as unknown as SteamGlobals;

const TOKEN = "DeckyLevels";
/** Shows Steam's window over the game and leaves the controls to the game, as Steam's own volume bar does. */
const OVER_GAME = 1;

const mainWindow = () => attempt(() => steam().SteamUIStore?.WindowStore?.GamepadUIMainWindowInstance);

/** The document of Steam's main window, once it has a body. */
export const steamDocument = (): Document | undefined => {
  const found = (mainWindow()?.BrowserWindow ?? attempt(() => findSP()))?.document;
  return found?.body ? found : undefined;
};

/** What shows Steam's window over a game; undefined when this Steam lacks it. */
export const compositionStore = (): CompositionStore | undefined => {
  const store = mainWindow()?.CompositionStateStore;
  return typeof store?.AddMinimumCompositionStateRequest === "function"
    && typeof store.RemoveMinimumCompositionStateRequest === "function" ? store as CompositionStore : undefined;
};

/** Holds Steam's window over the running game until the returned function is called. Steam counts these requests, so each
 *  is taken back once, from the store that got it. Undefined when Steam did not take the request. */
export function showOverGame(): (() => void) | undefined {
  const store = compositionStore();
  const held = store && attempt(() => { store.AddMinimumCompositionStateRequest(OVER_GAME, TOKEN); return true; });
  if (!store || !held) return undefined;
  return () => { attempt(() => store.RemoveMinimumCompositionStateRequest(OVER_GAME, TOKEN)); };
}

/** The layout Steam loads for a pad while its Steam button is held (k_nGameIDControllerConfigs_GuideChord). */
const GUIDE_CHORD = 443510;
/** A pad that vanished with the button held never tells of its release. */
const HELD_MS = 10_000;

/** Tells of the brightness shortcut: a change while the Steam button is held. Steam does not say what changed the
 *  brightness, and at 0% and 100% the shortcut still sends the same value again. Undefined when this Steam lacks a part.
 *  @param seen hears every change, whatever caused it, and first the brightness there is now */
export function watchBrightness(show: Show, seen: (level: Level) => void): (() => void) | undefined {
  // Date.now also runs through sleep, performance.now does not
  const held = new Map<number, number>();
  return attempt(() => {
    const { Input, System } = steam().SteamClient ?? {};
    if (!Input?.RegisterForActiveConfigLoadedMessages || !System?.Display?.RegisterForBrightnessChanges) return undefined;
    const pads = Input.RegisterForActiveConfigLoadedMessages((appid, pad) => {
      if (appid === GUIDE_CHORD) held.set(pad, Date.now());
      else held.delete(pad);
    });
    const stopPads = () => { attempt(() => pads?.unregister?.()); };
    const changes = attempt(() => System.Display!.RegisterForBrightnessChanges!(change => {
      const now = Date.now();
      const pad = [...held].find(([, since]) => now - since < HELD_MS)?.[0];
      const level: Level = { kind: "brightness", value: change?.flBrightness };
      if (!Number.isFinite(level.value)) return;
      seen(level);
      if (pad === undefined) return;
      held.set(pad, now);  // holding the shortcut longer than the limit
      if (!attempt(() => steam().securitystore?.IsLockScreenActive?.())) show(level);
    }));
    if (!changes) {
      stopPads();
      return undefined;
    }
    return () => {
      stopPads();
      attempt(() => changes.unregister?.());
    };
  });
}

const OUTPUT = 1;
/** Steam's volume channels: 0 is the input, 1 the whole output. */
const INPUT_CHANNEL = 0, ALL_OUTPUT = 1;
/** Steam's bar stays for 1 s after the last change and slides away for 0.22 s. */
export const STEAM_BAR_MS = 1300;

/** Shows the volume when Steam's own bar would, in place of it. Steam's bar is off only while this one can be drawn. */
export class VolumeWatch {
  private audio?: Audio;
  private taken = false;
  private later?: ReturnType<typeof setTimeout>;
  private readonly devices = new Map<Device, { Unregister(): void }>();
  private readonly ends: (() => void)[] = [];

  /** @param hide takes the bar away at once, before Steam's own can come
   *  @param news for the preview: the volume, the output or who draws them may be another now, and show was not called */
  constructor(private readonly show: Show, private readonly hide: () => void, private readonly news: () => void) {
    attempt(() => this.start());
  }

  /** Steam draws the volume, and nothing is about to change that. */
  get failed() { return !this.taken && !this.pending; }
  /** Steam's own bar may be on the screen until it is known who draws the volume. */
  get pending() { return this.later !== undefined; }

  /** The volume now, when there is an output. */
  current = () => attempt(() => this.level());

  stop() {
    clearTimeout(this.later);
    this.later = undefined;
    this.giveBack();
    for (const end of this.ends.splice(0)) attempt(end);
    for (const registration of this.devices.values()) attempt(() => registration.Unregister());
    this.devices.clear();
    this.audio = undefined;
  }

  private start() {
    const audio = this.audio = findVar(v => !!v && typeof v === "object"
      && typeof v.SuppressVolumeOverlay === "function" && typeof v.UnSuppressVolumeOverlay === "function") as Audio | undefined;
    if (!audio) return;
    const pressed = audio.m_VolumePressedSubscribable.Register(() => attempt(() => { this.follow(); this.changed(); }));
    this.ends.push(() => pressed.Unregister());
    // the list is a MobX map; without its observe_ a new device is noticed at the next volume button
    const unobserve = audio.m_mapAudioDevices.observe_?.(() => attempt(() => { this.follow(); this.news(); }));
    if (unobserve) this.ends.push(unobserve);
    this.follow();
    this.takeOverLater();
  }

  /** Listens to every device there is, so it does not matter which one becomes the output. */
  private follow() {
    const present = new Set(this.audio?.m_mapAudioDevices.values());
    for (const device of present) {
      if (this.devices.has(device)) continue;
      this.devices.set(device, device.m_VolumeChangedSubscribable.Register(channel => attempt(() => {
        if (channel !== INPUT_CHANNEL && device === this.output()) this.changed();
      })));
    }
    for (const [device, registration] of [...this.devices]) {
      if (present.has(device)) continue;
      this.devices.delete(device);
      registration.Unregister();
    }
  }

  private output = () => this.audio?.getDevice(this.audio.getActiveDeviceId(OUTPUT));

  private level(): Level | undefined {
    const device = this.output();
    const value = device?.getDeviceVolume(ALL_OUTPUT);
    if (!device || typeof value !== "number" || !Number.isFinite(value)) return undefined;
    return { kind: "volume", value, device: device.BOnboardAudio() ? undefined : device.GetName(OUTPUT) };
  }

  private changed() {
    if (!this.taken) return this.takeOverLater();  // Steam shows its own bar for this one
    // more than our own request: Steam has a volume slider of its own on the screen
    if (this.audio!.m_nSuppressVolumeOverlayRefCount > 1) return this.news();
    if (!this.output()) return;  // Steam shows nothing either
    const level = this.current();
    if (!level || !this.show(level)) this.giveBack();
  }

  /** Steam's bar may be on the screen now, and turning it off does not take that one away. */
  private takeOverLater() {
    clearTimeout(this.later);
    this.later = setTimeout(() => {
      this.later = undefined;
      attempt(() => this.takeOver());
      this.news();
    }, STEAM_BAR_MS);
    this.news();
  }

  private takeOver() {
    if (this.taken || !this.audio || !steamDocument() || !compositionStore()) return;
    if (this.output() && !this.level()) return;
    this.audio.SuppressVolumeOverlay();
    this.taken = true;
  }

  private giveBack() {
    if (!this.taken) return;
    this.taken = false;
    this.hide();
    attempt(() => this.audio?.UnSuppressVolumeOverlay());
  }
}
