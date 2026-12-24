// SPDX-License-Identifier: GPL-3.0-or-later
// Additional terms under GPL section 7: see ADDITIONAL-TERMS.md
// The real plugin against a small stand-in for the parts of Steam it uses: window, composition requests, audio, brightness.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { harness, all, find, findText, settle } = require('./frontend_harness.cjs');

const GUIDE = 443510, STEAM = 769;
const LOOK = { show_percentage: false, show_output: true, fill: [205, 100, 55, 1], track: [0, 0, 0, 1], background: [224, 14, 16, 1], icon: [0, 0, 100, 1],
  corners: 0, shadow: true };
const ok = (changes = {}) => ({ ok: true, state: { ...LOOK, home: '/home/deck', ...changes } });
/** What the backend does with the look. */
const backend = (state = {}) => ({ get_state: () => ok(state), set_setting: (name, value) => ok(Object.assign(state, { [name]: value })),
  reset_settings: () => { for (const name in state) delete state[name]; return ok(); } });

/** What Steam calls a subscribable. */
const subscribable = () => {
  const handlers = [];
  return { handlers, Register(fn) { handlers.push(fn); return { Unregister() { handlers.splice(handlers.indexOf(fn), 1); } }; },
    Dispatch(value) { for (const fn of [...handlers]) fn(value); } };
};
/** What SteamClient calls a registration. */
const registration = (first) => {
  const handlers = [];
  const register = fn => { handlers.push(fn); if (first) fn(first()); return { unregister() { handlers.splice(handlers.indexOf(fn), 1); } }; };
  return { handlers, register, send(...args) { for (const fn of [...handlers]) fn(...args); } };
};

function fakeWindow() {
  const children = [];
  const document = {
    getElementById: id => children.find(c => c.id === id) ?? null,
    createElement: () => ({ style: {}, children: [], isConnected: false, ownerDocument: document,
      appendChild(el) { this.children.push(el); },
      remove() { const i = children.indexOf(this); if (i >= 0) children.splice(i, 1); this.isConnected = false; } }),
  };
  document.body = { appendChild(el) { children.push(el); el.isConnected = true; } };
  return { document, children };
}

const device = (name, volume, onboard = false) => ({ name, volume, m_VolumeChangedSubscribable: subscribable(),
  getDeviceVolume(channel) { return channel === 1 ? this.volume : 0.77; }, BOnboardAudio: () => onboard, GetName: () => name });

function fakeSteam() {
  const steam = { requests: 0, locked: false, brightness: 0.5, level: null };
  const devices = new Map([[1, device('Speakers', 0.4, true)]]);
  const observers = [];
  const pressed = subscribable();
  const audio = steam.audio = { m_mapAudioDevices: { values: () => devices.values(),
    observe_(fn) { observers.push(fn); return () => observers.splice(observers.indexOf(fn), 1); } },
    m_VolumePressedSubscribable: pressed, m_nSuppressVolumeOverlayRefCount: 0, active: 1,
    getActiveDeviceId: direction => (assert.equal(direction, 1), audio.active), getDevice: id => devices.get(id),
    SuppressVolumeOverlay() { this.m_nSuppressVolumeOverlayRefCount++; }, UnSuppressVolumeOverlay() { this.m_nSuppressVolumeOverlayRefCount--; } };
  const configs = steam.configs = registration(), changes = steam.changes = registration(() => ({ flBrightness: steam.brightness }));
  const main = steam.main = { BrowserWindow: fakeWindow(), CompositionStateStore: {
    AddMinimumCompositionStateRequest(level) { assert.equal(level, 1); steam.requests++; },
    RemoveMinimumCompositionStateRequest(level) { assert.equal(level, 1); steam.requests--; } } };
  steam.globals = { SteamUIStore: { WindowStore: { GamepadUIMainWindowInstance: main } },
    securitystore: { IsLockScreenActive: () => steam.locked },
    SteamClient: { Input: { RegisterForActiveConfigLoadedMessages: configs.register },
      System: { Display: { RegisterForBrightnessChanges: changes.register } } } };
  steam.hold = (pad = 0) => configs.send(GUIDE, pad, true);
  steam.letGo = (pad = 0) => configs.send(STEAM, pad, true);
  steam.setBrightness = value => { steam.brightness = value; changes.send({ flBrightness: value }); };
  /** The volume button, or without `button` a change from elsewhere (headphones with buttons of their own). */
  steam.setVolume = (value, { id = audio.active, button = true, channel = 1 } = {}) => {
    if (button) pressed.Dispatch(true);
    devices.get(id).volume = value;
    devices.get(id).m_VolumeChangedSubscribable.Dispatch(channel);
  };
  steam.plug = (id, dev) => { devices.set(id, dev); observers.forEach(fn => fn()); };
  steam.unplug = id => { const dev = devices.get(id); devices.delete(id); observers.forEach(fn => fn()); return dev; };
  steam.elements = () => main.BrowserWindow.children;
  /** What is on the screen; null when no bar is there or it is sliding away. */
  steam.bar = () => {
    assert.ok(steam.elements().length <= 1, 'one bar at most');
    return steam.describe(steam.elements()[0]);
  };
  steam.describe = root => {
    if (!root || root.style.transform !== 'none') return null;
    const [row, name] = root.children, [icon, track, percent] = row.children;
    const kind = icon.innerHTML.includes('<circle') ? 'brightness' : icon.innerHTML.includes('l5 5') ? 'muted' : 'volume';
    return { kind, width: track.children[0].style.width, percent: percent.style.display === 'none' ? null : percent.textContent,
      percentWidth: percent.style.width, name: name.style.display === 'none' ? null : name.textContent };
  };
  /** Both bars of the preview, by their place. */
  steam.preview = () => steam.elements().map(root => [root.style.top, ...Object.values(steam.describe(root)).slice(0, 2)]);
  steam.listeners = () => configs.handlers.length + changes.handlers.length + pressed.handlers.length + observers.length
    + [...devices.values()].reduce((n, d) => n + d.m_VolumeChangedSubscribable.handlers.length, 0);
  return steam;
}

