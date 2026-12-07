'use strict';

// Ribbon icons and sidebar tabs and buttons and menu items you never use gather dust, and so do plugins whose commands and icons you never use.
const INTERFACE_AREAS = {
  ribbon: { name: 'Ribbon icons', selector: '.side-dock-ribbon-action[aria-label]' },
  tabs: { name: 'Sidebar tabs', selector: '.mod-sidedock .workspace-tab-header[aria-label]' },
  buttons: { name: 'Buttons above notes and in panes', selector: ':is(.view-action, .nav-action-button)[aria-label]' },
  status: { name: 'Status bar items', selector: '.status-bar-item[aria-label]' },
  menus: { name: 'Menu items', selector: '.menu-item[data-dusty-ui]' }
};
// The status bar is off at first as its labels often say a state, like a sync's, rather than what an item is.
const INTERFACE_SETTINGS = { on: true, dustAfterDays: 60, areas: { ribbon: true, tabs: true, buttons: true, status: false, menus: true } };
const SPECKS = [
  'background-image: radial-gradient(circle, rgba(130, 100, 55, 0.7) 0.8px, transparent 1.3px), radial-gradient(circle, rgba(130, 100, 55, 0.55) 0.6px, transparent 1.1px), radial-gradient(circle, rgba(150, 120, 70, 0.6) 1px, transparent 1.5px)',
  'background-size: 11px 7px, 13px 9px, 17px 11px',
  'background-position: 2px 1px, 7px 4px, 3px 6px'
].join('; ');
// How much of an element's own colour each level of dust keeps, and how thick its specks are.
const INTERFACE_LEVELS = { 1: { keep: 75, specks: 0.35 }, 2: { keep: 55, specks: 0.6 }, 3: { keep: 40, specks: 0.9 } };
// As long as styles.css takes to blow the dust off.
const INTERFACE_BLOW_MS = 900;

// A string as CSS writes it between double quotes.
function cssString(text) {
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\a ')}"`;
}

// The key an element's use is kept by: its menu item's title or its label.
function interfaceKey(el) {
  if (el.dataset?.dustyUi) return el.dataset.dustyUi;

  const label = el.getAttribute?.('aria-label');
  return label ? `label:${label}` : null;
}

// The selector for the elements with the key, or null for a command's, which isn't an element.
function interfaceSelector(key) {
  if (key.startsWith('label:')) return `[aria-label=${cssString(key.slice(6))}]`;
  if (key.startsWith('menu:')) return `[data-dusty-ui=${cssString(key)}]`;
  return null;
}

class InterfaceDust {
  // Its data is when Dusty started watching and when each key was last used and the keys kept clean and its settings.
  constructor(app, data, { save, dustLevel }) {
    this.app = app;
    this.data = { since: Date.now(), used: {}, keptClean: [], ...data };
    this.data.settings = { ...INTERFACE_SETTINGS, ...data?.settings, areas: { ...INTERFACE_SETTINGS.areas, ...data?.settings?.areas } };
    this.save = save;
    this.dustLevel = dustLevel;
  }

  get settings() { return this.data.settings; }

  levelOf(key, now = Date.now()) {
    if (this.data.keptClean.includes(key)) return 0;

    return this.dustLevel(this.data.used[key] ?? this.data.since, now, this.settings.dustAfterDays);
  }

  // The areas dust is on, by their selectors.
  areas() {
    if (!this.settings.on) return [];

    return Object.entries(INTERFACE_AREAS).filter(([area]) => this.settings.areas[area]).map(([area, { selector }]) => ({ area, selector }));
  }

  // The stylesheet dusting each element never used by how long Dusty has watched and the rest by when they were last used.
  css(now = Date.now()) {
    const areas = this.areas();
    if (!areas.length) return '';

    const all = `:is(${areas.map(({ selector }) => selector).join(', ')})`;
    const known = [...new Set([...Object.keys(this.data.used), ...this.data.keptClean])].map(interfaceSelector).filter(Boolean);
    const byLevel = { 1: [], 2: [], 3: [] };
    const unused = this.dustLevel(this.data.since, now, this.settings.dustAfterDays);
    if (unused) byLevel[unused].push(known.length ? `${all}:not(${known.join(', ')})` : all);
    for (const key of Object.keys(this.data.used)) {
      const level = this.levelOf(key, now);
      const selector = interfaceSelector(key);
      if (level && selector) byLevel[level].push(`${all}${selector}`);
    }
    return Object.entries(byLevel).filter(([, selectors]) => selectors.length).map(([level, selectors]) => {
      const { keep, specks } = INTERFACE_LEVELS[level];
      const list = selectors.join(',\n');
      return `${list} { position: relative; color: color-mix(in srgb, currentColor ${keep}%, #b0893f); }\n`
        + `${selectors.map((selector) => `${selector}::after`).join(',\n')} { content: ""; position: absolute; inset: 0; pointer-events: none; border-radius: inherit; ${SPECKS}; opacity: ${specks}; }\n`;
    }).join('');
  }

  // The interface element clicked, which is used now and blows its dust off if it had any.
  clicked(target) {
    const areas = this.areas();
    const el = areas.length ? target.closest?.(areas.map(({ selector }) => selector).join(', ')) : null;
    const key = el && interfaceKey(el);
    if (key) this.use(key, el);
  }

