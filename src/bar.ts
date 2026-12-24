// SPDX-License-Identifier: GPL-3.0-or-later
// Additional terms under GPL section 7: see ADDITIONAL-TERMS.md
//
// The bar itself, one for brightness and volume: the size, place and timing of Steam's volume bar, in the user's look. It is
// a plain element of its own in Steam's window, so a mistake here cannot take Steam's interface down with it.
import { attempt, Level, showOverGame, steamDocument } from "./steam";

/** Hue, saturation, lightness, alpha: what Decky's color window works with. */
export type Color = [h: number, s: number, l: number, a: number];
/** What the backend keeps, for both bars. */
export interface Look {
  show_percentage: boolean;
  /** The name of an output that is not built in, on the volume bar. */
  show_output: boolean;
  fill: Color;
  track: Color;
  background: Color;
  icon: Color;
  corners: number;
  shadow: boolean;
}
/** The backend's defaults, for the time until it answers. */
export const DEFAULTS: Look = {
  show_percentage: false, show_output: true, fill: [205, 100, 55, 1], track: [0, 0, 0, 1], background: [224, 14, 16, 1], icon: [0, 0, 100, 1],
  corners: 0, shadow: true,
};
export const css = ([h, s, l, a]: Color) => `hsla(${h}, ${s}%, ${l}%, ${a})`;

const STAY_MS = 1000, SLIDE_MS = 220;
const HIDDEN = "translateY(-150%)";

const svg = (paths: string) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" `
  + `stroke-linecap="round" stroke-linejoin="round" style="display:block">${paths}</svg>`;
const SPEAKER = `<path fill="currentColor" d="M3 9.5v5h3.5L11 18.5v-13L6.5 9.5z"/>`;
const ICONS = {
  brightness: svg(`<circle cx="12" cy="12" r="4" fill="currentColor"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4`
    + `M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>`),
  volume: svg(`${SPEAKER}<path d="M15 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>`),
  muted: svg(`${SPEAKER}<path d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>`),
};

interface Parts { root: HTMLElement; icon: HTMLElement; track: HTMLElement; fill: HTMLElement; percent: HTMLElement; device: HTMLElement }

export class Bar {
  private parts?: Parts;
  private release?: () => void;
  private timer?: ReturnType<typeof setTimeout>;

  /** @param stays for a preview: no end of its own */
  constructor(private readonly look: () => Look, private readonly id = "decky-levels", private readonly top = 8,
    private readonly stays = false) {}

  /** Shows the level, or changes and keeps the bar that is already there. False when it cannot be drawn. */
  show = (level: Level): boolean => {
    const drawn = attempt(() => this.draw(level));
    if (!drawn) this.remove();
    return !!drawn;
  };

  /** Takes the bar away at once. */
  remove = () => {
    clearTimeout(this.timer);
    const { parts, release } = this;
    this.parts = this.release = undefined;
    attempt(() => parts?.root.remove());
    release?.();
  };

  private draw(level: Level) {
    const document = steamDocument();
    if (!document) return false;
    if (!this.parts?.root.isConnected || this.parts.root.ownerDocument !== document) {
      this.remove();
      this.parts = build(document, this.id, this.top);
    }
    const { root, icon, track, fill, percent, device } = this.parts, look = this.look();
    const share = Math.round(Math.min(1, Math.max(0, level.value)) * 100);
    icon.innerHTML = ICONS[level.kind === "volume" && !share ? "muted" : level.kind];
    fill.style.width = `${share}%`;
    percent.textContent = `${share}%`;
    percent.style.display = look.show_percentage ? "block" : "none";
    device.textContent = level.device ?? "";
    device.style.display = level.device && look.show_output ? "block" : "none";
    root.style.color = css(look.icon);
    root.style.background = css(look.background);
    root.style.borderRadius = `${look.corners}px`;
    track.style.background = css(look.track);
    fill.style.background = css(look.fill);
    this.release ??= showOverGame();
    // over a game nobody would see it, and Steam's own volume bar is off; Steam has none for the brightness
    if (!this.release && level.kind === "volume") return false;
    void root.offsetHeight;  // the browser has to see the hidden place first, or the bar would not slide in
    root.style.transform = "none";
    root.style.boxShadow = look.shadow ? "0 0 10px #00000080" : "none";
    clearTimeout(this.timer);
    if (!this.stays) this.timer = setTimeout(this.hide, STAY_MS);
    return true;
  }

  private hide = () => {
    if (this.parts) Object.assign(this.parts.root.style, { transform: HIDDEN, boxShadow: "none" });
    this.timer = setTimeout(this.remove, SLIDE_MS);
  };
}

function build(document: Document, id: string, top: number): Parts {
  document.getElementById(id)?.remove();  // left by a plugin that could not clean up
  const add = (parent: HTMLElement, style: Partial<CSSStyleDeclaration>) => {
    const element = document.createElement("div");
    Object.assign(element.style, style);
    parent.appendChild(element);
    return element;
  };
  const root = document.createElement("div");
  root.id = id;
  Object.assign(root.style, {
    position: "fixed", top: `${top}px`, left: "8px", zIndex: "7000", width: "268px", boxSizing: "border-box", padding: "5px 17px",
    pointerEvents: "none", transform: HIDDEN,
    transition: `transform ${SLIDE_MS}ms cubic-bezier(0, .73, .48, 1)`,
  });
  const row = add(root, { display: "flex", alignItems: "center", height: "24px" });
  const icon = add(row, { flex: "none", marginRight: "10px" });
  const track = add(row, { flex: "1", height: "6px", borderRadius: "3px", overflow: "hidden" });
  const fill = add(track, { height: "100%", borderRadius: "3px" });
  // wide enough for 100%, so the track keeps its width
  const percent = add(row, { flex: "none", width: "46px", textAlign: "right", fontSize: "14px", fontVariantNumeric: "tabular-nums" });
  const device = add(root, { opacity: ".7", fontSize: "14px", paddingBottom: "2px", textAlign: "right", whiteSpace: "nowrap",
    overflow: "hidden", textOverflow: "ellipsis" });
  document.body.appendChild(root);
  return { root, icon, track, fill, percent, device };
}