const start = (steam = fakeSteam(), responses = backend(), wait, ui = {}) => {
  responses.updates_check ??= { ok: true, current_version: '0.1.0', no_release: true };
  // the page is on the screen until a test puts it behind another tab of the menu
  const observers = new Set(), page = { shown: true, behind(hidden) { page.shown = !hidden; observers.forEach(o => o.tell()); } };
  class IntersectionObserver {
    constructor(changed) { this.changed = changed; }
    observe() { observers.add(this); this.tell(); }
    disconnect() { observers.delete(this); }
    tell() { this.changed([{ isIntersecting: page.shown }]); }
  }
  const focused = [];
  const node = (type, props) => ({ focus() { focused.push(props.label); }, querySelector: () => null, ownerDocument: { defaultView: { IntersectionObserver } } });
  const h = harness({ component: 'Panel', node, keep: ['Panel'], globals: { ...steam.globals, console: { ...console, warn() {} } }, responses, strict: true,
    ui: { findVar: filter => [null, 7, {}, steam.audio].find(filter), findSP: () => { throw new Error('no window'); }, ...ui } });
  /** Loads the plugin and waits until Steam's own bar, if it was on the screen, is gone. */
  const load = (wait = 1300) => { const plugin = h.exports.default(); h.advance(wait); return plugin; };
  const plugin = load(wait);
  return { h, steam, load, plugin, page, focused, panel: () => h.render(plugin.content.props) };
};
/** A row whose label is an element, such as a colored warning. */
const titled = (tree, text) => all(tree).find(n => findText(n.props?.label, text));
const seen = steam => { const bar = steam.bar(); return bar && [bar.kind, bar.width]; };

test('brightness: only the shortcut shows the bar, not the first call, a menu, a wake-up or the PIN screen', () => {
  const { h, steam } = start();
  assert.equal(seen(steam), null, 'the call at registration');
  steam.setBrightness(0.6);
  assert.equal(seen(steam), null, 'no Steam button');
  steam.hold();
  assert.equal(seen(steam), null, 'the button alone');
  steam.setBrightness(0.7);
  assert.deepEqual(seen(steam), ['brightness', '70%']);
  assert.equal(steam.requests, 1);
  steam.letGo();
  h.advance(3000);
  steam.setBrightness(0.8);
  assert.equal(seen(steam), null, 'released');
  steam.hold();
  steam.locked = true;
  steam.setBrightness(0.9);
  assert.equal(seen(steam), null, 'PIN');
});

