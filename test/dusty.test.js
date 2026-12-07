'use strict';

const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const { test } = require('node:test');

// Dusty requires 'obsidian' and its tasks part CodeMirror which only Obsidian provides so they're given stubs instead.
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'obsidian') return path.join(__dirname, 'obsidian.js');
  if (request.startsWith('@codemirror/')) return path.join(__dirname, 'codemirror.js');
  return resolve.call(this, request, ...rest);
};
globalThis.window = { setInterval: () => 0, setTimeout: () => 0 };
// The stylesheet interface dust draws into, and a page with no elements on it.
const style = { textContent: '', remove() {} };
globalThis.document = { head: { createEl: () => style }, body: {}, querySelectorAll: () => [] };
globalThis.MutationObserver = class { observe() {} disconnect() {} };

// The built plugin, which npm run build makes.
const Dusty = require('../main');
const { Setting, Notice } = require('./obsidian');

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();

// A vault of notes by path with their text and the days since each changed, and the files in .obsidian.
async function fakeDusty(notes, { data, files = {}, plugins = {}, enabled = [], commands = {}, ribbon = [] } = {}) {
  const vaultFiles = Object.entries(notes).map(([file, { days = 0 }]) => ({
    path: file, basename: path.basename(file, '.md'), extension: 'md', stat: { mtime: NOW - days * DAY, ctime: NOW - days * DAY }
  }));
  const ready = [];
  const opened = [];
  const app = {
    plugins: { plugins: { ...plugins, ...Object.fromEntries(enabled.map((id) => [id, {}])) }, manifests: Object.fromEntries(enabled.map((id) => [id, { id, name: id.toUpperCase() }])) },
    commands: { commands, executeCommand: (command) => command.id },
    vault: {
      configDir: '.obsidian',
      on() {},
      getMarkdownFiles: () => vaultFiles,
      cachedRead: async (file) => notes[file.path].text ?? '',
      adapter: { exists: async (file) => file in files, read: async (file) => files[file] }
    },
    metadataCache: {
      on() {},
      getFileCache: (file) => ({ listItems: (notes[file.path].text ?? '').split('\n').filter((line) => line.includes('- [')).map(() => ({ task: ' ' })) })
    },
    workspace: {
      on() {},
      onLayoutReady: (fn) => ready.push(fn),
      leftRibbon: { items: ribbon },
      getLeavesOfType: (type) => (type === 'markdown' || type === 'dusty-spring-clean' ? [] : [{ view: { fileItems: {} } }]),
      getLeaf: () => ({ openFile: async (file, state) => opened.push([file.path, state?.eState?.line]) })
    }
  };
  const dusty = new Dusty(app, { id: 'dusty', dir: '.obsidian/plugins/dusty' });
  dusty.data = data;
  dusty.load();
  await dusty.loading;
  await Promise.all(Object.values(dusty.parts).map((part) => part.loading));
  await Promise.all(ready.map((fn) => fn()));
  return { dusty, opened };
}

test('runs Dusty Notes and Dusty Tasks inside it with their commands and their data under their keys', async () => {
  const { dusty } = await fakeDusty({ 'Home.md': { text: '- [ ] Fix the gate' } });
  assert.deepEqual(dusty.commands.map(({ id }) => id).sort(), ['spring-clean']);
  assert.deepEqual(dusty.parts.notes.commands.map(({ id }) => id), ['open-dusty-note', 'list-dusty-notes', 'mark-reviewed']);
  assert.deepEqual(dusty.parts.tasks.commands.map(({ id }) => id), ['list-dusty-tasks']);
  assert.equal(dusty.parts.notes.manifest.id, 'dusty');
  assert.deepEqual(Object.keys(dusty.saved).sort(), ['interface', 'tasks']);
  assert.deepEqual(Object.keys(dusty.saved.tasks.seen), ['fix the gate']);
  assert.deepEqual(dusty.ribbon.map(({ title }) => title), ['Spring clean']);
});