  use(key, el) {
    const dusty = this.levelOf(key) > 0;
    this.data.used[key] = Date.now();
    this.save();
    if (dusty && el) this.blowOff(el);
    this.draw?.();
  }

  blowOff(el) {
    el.classList.add('dusty-ui-blowing');
    window.setTimeout(() => el.classList.remove('dusty-ui-blowing'), INTERFACE_BLOW_MS);
  }

  keepClean(key) {
    if (!this.data.keptClean.includes(key)) this.data.keptClean.push(key);
    this.save();
    this.draw?.();
  }

  undoKeepClean(key) {
    this.data.keptClean = this.data.keptClean.filter((kept) => kept !== key);
    this.save();
    this.draw?.();
  }

  // The dusty elements on screen now and menu items last used long ago, the dustiest first, as { key, name, area, days, level }.
  dustyElements(root, now = Date.now()) {
    const found = new Map();
    for (const { area, selector } of this.areas()) {
      for (const el of root.querySelectorAll(selector)) {
        const key = interfaceKey(el);
        if (key && !found.has(key)) found.set(key, area);
      }
    }
    if (this.settings.areas.menus) Object.keys(this.data.used).filter((key) => key.startsWith('menu:')).forEach((key) => found.set(key, 'menus'));
    return [...found].map(([key, area]) => ({ key, area, name: key.replace(/^(label|menu):/, ''), level: this.levelOf(key, now), days: this.daysSince(key, now) }))
      .filter(({ level }) => level)
      .sort((a, b) => b.days - a.days);
  }

  daysSince(key, now = Date.now()) {
    return Math.floor((now - (this.data.used[key] ?? this.data.since)) / (24 * 60 * 60 * 1000));
  }

  // Running plugins whose commands and ribbon icons have gone unused, leaving out those with neither as they work untouched.
  dustyPlugins(now = Date.now()) {
    if (!this.settings.on) return [];

    const { plugins, commands, workspace } = this.app;
    const ribbon = workspace.leftRibbon?.items ?? [];
    return Object.keys(plugins.plugins ?? {}).filter((id) => id !== 'dusty' && plugins.manifests?.[id]).map((id) => {
      const keys = [
        ...Object.keys(commands.commands ?? {}).filter((command) => command.startsWith(`${id}:`)).map((command) => `command:${command}`),
        ...ribbon.filter((item) => item.id?.startsWith(`${id}:`)).map((item) => `label:${item.title}`)
      ];
      const last = Math.max(this.data.since, ...keys.map((key) => this.data.used[key] ?? 0));
      return { id, name: plugins.manifests[id].name, keys, days: Math.floor((now - last) / (24 * 60 * 60 * 1000)), level: this.dustLevel(last, now, this.settings.dustAfterDays) };
    }).filter(({ keys, level }) => keys.length && level).sort((a, b) => b.days - a.days);
  }

  // Watching the plugin's window for clicks and commands and menus and drawing the dust, until the plugin unloads.
  start(plugin) {
    const style = document.head.createEl('style', { attr: { id: 'dusty-interface' } });
    this.draw = () => { style.textContent = this.css(); };
    plugin.register(() => style.remove());
    plugin.registerDomEvent(document, 'click', (event) => this.clicked(event.target), { capture: true });
    this.watchCommands(plugin);
    this.watchMenus(plugin);
    plugin.registerEvent(this.app.workspace.on('layout-change', () => this.useOpenTabs()));
    plugin.registerInterval(window.setInterval(() => this.draw(), 60 * 60 * 1000));
    this.app.workspace.onLayoutReady(() => this.useOpenTabs());
    this.draw();
  }

  // Each command run from the palette or a hotkey or another plugin is used.
  watchCommands(plugin) {
    const commands = this.app.commands;
    const run = commands.executeCommand;
    if (typeof run !== 'function') return;

    const interfaceDust = this;
    commands.executeCommand = function (command, ...rest) {
      if (command?.id && interfaceDust.settings.on) interfaceDust.use(`command:${command.id}`);
      return run.call(this, command, ...rest);
    };
    plugin.register(() => { commands.executeCommand = run; });
  }

  // Menu items have no label so each menu's are given their title as it opens.
  watchMenus(plugin) {
    const observer = new MutationObserver((records) => records.forEach(({ addedNodes }) => addedNodes.forEach((node) => {
      if (!node.classList?.contains('menu')) return;
      node.querySelectorAll('.menu-item').forEach((item) => {
        const title = item.querySelector('.menu-item-title')?.textContent;
        if (title) item.dataset.dustyUi = `menu:${title}`;
      });
    })));
    observer.observe(document.body, { childList: true });
    plugin.register(() => observer.disconnect());
  }

  // A sidebar tab that's open is in use even if it was never clicked, like Files.
  useOpenTabs() {
    if (!this.settings.on || !this.settings.areas.tabs) return;

    let used = false;
    for (const el of document.querySelectorAll('.mod-sidedock .workspace-tab-header.is-active[aria-label]')) {
      this.data.used[interfaceKey(el)] = Date.now();
      used = true;
    }
    if (used) this.save();
    this.draw?.();
  }
}