test('brightness: at the end of the range the same value again still shows the bar', () => {
  const { steam } = start();
  steam.setBrightness(1);
  steam.hold();
  steam.setBrightness(1);
  assert.deepEqual(seen(steam), ['brightness', '100%']);
});

test('brightness: a pad that vanished with the Steam button held does not count for ever; each pad counts for itself', () => {
  const { h, steam } = start();
  steam.hold(0);
  steam.letGo(1);
  steam.setBrightness(0.6);
  assert.ok(steam.bar(), 'pad 0 is still held');
  for (let i = 0; i < 15; i++) { h.advance(900); steam.setBrightness(0.6 + i / 100); }
  assert.ok(steam.bar(), 'a long hold');
  h.advance(10_000);
  steam.setBrightness(0.9);
  assert.equal(steam.bar(), null);
});

test('a second change keeps the bar without a flicker; it slides away 1 s after the last and lets the game go only then', () => {
  const { h, steam } = start();
  steam.setVolume(0.5);
  const element = steam.elements()[0];
  h.advance(900);
  steam.setVolume(0.55);
  h.advance(900);
  assert.deepEqual(seen(steam), ['volume', '55%']);
  assert.equal(steam.elements()[0], element);
  assert.equal(steam.requests, 1);
  h.advance(150);
  assert.equal(steam.bar(), null);
  assert.equal(steam.requests, 1, 'still sliding');
  steam.setVolume(0.6);
  assert.equal(steam.elements()[0], element, 'back from the slide');
  h.advance(900);
  assert.deepEqual(seen(steam), ['volume', '60%'], 'the end of the slide did not remove it');
  h.advance(2000);
  assert.equal(steam.elements().length, 0);
  assert.equal(steam.requests, 0);
});

test('the bar changed last wins, in the same place', () => {
  const { steam } = start();
  steam.hold();
  steam.setBrightness(0.3);
  steam.setVolume(0.5);
  assert.deepEqual(seen(steam), ['volume', '50%']);
  steam.setBrightness(0.31);
  assert.deepEqual(seen(steam), ['brightness', '31%']);
  assert.equal(steam.requests, 1);
});

test('volume: mute at 0%, the name only of an output that is not built in, the button alone is enough', () => {
  const { h, steam } = start();
  steam.setVolume(0);
  assert.equal(steam.bar().kind, 'muted');
  assert.equal(steam.bar().name, null);
  steam.plug(2, device('<b>Buds</b>', 1));
  steam.audio.active = 2;
  h.advance(2000);
  steam.audio.m_VolumePressedSubscribable.Dispatch(true);
  assert.deepEqual({ ...steam.bar(), percentWidth: 0 }, { kind: 'volume', width: '100%', percent: null, percentWidth: 0, name: '<b>Buds</b>' });
  steam.hold();
  steam.setBrightness(0.2);
  assert.equal(steam.bar().name, null, 'brightness has no output');
});

test('volume: follows the output in use, also one that came later, and ignores the others and the microphone', () => {
  const { h, steam } = start();
  steam.plug(2, device('Buds', 0.2));
  steam.setVolume(0.3, { id: 2, button: false });
  assert.equal(steam.bar(), null, 'not in use');
  steam.audio.active = 2;
  steam.setVolume(0.35, { button: false });
  assert.deepEqual(seen(steam), ['volume', '35%']);
  h.advance(3000);
  steam.setVolume(0.5, { button: false, channel: 0 });
  assert.equal(steam.bar(), null, 'the microphone');
  const gone = steam.unplug(2);
  assert.equal(gone.m_VolumeChangedSubscribable.handlers.length, 0);
  steam.audio.active = 1;
  steam.setVolume(0.6, { button: false });
  assert.deepEqual(seen(steam), ['volume', '60%']);
});

test('volume: while Steam shows a slider of its own neither bar comes', () => {
  const { steam } = start();
  assert.equal(steam.audio.m_nSuppressVolumeOverlayRefCount, 1);
  steam.audio.SuppressVolumeOverlay();
  steam.setVolume(0.9);
  assert.equal(steam.bar(), null);
  steam.audio.UnSuppressVolumeOverlay();
  steam.setVolume(0.8);
  assert.ok(steam.bar());
});

