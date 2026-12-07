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

// The built plugin, which npm run build makes.
const Dusty = require('../main');
const { Setting, Notice } = require('./obsidian');

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();

// A vault of notes by path with their text and the days since each changed, and the files in .obsidian.
async function fakeDusty(notes, { data, files = {}, plugins = {} } = {}) {
  const vaultFiles = Object.entries(notes).map(([file, { days = 0 }]) => ({
    path: file, basename: path.basename(file, '.md'), extension: 'md', stat: { mtime: NOW - days * DAY, ctime: NOW - days * DAY }
  }));
  const ready = [];
  const opened = [];
  const app = {
    plugins: { plugins },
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
  assert.deepEqual(Object.keys(dusty.saved), ['tasks']);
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
  assert.equal(Dusty.springCleanSummary(2, 1), '2 dusty notes and 1 dusty task, the dustiest first.');
  assert.equal(Dusty.springCleanSummary(0, 0), 'Nothing is dusty. Your vault is spotless.');
});

test("shows each part's settings under its name in Dusty's tab", async () => {
  const { dusty } = await fakeDusty({});
  const shown = [];
  dusty.settingSections.forEach(({ name, tab }) => { tab.display = function () { shown.push([name, this.containerEl.id]); }; });
  let made = 0;
  const containerEl = { empty() {}, createDiv: () => ({ id: ++made }) };
  Setting.made.length = 0;
  Object.assign(dusty.settingTabs[0], { containerEl }).display();
  assert.deepEqual(Setting.made.map(({ name }) => name), ['Dusty Notes', 'Dusty Tasks']);
  assert.deepEqual(shown, [['Dusty Notes', 1], ['Dusty Tasks', 2]]);
  assert.equal(Notice.messages.length, 0);
});