test("takes what Dusty Notes and Dusty Tasks saved on their own the first time it runs, and not after", async () => {
  const files = {
    '.obsidian/plugins/dusty-notes/data.json': JSON.stringify({ settings: { dustAfterDays: 10 }, opened: { 'Home.md': NOW } }),
    '.obsidian/plugins/dusty-tasks/data.json': JSON.stringify({ settings: { dustAfterDays: 7 }, seen: { 'fix the gate': NOW - 20 * DAY }, seeded: true })
  };
  const { dusty } = await fakeDusty({ 'Home.md': { days: 60, text: '- [ ] Fix the gate' } }, { files });
  assert.equal(dusty.parts.notes.settings.dustAfterDays, 10);
  assert.equal(dusty.parts.notes.levelOf(dusty.app.vault.getMarkdownFiles()[0]), 0);
  assert.equal(dusty.parts.tasks.settings.dustAfterDays, 7);
  assert.equal(dusty.saved.tasks.seen['fix the gate'], NOW - 20 * DAY);

  const { dusty: later } = await fakeDusty({ 'Home.md': { text: '' } }, { files, data: { notes: { settings: { dustAfterDays: 45 } } } });
  assert.equal(later.parts.notes.settings.dustAfterDays, 45);
});

test('makes Dusty Notes and Dusty Tasks running on their own step aside', async () => {
  const stepped = [];
  const plugins = { 'dusty-notes': { stepAside: () => stepped.push('notes') }, 'dusty-tasks': { stepAside: () => stepped.push('tasks') } };
  await fakeDusty({}, { plugins });
  assert.deepEqual(stepped, ['notes', 'tasks']);
});

test('spring clean lists dusty notes and dusty tasks the dustiest first and opens each where it is', async () => {
  const { dusty, opened } = await fakeDusty({
    'Old.md': { days: 200 },
    'Older.md': { days: 400 },
    'Fresh.md': { days: 1 },
    'House.md': { days: 1, text: '# House\n- [ ] Fix the gate\n- [ ] Buy a kettle' }
  }, { data: { tasks: { seen: { 'fix the gate': NOW - 50 * DAY, 'buy a kettle': NOW - DAY }, seeded: true } } });
  const { notes, tasks } = await dusty.springClean();
  assert.deepEqual(notes.map(({ file, days, level }) => [file.path, days, level]), [['Older.md', 400, 3], ['Old.md', 200, 3]]);
  assert.deepEqual(tasks.map(({ task, file, days, level }) => [task.text, file.path, days, level]), [['Fix the gate', 'House.md', 50, 2]]);
  assert.equal(Dusty.springCleanSummary({ note: 2, task: 1, button: 0 }), '2 dusty notes and 1 dusty task. The dustiest are first.');
  assert.equal(Dusty.springCleanSummary({ note: 0, task: 0 }), 'Nothing is dusty. Your vault is spotless.');
});

test("shows each part's settings under its name in Dusty's tab", async () => {
  const { dusty } = await fakeDusty({});
  const shown = [];
  dusty.settingSections.forEach(({ name, tab }) => { tab.display = function () { shown.push([name, this.containerEl.id]); }; });
  let made = 0;
  const containerEl = { empty() {}, createDiv: () => ({ id: ++made }) };
  Setting.made.length = 0;
  Object.assign(dusty.settingTabs[0], { containerEl }).display();
  assert.deepEqual(Setting.made.filter(({ heading }) => heading).map(({ name }) => name), ['Interface', 'Dusty Notes', 'Dusty Tasks']);
  assert.deepEqual(shown, [['Dusty Notes', 1], ['Dusty Tasks', 2]]);
  assert.equal(Notice.messages.length, 0);
});

// An element with the attributes that's inside whatever's asked for, as a click's target.
function fakeElement(attributes) {
  const classes = new Set();
  return { dataset: {}, getAttribute: (name) => attributes[name] ?? null, closest() { return this; }, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), has: (c) => classes.has(c) } };
}