test('unloading, also with the bar on the screen, leaves Steam as it was; a second load without unloading too', () => {
  const { h, steam, plugin, load } = start();
  steam.setVolume(0.5);
  plugin.onDismount();
  const clean = () => { assert.deepEqual([steam.audio.m_nSuppressVolumeOverlayRefCount, steam.elements().length, steam.requests], [0, 0, 0]); };
  clean();
  assert.equal(steam.listeners(), 0);
  h.advance(5000);
  clean();
  const first = load();
  steam.setVolume(0.6);
  const second = load();
  assert.equal(steam.audio.m_nSuppressVolumeOverlayRefCount, 1);
  first.onDismount();
  assert.equal(steam.audio.m_nSuppressVolumeOverlayRefCount, 1, 'the first one gave its request back already');
  steam.setVolume(0.7);
  assert.ok(steam.bar());
  second.onDismount();
  clean();
  assert.equal(steam.listeners(), 0);
});

test('a bar left in the window by a killed plugin is replaced', () => {
  const steam = fakeSteam();
  const old = steam.main.BrowserWindow.document.createElement('div');
  old.id = 'decky-levels';
  steam.main.BrowserWindow.document.body.appendChild(old);
  start(steam);
  steam.setVolume(0.5);
  assert.deepEqual(seen(steam), ['volume', '50%']);
});

test('no window at the start: Steam keeps its bar, and ours takes over once Steam\'s is gone', () => {
  const steam = fakeSteam(), window = steam.main.BrowserWindow;
  steam.main.BrowserWindow = undefined;
  const { h } = start(steam);
  const count = () => steam.audio.m_nSuppressVolumeOverlayRefCount;
  assert.equal(count(), 0);
  steam.main.BrowserWindow = window;
  steam.setVolume(0.5);
  h.advance(1000);
  steam.setVolume(0.6);
  h.advance(1000);
  assert.deepEqual([count(), steam.bar()], [0, null], 'Steam\'s bar is on the screen');
  h.advance(400);
  assert.equal(count(), 1);
  steam.setVolume(0.7);
  assert.ok(steam.bar());
});

test('the window is lost or rebuilt while running', () => {
  const { h, steam } = start();
  steam.setVolume(0.5);
  steam.main.BrowserWindow = fakeWindow();
  steam.setVolume(0.6);
  assert.deepEqual(seen(steam), ['volume', '60%']);
  assert.equal(steam.requests, 1);
  steam.main.BrowserWindow = undefined;
  steam.setVolume(0.7);
  assert.deepEqual([steam.audio.m_nSuppressVolumeOverlayRefCount, steam.requests], [0, 0], 'Steam shows the volume again');
  h.advance(5000);
  assert.equal(steam.audio.m_nSuppressVolumeOverlayRefCount, 0);
});

test('loaded while Steam\'s bar is on the screen: ours waits until it is gone', () => {
  const { h, steam, panel } = start(undefined, undefined, 100);
  steam.setVolume(0.5);
  assert.deepEqual([steam.audio.m_nSuppressVolumeOverlayRefCount, steam.bar()], [0, null]);
  assert.equal(titled(panel(), 'Steam shows its own volume bar'), undefined, 'only waiting');
  h.unmount();
  h.advance(1300);
  steam.setVolume(0.6);
  assert.deepEqual(seen(steam), ['volume', '60%']);
});

test('no output for a moment, or none yet at the start: the next one gets our bar', () => {
  const { h, steam } = start();
  const speakers = steam.unplug(1);
  steam.audio.m_VolumePressedSubscribable.Dispatch(true);
  assert.equal(steam.bar(), null);
  steam.plug(1, speakers);
  steam.setVolume(0.5);
  assert.deepEqual(seen(steam), ['volume', '50%']);
  h.window.deckyLevels.stop();
  const late = fakeSteam(), its = late.unplug(1), other = start(late);
  assert.equal(titled(other.panel(), 'Steam shows its own volume bar'), undefined);
  other.h.unmount();
  late.plug(1, its);
  late.setVolume(0.7);
  assert.deepEqual(seen(late), ['volume', '70%']);
});

test('a volume that cannot be read goes back to Steam', () => {
  const { steam } = start();
  steam.setVolume(undefined);
  assert.deepEqual([steam.audio.m_nSuppressVolumeOverlayRefCount, steam.bar()], [0, null]);
});

