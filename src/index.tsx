// SPDX-License-Identifier: GPL-3.0-or-later
// Additional terms under GPL section 7: see ADDITIONAL-TERMS.md
//
// The plugin and its panel: the look of the bars, kept by the Rust backend, and About with the updates.
import { callable, definePlugin } from "@decky/api";
import { ColorPickerModal, Field, PanelSection, PanelSectionRow, SliderField, staticClasses, useQuickAccessVisible } from "@decky/ui";
import { AboutPage, UpdateBanner, UpdateChannel, UpdateCheck, UpdateController, UpdateDownload, UpdateSection } from "@rayek/deckykit/frontend/about";
import { Result } from "@rayek/deckykit/frontend/result";
import {
  ActionButton, colors, confirmAction, Icon, infoRow, notify, openWindow, PageHeader, PageShell, SectionLink, statusPlaceholder, Switch, useKeptState,
} from "@rayek/deckykit/frontend/ui";
import { createWriteQueue } from "@rayek/deckykit/frontend/writeQueue";
import { FC, Fragment, ReactNode, useEffect, useRef, useState } from "react";
import { Color, css, Look } from "./bar";
import { Bars } from "./bars";
import { attempt } from "./steam";

declare const __PLUGIN_VERSION__: string;  // plugin.json's version, put in place by rollup.config.js

const NAME = "Decky Levels";
const SILENT = "The plugin's backend is not answering. Restart Decky.";
const MAX_CORNERS = 16, CORNERS_STEP = 4;

type State = Look & { home: string };
type ColorName = "fill" | "track" | "background" | "icon";
const COLORS: Record<ColorName, string> = { fill: "Fill", track: "Empty part", background: "Background", icon: "Icon and text" };

const getState = callable<[], Result<State>>("get_state");
const setSetting = callable<[name: string, value: boolean | number | Color], Result<State>>("set_setting");
const resetSettings = callable<[], Result<State>>("reset_settings");
const checkUpdates = callable<[channel?: UpdateChannel], UpdateCheck>("updates_check");
const downloadUpdate = callable<[version: string, channel?: UpdateChannel], UpdateDownload>("updates_download");

const createSettings = () => {
  const queue = createWriteQueue<State>(getState, { onError: result => notify(NAME, result.error || SILENT) });
  return {
    ...queue,
    set: <K extends keyof Look>(name: K, value: Look[K], delayMs?: number) =>
      queue.write(name, () => setSetting(name, value), { patch: { [name]: value } as Partial<State>, delayMs }),
    reset: () => queue.write("reset", resetSettings),
  };
};
type Settings = ReturnType<typeof createSettings>;

const warning = (title: string, text: string) => infoRow(<span style={{ color: colors.warning }}>{title}</span>, text);

/** A control's text: the reason when its last change was refused. */
const refusal = (text?: string): ReactNode => text && <div role="alert" style={{ color: colors.error }}>{text}</div>;

const ColorRow: FC<{ label: string; color: Color; refused?: string; focus: boolean; onOpen(): void; onPick(color: Color): void }> =
  ({ label, color, refused, focus, onOpen, onPick }) => {
    const row = useRef<HTMLDivElement>(null);
    // the window closed the menu: the D-pad goes on from the same row
    useEffect(() => { if (focus) row.current?.focus(); }, []);
    const [h, s, l, a] = color;
    const open = () => {
      onOpen();
      openWindow(NAME, close => <ColorPickerModal title={label} defaultH={h} defaultS={s} defaultL={l} defaultA={a} closeModal={close}
        onConfirm={picked => onPick(picked.match(/[\d.]+(e-?\d+)?/g)!.map(Number) as Color)} />);
    };
    return <PanelSectionRow>
      <Field ref={row} label={label} description={refusal(refused)} verticalAlignment="center" childrenLayout="inline" childrenContainerWidth="min"
        focusable highlightOnFocus onActivate={open}>
        <div style={{ width: "36px", height: "20px", borderRadius: "3px", border: "1px solid #ffffff66", background: css(color) }} />
      </Field>
    </PanelSectionRow>;
  };

/** The preview for as long as the page is really on the screen: Decky keeps it drawn, only hidden, behind the menu's other tabs. */
const WithPreview: FC<{ bars: Bars; children: ReactNode }> = ({ bars, children }) => {
  const page = useRef<HTMLDivElement>(null);
  const visible = useQuickAccessVisible();
  useEffect(() => {
    const { current } = page;
    if (!visible || !current) return;
    const { IntersectionObserver } = current.ownerDocument.defaultView as Window & typeof globalThis;
    const observer = new IntersectionObserver(changes => bars.setPreview(changes[changes.length - 1].isIntersecting));
    observer.observe(current);
    return () => {
      observer.disconnect();
      bars.setPreview(false);
    };
  }, [visible]);
  return <div ref={page}>{children}</div>;
};