test("dusts the interface by how long it's gone unused, counting from when Dusty started for what's never used", async () => {
  const { dusty } = await fakeDusty({}, { data: { interface: { since: NOW - 70 * DAY, used: { 'label:Open graph view': NOW - 400 * DAY, 'label:Search': NOW - DAY } } } });
  const css = style.textContent;
  assert.match(css, /:not\(\[aria-label="Open graph view"\], \[aria-label="Search"\]\) \{ position: relative; color: color-mix\(in srgb, currentColor 75%/);
  assert.match(css, /\[aria-label="Open graph view"\] \{ position: relative; color: color-mix\(in srgb, currentColor 40%/);
  assert.doesNotMatch(css, /\[aria-label="Search"\] \{/);

  dusty.interface.keepClean('label:Open graph view');
  assert.doesNotMatch(style.textContent, /\[aria-label="Open graph view"\] \{/);
  dusty.interface.settings.on = false;
  await dusty.saveSettings();
  assert.equal(style.textContent, '');
});

test("nothing's dusty until Dusty has watched for as long as it waits, and only the areas that are on", async () => {
  const { dusty } = await fakeDusty({}, { data: { interface: { since: NOW - 10 * DAY } } });
  assert.equal(style.textContent, '');
  dusty.interface.data.since = NOW - 400 * DAY;
  Object.keys(dusty.interface.settings.areas).forEach((area) => { dusty.interface.settings.areas[area] = area === 'ribbon'; });
  dusty.interface.draw();
  assert.match(style.textContent, /^:is\(\.side-dock-ribbon-action\[aria-label\]\) \{/);
});

test('clicking a dusty button cleans it and blows its dust off, and a clean one just counts as used', async () => {
  const { dusty } = await fakeDusty({}, { data: { interface: { since: NOW - 100 * DAY } } });
  const graph = fakeElement({ 'aria-label': 'Open graph view' });
  dusty.domEvents.find(([type]) => type === 'click')[1]({ target: graph });
  assert.ok(graph.classList.has('dusty-ui-blowing'));
  assert.equal(dusty.interface.levelOf('label:Open graph view'), 0);
  assert.ok(dusty.saved.interface.used['label:Open graph view'] >= NOW);

  const again = fakeElement({ 'aria-label': 'Open graph view' });
  dusty.interface.clicked(again);
  assert.equal(again.classList.has('dusty-ui-blowing'), false);
});

test("lists plugins whose commands and icons you haven't used, but not plugins with neither or Dusty", async () => {
  const commands = { 'calendar:open': { id: 'calendar:open' }, 'kanban:create': { id: 'kanban:create' }, 'dusty:spring-clean': { id: 'dusty:spring-clean' } };
  const { dusty } = await fakeDusty({}, {
    enabled: ['calendar', 'kanban', 'quiet', 'dusty'], commands, ribbon: [{ id: 'kanban:Create board', title: 'Create board' }],
    data: { interface: { since: NOW - 100 * DAY, used: { 'label:Create board': NOW - DAY } } }
  });
  assert.deepEqual(dusty.interface.dustyPlugins().map(({ name, days, level }) => [name, days, level]), [['CALENDAR', 100, 1]]);

  dusty.app.commands.executeCommand(commands['calendar:open']);
  assert.deepEqual(dusty.interface.dustyPlugins(), []);
  dusty.cleanups.forEach((cleanup) => cleanup());
  assert.equal(dusty.app.commands.executeCommand(commands['calendar:open']), 'calendar:open');
});

test("spring clean lists dusty interface elements on screen and menu items used long ago, and keeps one clean", async () => {
  const { dusty } = await fakeDusty({}, { data: { interface: { since: NOW - 100 * DAY, used: { 'menu:Make a copy': NOW - 400 * DAY, 'menu:Rename': NOW } } } });
  const root = { querySelectorAll: (selector) => (selector.startsWith('.side-dock') ? [fakeElement({ 'aria-label': 'Open graph view' })] : []) };
  const { elements } = await dusty.springClean(root);
  assert.deepEqual(elements.map(({ name, area, days, level }) => [name, area, days, level]), [['Make a copy', 'menus', 400, 3], ['Open graph view', 'ribbon', 100, 1]]);

  dusty.interface.keepClean('menu:Make a copy');
  assert.deepEqual((await dusty.springClean(root)).elements.map(({ name }) => name), ['Open graph view']);
});