const PARTS = {
  'the audio object': [s => { delete s.audio.SuppressVolumeOverlay; }, 'volume'],
  'the volume buttons': [s => { delete s.audio.m_VolumePressedSubscribable; }, 'volume'],
  'the device list': [s => { delete s.audio.m_mapAudioDevices; }, 'volume'],
  'the output in use': [s => { delete s.audio.getActiveDeviceId; }, 'volume'],
  'the composition store': [s => { delete s.main.CompositionStateStore; }, 'volume'],
  'the main window': [s => { delete s.globals.SteamUIStore; }, 'volume'],
  'the pad layouts': [s => { delete s.globals.SteamClient.Input.RegisterForActiveConfigLoadedMessages; }, 'brightness'],
  'the brightness changes': [s => { delete s.globals.SteamClient.System.Display; }, 'brightness'],
  'SteamClient': [s => { delete s.globals.SteamClient; }, 'brightness'],
};
for (const [name, [take, lost]] of Object.entries(PARTS)) test(`without ${name} the rest works and the panel says what does not`, async () => {
  const steam = fakeSteam();
  take(steam);
  const { h, plugin, panel } = start(steam);
  panel();
  await settle();
  const tree = panel();
  h.unmount();
  assert.equal(!!titled(tree, 'The brightness bar is off'), lost === 'brightness');
  assert.equal(!!titled(tree, 'Steam shows its own volume bar'), lost === 'volume');
  assert.equal(!!titled(tree, 'The brightness bar does not show in games'), ['the composition store', 'the main window'].includes(name));
  assert.equal(steam.audio.m_nSuppressVolumeOverlayRefCount, lost === 'volume' ? 0 : 1);
  if (lost === 'volume' && name !== 'the main window') {
    steam.hold();
    steam.setBrightness(0.4);
    assert.deepEqual(seen(steam), ['brightness', '40%']);
  }
  plugin.onDismount();
  assert.equal(steam.audio.m_nSuppressVolumeOverlayRefCount, 0);
  assert.equal(steam.changes.handlers.length + steam.configs.handlers.length, 0);
});

for (const [name, lose] of Object.entries({
  'refuses the bar': s => { s.main.CompositionStateStore.AddMinimumCompositionStateRequest = () => { throw new Error('changed'); }; },
  'loses the part that shows it': s => { delete s.main.CompositionStateStore; },
})) test(`over a game Steam ${name} after the takeover: the volume goes back to Steam, brightness still shows in Steam`, () => {
  const { h, steam, plugin } = start();
  assert.equal(steam.audio.m_nSuppressVolumeOverlayRefCount, 1);
  lose(steam);
  steam.setVolume(0.3);
  assert.equal(seen(steam), null);
  assert.equal(steam.audio.m_nSuppressVolumeOverlayRefCount, 0);
  steam.hold();
  steam.setBrightness(0.4);
  assert.deepEqual(seen(steam), ['brightness', '40%']);
  h.advance(3000);
  assert.equal(steam.requests, 0);
  plugin.onDismount();
  assert.equal(steam.audio.m_nSuppressVolumeOverlayRefCount, 0);
});

test('without the lock screen or the device observer nothing else is lost', () => {
  const steam = fakeSteam();
  delete steam.globals.securitystore;
  delete steam.audio.m_mapAudioDevices.observe_;
  start(steam);
  steam.hold();
  steam.setBrightness(0.4);
  assert.deepEqual(seen(steam), ['brightness', '40%']);
  steam.plug(2, device('Buds', 0.2));
  steam.audio.active = 2;
  steam.setVolume(0.3);
  assert.deepEqual(seen(steam), ['volume', '30%']);
});

test('the percentage: in both bars, always as wide', async () => {
  const { steam } = start(fakeSteam(), backend({ show_percentage: true }));
  await settle();
  steam.setVolume(0.09);
  assert.equal(steam.bar().percent, '9%');
  const width = steam.bar().percentWidth;
  assert.ok(width);
  steam.hold();
  steam.setBrightness(1);
  assert.deepEqual([steam.bar().percent, steam.bar().percentWidth], ['100%', width]);
});

test('the output name can be hidden, in the preview at once', async () => {
  const steam = fakeSteam();
  steam.plug(2, device('Buds', 0.5));
  steam.audio.active = 2;
  const { h, panel } = await open(steam);
  const name = () => steam.describe(steam.elements().at(-1)).name;
  assert.equal(name(), 'Buds');
  find(panel(), 'ToggleField', 'Show output name').props.onChange(false);
  await settle();
  assert.equal(name(), null);
  h.unmount();
  steam.setVolume(0.6);
  assert.deepEqual([seen(steam), name()], [['volume', '60%'], null]);
});