type Parts = { bars: Bars; settings: Settings; updates: UpdateController };
const Page: FC<Parts> = ({ bars, settings, updates }) => {
  const [view, setView] = useState(settings.get());
  const [about, setAbout] = useKeptState("about", false);
  const [picked, setPicked] = useKeptState<ColorName | null>("picked", null);
  const [left, setLeft] = useState(false);  // About was just closed: its row takes the D-pad back
  const [reloading, setReloading] = useState(false);
  const visible = useQuickAccessVisible();
  useEffect(() => {
    const off = settings.subscribe(() => setView(settings.get()));
    setView(settings.get());  // an answer since the first render
    void settings.read();
    return off;
  }, []);
  const { state, refused } = view;
  const error = view.error || (view.slow && SILENT);
  const openAbout = () => { setPicked(null); setAbout(true); };
  if (about) {
    const close = () => { setLeft(true); setAbout(false); };
    return <PageShell onBack={close}>
      <PageHeader title="About" back={NAME} onBack={close} focus={visible} />
      <AboutPage name={NAME} version={__PLUGIN_VERSION__} license="GPL-3.0-or-later" source="github.com/Rayekkk/DeckyLevels"
        description="Matching brightness and volume bars for Steam, in games too."
        notes="Copyright (c) 2026 Rayek. Not affiliated with or endorsed by Valve."
        updates={updates} home={state?.home} />
    </PageShell>;
  }
  const reload = async () => {
    setReloading(true);
    await bars.reload();
    setReloading(false);
    if (!bars.problems().length) notify(NAME, "The bars are ready.");
  };
  const reset = () => {
    setPicked(null);
    confirmAction("Reset to defaults?", "The colors, corners, shadow, percentage and output name go back to how they were at first.",
    "Reset", () => void settings.reset().then(answer => { if (answer.ok) notify(NAME, "The bars have their default look."); }), { destructive: true });
  };
  const color = (name: ColorName, look: Look) => <ColorRow key={name} label={COLORS[name]} color={look[name]} refused={refused[name]}
    focus={picked === name} onOpen={() => setPicked(name)} onPick={value => void settings.set(name, value)} />;
  const problems = bars.problems();
  return <>
    <UpdateBanner controller={updates} onOpen={openAbout} />
    {problems.length > 0 && <PanelSection>
      {problems.map(([title, text]) => <Fragment key={title}>{warning(title, text)}</Fragment>)}
    </PanelSection>}
    {state ? <PanelSection title="Look">
      {error && warning("Settings unavailable", error)}
      <PanelSectionRow>
        <Switch label="Show percentage" description={refusal(refused.show_percentage)} checked={state.show_percentage}
          onChange={on => settings.set("show_percentage", on)} />
      </PanelSectionRow>
      <PanelSectionRow>
        <Switch label="Show output name" description={refusal(refused.show_output) || "On the volume bar, such as the name of your headphones."}
          checked={state.show_output} onChange={on => settings.set("show_output", on)} />
      </PanelSectionRow>
      {(Object.keys(COLORS) as ColorName[]).map(name => color(name, state))}
      <PanelSectionRow>
        <SliderField label="Rounded corners" description={refusal(refused.corners)} value={state.corners} min={0} max={MAX_CORNERS}
          step={CORNERS_STEP} showValue valueSuffix=" px" onChange={px => void settings.set("corners", px, 300)} />
      </PanelSectionRow>
      <PanelSectionRow>
        <Switch label="Shadow" description={refusal(refused.shadow)} checked={state.shadow} onChange={on => settings.set("shadow", on)} />
      </PanelSectionRow>
      <PanelSectionRow><ActionButton onClick={reset} description={refusal(refused.reset)}>Reset to defaults</ActionButton></PanelSectionRow>
    </PanelSection> : statusPlaceholder({ title: "Look", label: "Settings unavailable", error: error || null, onRetry: () => void settings.read() })}
    <PanelSection>
      <PanelSectionRow>
        <ActionButton onClick={() => void reload()} disabled={reloading} description="If a bar stops showing up.">
          {reloading ? "Reloading…" : "Reload bars"}
        </ActionButton>
      </PanelSectionRow>
      <SectionLink title="About" icon={<><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-10h.01" /></>} focus={left && visible}
        onOpen={openAbout} description={`Version ${__PLUGIN_VERSION__} · updates`} />
    </PanelSection>
    {!state && error && <UpdateSection controller={updates} version={__PLUGIN_VERSION__} />}
  </>;
};

const Panel: FC<Parts> = parts => <WithPreview bars={parts.bars}><Page {...parts} /></WithPreview>;

/** The bars of a copy of this plugin that was not unloaded would count Steam's volume bar off for good. */
const loaded = window as { deckyLevels?: Bars };

export default definePlugin(() => {
  attempt(() => loaded.deckyLevels?.stop());
  const bars = loaded.deckyLevels = new Bars();
  const settings = createSettings();
  settings.subscribe(() => {
    const { state } = settings.get();
    if (state) bars.apply(state);
  });
  void settings.read();
  // belongs to the plugin, not the panel: closing the menu keeps a check or a download going
  const updates = new UpdateController({ channels: true, check: checkUpdates, download: downloadUpdate }, "deckylevels");
  updates.watch();
  return {
    name: NAME,
    titleView: <div className={staticClasses.Title}>{NAME}</div>,
    content: <Panel bars={bars} settings={settings} updates={updates} />,
    icon: <Icon><path d="M4 8h16M4 16h16M9 5v6M15 13v6" /></Icon>,
    onDismount() {
      updates.dispose();
      settings.dispose();
      bars.stop();
      if (loaded.deckyLevels === bars) delete loaded.deckyLevels;
    },
  };
});