/** The plugin with its panel open and the settings read. */
const open = async (steam, responses = backend()) => {
  const s = start(steam, responses);
  s.panel();
  await settle();
  s.calls = name => s.h.calls.filter(c => c.name === name).map(c => c.args);
  return s;
};
/** How a bar is drawn: fill, empty part, background, icon, corners, shadow, percentage. */
const colors = root => { const [row] = root.children, [, track, percent] = row.children;
  return [track.children[0].style.background, track.style.background, root.style.background, root.style.color, root.style.borderRadius,
    root.style.boxShadow, percent.style.display]; };

test('the look before the backend answers is the backend\'s default', () => {
  const source = fs.readFileSync(path.join(__dirname, '../backend/src/main.rs'), 'utf8');
  assert.deepEqual(JSON.parse(source.match(/fn defaults\(\) -> Value \{\s*json!\((\{[^}]*\})\)/)[1]), LOOK);
  const { h } = start();
  assert.equal(JSON.stringify(h.window.deckyLevels.look), JSON.stringify(LOOK));
});

test('the preview: both bars with the levels of now while the panel is open, none after', async () => {
  const { h, steam, panel, plugin, page } = await open();
  assert.deepEqual(steam.preview(), [['8px', 'brightness', '50%'], ['50px', 'volume', '40%']]);
  h.advance(60_000);
  assert.equal(steam.elements().length, 2, 'it stays');
  steam.setVolume(0);
  steam.setBrightness(0.7);
  assert.deepEqual(steam.preview(), [['8px', 'brightness', '70%'], ['50px', 'muted', '0%']], 'also without the shortcut');
  page.behind(true);
  assert.deepEqual([steam.elements().length, steam.requests], [0, 0], 'another tab of the menu');
  page.behind(false);
  assert.equal(steam.elements().length, 2);
  h.hide();
  panel();
  assert.deepEqual([steam.elements().length, steam.requests], [0, 0]);
  page.behind(true);
  page.behind(false);
  assert.equal(steam.elements().length, 0, 'the menu is closed');
  steam.setVolume(0.3);
  assert.deepEqual(seen(steam), ['volume', '30%'], 'one bar again');
  h.show();
  panel();
  assert.deepEqual(steam.preview(), [['8px', 'brightness', '70%'], ['50px', 'volume', '30%']], 'instead of the single bar');
  plugin.onDismount();
  assert.deepEqual([steam.elements().length, steam.requests, steam.listeners(), steam.audio.m_nSuppressVolumeOverlayRefCount], [0, 0, 0, 0]);
  page.behind(true);
  page.behind(false);
  all(panel()).find(n => n.props?.onClick && findText(n, 'Reload bars')).props.onClick();
  assert.deepEqual([steam.elements().length, steam.requests, steam.listeners()], [0, 0, 0], 'its page may stay open');
});

test('the preview follows the volume behind Steam\'s slider and a new output', async () => {
  const { steam } = await open();
  steam.audio.SuppressVolumeOverlay();
  steam.setVolume(0.9);
  assert.equal(steam.preview()[1][2], '90%');
  steam.audio.UnSuppressVolumeOverlay();
  const speakers = steam.unplug(1);
  assert.equal(steam.elements().length, 1, 'no output');
  steam.plug(1, speakers);
  assert.equal(steam.preview()[1][2], '90%');
});

test('without the takeover the preview leaves the volume to Steam', async () => {
  const steam = fakeSteam();
  delete steam.main.CompositionStateStore;
  await open(steam);
  assert.deepEqual(steam.preview(), [['8px', 'brightness', '50%']]);
});

test('the preview has no bar for a level nobody knows', async () => {
  const steam = fakeSteam();
  steam.unplug(1);
  delete steam.globals.SteamClient.System.Display;
  await open(steam);
  assert.equal(steam.elements().length, 0);
});

test('every part of the look goes to the backend, to the preview at once and to the next bar', async () => {
  const { h, steam, panel, calls } = await open();
  const toggle = label => find(panel(), 'ToggleField', label).props.onChange;
  toggle('Show percentage')(true);
  toggle('Shadow')(false);
  await settle();
  const slider = find(panel(), 'SliderField', 'Rounded corners');
  for (const px of [4, 8, 12]) slider.props.onChange(px);
  assert.equal(steam.elements()[0].style.borderRadius, '12px', 'before the backend has it');
  h.advance(300);
  await settle();
  assert.deepEqual(calls('set_setting'), [['show_percentage', true], ['shadow', false], ['corners', 12]]);
  const look = ['hsla(205, 100%, 55%, 1)', 'hsla(0, 0%, 0%, 1)', 'hsla(224, 14%, 16%, 1)', 'hsla(0, 0%, 100%, 1)', '12px', 'none', 'block'];
  assert.deepEqual(steam.elements().map(colors), [look, look]);
  h.unmount();
  steam.setVolume(0.5);
  assert.deepEqual(colors(steam.elements()[0]), look);
});

const picker = (shown, i) => find(shown[i], 'ColorPickerModal');
test('a color: the window starts from the one in use and only its OK changes it', async () => {
  const shown = [];
  const steam = fakeSteam();
  const s = start(steam, backend(), undefined, { showModal: element => shown.push(element) });
  s.panel();
  await settle();
  for (const [i, [label, name]] of [['Fill', 'fill'], ['Empty part', 'track'], ['Background', 'background'], ['Icon and text', 'icon']].entries()) {
    find(s.panel(), 'Field', label).props.onActivate();
    const { props } = picker(shown, i);
    assert.deepEqual([props.title, props.defaultH, props.defaultS, props.defaultL, props.defaultA], [label, ...LOOK[name]]);
    assert.equal(s.h.calls.filter(c => c.name === 'set_setting').length, i, 'nothing yet');
    props.onConfirm(`hsla(${i}, 20%, 30%, 0.${i + 1})`);
    await settle();
    assert.deepEqual(s.h.calls.filter(c => c.name === 'set_setting').at(-1).args, [name, [i, 20, 30, (i + 1) / 10]]);
  }
  picker(shown, 0).props.onConfirm('hsla(5, 20%, 30%, 1.3877787807814457e-16)');
  await settle();
  assert.deepEqual(s.h.calls.at(-1).args, ['fill', [5, 20, 30, 1.3877787807814457e-16]]);
  picker(shown, 0).props.onConfirm('hsla(0, 20%, 30%, 0.1)');
  await settle();
  s.panel();
  assert.deepEqual(colors(steam.elements()[1]).slice(0, 4),
    ['hsla(0, 20%, 30%, 0.1)', 'hsla(1, 20%, 30%, 0.2)', 'hsla(2, 20%, 30%, 0.3)', 'hsla(3, 20%, 30%, 0.4)']);
});

test('reset asks first, then the default look is back', async () => {
  const shown = [], steam = fakeSteam();
  const s = start(steam, backend({ corners: 16, shadow: false }), undefined, { showModal: element => shown.push(element) });
  s.panel();
  await settle();
  assert.equal(steam.elements()[0].style.borderRadius, '16px');
  findText(s.panel(), 'Reset to defaults').props.onClick();
  assert.equal(s.h.calls.filter(c => c.name === 'reset_settings').length, 0);
  shown[0].props.onOK();
  await settle();
  assert.deepEqual([steam.elements()[0].style.borderRadius, steam.elements()[0].style.boxShadow], ['0px', '0 0 10px #00000080']);
  assert.equal(s.h.toasts.length, 1);
});

test('reload builds the bars anew, with the preview, and says when they work', async () => {
  const { h, steam, panel } = await open();
  const old = steam.elements()[0];
  const button = () => all(panel()).find(n => n.props?.onClick && (findText(n, 'Reload bars') || findText(n, 'Reloading…')));
  button().props.onClick();
  assert.equal(button().props.disabled, true);
  steam.setVolume(0.8);
  assert.equal(steam.elements().length, 0, 'Steam\'s own bar may be there');
  h.advance(1400);
  await settle();
  assert.equal(button().props.disabled, false);
  assert.notEqual(steam.elements()[0], old);
  assert.deepEqual(steam.preview(), [['8px', 'brightness', '50%'], ['50px', 'volume', '80%']]);
  assert.equal(h.toasts.length, 1);
  assert.deepEqual([steam.audio.m_nSuppressVolumeOverlayRefCount, steam.requests, steam.changes.handlers.length, steam.configs.handlers.length], [1, 2, 1, 1]);
  delete steam.audio.SuppressVolumeOverlay;
  button().props.onClick();
  h.advance(1400);
  await settle();
  assert.ok(titled(panel(), 'Steam shows its own volume bar'));
  assert.equal(h.toasts.length, 1, 'no good news');
});

test('a dead backend: the bars work, the panel says so, offers the update and Try again; a refused change says why', async () => {
  const answers = { ...backend(), get_state: { ok: false, error: 'No answer' }, set_setting: { ok: false, error: 'No space left' } };
  const { h, steam, panel } = await open(fakeSteam(), answers);
  assert.equal(steam.elements().length, 2);
  let tree = panel();
  assert.ok(findText(tree, 'Settings unavailable'));
  assert.ok(findText(tree, 'Check for updates'));
  answers.get_state = ok();
  findText(tree, 'Try again').props.onClick();
  await settle();
  tree = panel();
  assert.equal(findText(tree, 'Check for updates'), undefined);
  const row = () => find(panel(), 'ToggleField', 'Shadow');
  assert.equal(row().props.checked, true);
  row().props.onChange(false);
  panel();  // the switch in its new place while the change runs
  await settle();
  assert.equal(row().props.checked, true);
  assert.ok(findText(row(), 'No space left'));
  assert.equal(steam.elements()[0].style.boxShadow, '0 0 10px #00000080', 'the preview goes back too');
  assert.equal(h.toasts.length, 1);
});

test('About: opens, goes back, and downloads from the channel in use', async () => {
  const newer = { ok: true, current_version: '0.1.0', latest_version: '1.0.0', update_available: true, download_available: true };
  const { h, panel, calls } = await open(fakeSteam(), { ...backend(), updates_check: newer, updates_download: { ok: false, error: 'The disk is full.' } });
  find(panel(), 'Field', 'About').props.onActivate();
  await settle();
  const press = text => all(panel()).find(n => n.props?.onClick && findText(n, text)).props.onClick();
  press('Update to 1.0.0');
  await settle();
  assert.deepEqual([calls('updates_check')[0], calls('updates_download')[0]], [['stable'], ['1.0.0', 'stable']]);
  assert.ok(findText(panel(), 'The disk is full.'));
  press('Decky Levels');
  assert.ok(find(panel(), 'SliderField', 'Rounded corners'));
  assert.equal(h.toasts.length, 0);
});

test('after the color window the same row has the focus, and nothing takes it after another window', async () => {
  const s = start(fakeSteam(), backend(), undefined, { showModal() {} });
  s.panel();
  await settle();
  find(s.panel(), 'Field', 'Background').props.onActivate();
  s.h.remount(s.plugin.content.props);
  assert.deepEqual(s.focused, ['Background']);
  findText(s.panel(), 'Reset to defaults').props.onClick();
  s.h.remount(s.plugin.content.props);
  assert.deepEqual(s.focused, ['Background']);
});

test('every control says why its change was refused', async () => {
  const { h, panel } = await open(fakeSteam(), { ...backend(), set_setting: name => ({ ok: false, error: `No ${name}` }) });
  const change = { show_percentage: ['ToggleField', 'Show percentage', true], show_output: ['ToggleField', 'Show output name', false],
    shadow: ['ToggleField', 'Shadow', false], corners: ['SliderField', 'Rounded corners', 4] };
  for (const [name, [type, label, value]] of Object.entries(change)) {
    find(panel(), type, label).props.onChange(value);
    panel();
    h.advance(300);
    await settle();
    assert.ok(findText(find(panel(), type, label), `No ${name}`), name);
  }
});

test('unloading ends the daily check and drops what was not sent', async () => {
  const { h, panel, plugin, calls } = await open();
  find(panel(), 'SliderField', 'Rounded corners').props.onChange(8);
  plugin.onDismount();
  h.unmount();
  h.advance(60_000);
  assert.equal(calls('set_setting').length, 0);
  assert.deepEqual([...h.intervals, ...h.timers].filter(t => !t.done).length, 0);
});

test('a backend that never answers ends the spinner', () => {
  const { h, panel } = start(fakeSteam(), { ...backend(), get_state: () => new Promise(() => {}) });
  panel();
  assert.ok(find(panel(), 'Spinner'));
  h.advance(10_000);
  assert.ok(findText(panel(), 'Settings unavailable'));
});
