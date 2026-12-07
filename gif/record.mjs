// Records a part's GIF into its folder from a throwaway Obsidian playing gif/<part>/take.mjs on gif/<part>/vault.
// Needs macOS with Obsidian and gifsicle and a Python with Pillow, or PYTHON naming one. Run it with: npm run gif notes
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HERE = import.meta.dirname;
const ROOT = path.resolve(HERE, '..');
const OBSIDIAN = '/Applications/Obsidian.app/Contents/MacOS/Obsidian';
const PORT = 9472;
// Each frame is 40 ms of the take played 5 times slower so every screenshot lands on time.
const STEP = 40;
const SLOW = 5;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Talks to Obsidian's window over the Chrome DevTools protocol.
class DevTools {
  static async connect() {
    const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    const devtools = new DevTools(new WebSocket(pages.find((page) => page.url.startsWith('app://obsidian.md/index.html')).webSocketDebuggerUrl));
    await new Promise((resolve) => devtools.socket.addEventListener('open', resolve));
    return devtools;
  }

  constructor(socket) {
    this.socket = socket;
    this.ids = 0;
    this.waiting = new Map();
    socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (message.id) this.waiting.get(message.id)?.(message.result);
    });
  }

  send(method, params = {}) {
    return new Promise((resolve) => {
      const id = ++this.ids;
      this.waiting.set(id, resolve);
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description);
    return result.result.value;
  }
}

// The take as the pointer's place and a press, release or key at each 40 ms step, planned before it's played.
class Take {
  constructor(devtools) {
    this.devtools = devtools;
    this.steps = [];
    this.at = [560, 300];
  }

  hold(ms) {
    for (let i = 0; i < ms / STEP; i++) this.steps.push({ x: this.at[0], y: this.at[1] });
  }

  // Eases in and out to the point.
  move(to, ms) {
    const n = Math.round(ms / STEP);
    const from = this.at;
    for (let i = 1; i <= n; i++) {
      const eased = ease(i / n);
      this.at = [from[0] + (to[0] - from[0]) * eased, from[1] + (to[1] - from[1]) * eased];
      this.steps.push({ x: this.at[0], y: this.at[1] });
    }
  }

  click() {
    this.steps.push({ x: this.at[0], y: this.at[1], press: true }, { x: this.at[0], y: this.at[1], release: true });
  }

  type(text, ms = 80) {
    for (const key of text) {
      this.steps.push({ x: this.at[0], y: this.at[1], key });
      this.hold(ms);
    }
  }

  // The point the expression returns for the element it finds, as [x, y], from Obsidian as it is before the take.
  point(expression) {
    return this.devtools.evaluate(expression);
  }
}

function ease(k) {
  if (k < 0.5) return 2 * k * k;

  return 1 - (-2 * k + 2) ** 2 / 2;
}

function dispatchInput(devtools, step) {
  if (step.key) {
    return devtools.send('Input.dispatchKeyEvent', { type: 'keyDown', key: step.key, text: step.key })
      .then(() => devtools.send('Input.dispatchKeyEvent', { type: 'keyUp', key: step.key }));
  }
  if (step.press) return devtools.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: step.x, y: step.y, button: 'left', clickCount: 1 });
  if (step.release) return devtools.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: step.x, y: step.y, button: 'left', clickCount: 1 });

  return devtools.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: step.x, y: step.y });
}

// The part's folder from parts.json or its NOTES_DIR or TASKS_DIR as bin/build.mjs finds it.
function partDir(part) {
  const parts = JSON.parse(fs.readFileSync(path.join(ROOT, 'parts.json'), 'utf8'));
  if (!parts[part]) throw new Error(`Name a part from parts.json: ${Object.keys(parts).join(' or ')}`);

  return path.resolve(ROOT, process.env[`${part.toUpperCase()}_DIR`] ?? parts[part].dir);
}

// A copy of the demo vault with the part's plugin as it is in its folder and on.
function buildVault(dir, plugin, demo) {
  fs.cpSync(path.join(HERE, demo.part, 'vault'), dir, { recursive: true });
  const { id } = JSON.parse(fs.readFileSync(path.join(plugin, 'manifest.json'), 'utf8'));
  const installed = path.join(dir, '.obsidian/plugins', id);
  fs.mkdirSync(installed, { recursive: true });
  for (const file of ['main.js', 'manifest.json', 'styles.css']) fs.copyFileSync(path.join(plugin, file), path.join(installed, file));
  fs.writeFileSync(path.join(dir, '.obsidian/community-plugins.json'), JSON.stringify([id]));
  demo.prepare(dir, installed);
  return id;
}

// Obsidian on its own profile and the vault with its DevTools on PORT.
async function launchObsidian(profile, vault) {
  fs.writeFileSync(path.join(profile, 'obsidian.json'), JSON.stringify({ vaults: { dustydemo: { path: vault, ts: 0, open: true } } }));
  // Keeps rendering at full speed behind other windows.
  const awake = ['--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'];
  const obsidian = spawn(OBSIDIAN, [`--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, ...awake], { stdio: 'ignore' });
  for (let tries = 0; tries < 60; tries++) {
    try {
      return { obsidian, devtools: await DevTools.connect() };
    } catch {
      await sleep(1000);
    }
  }
  throw new Error('Obsidian never opened its DevTools');
}

// Trusts the vault and opens the demo's notes once with the plugin off so they open quickly in the take without touching
// its dust, and then turns it on. The cursor goes to the last line so live preview draws the lines above it and the editor lets go of focus so it doesn't blink.
function readyObsidian(devtools, id, demo) {
  return devtools.evaluate(`
    while (!window.app?.workspace?.layoutReady) await new Promise((r) => setTimeout(r, 200));
    document.querySelectorAll('.modal-close-button').forEach((button) => button.click());
    if (!app.plugins.isEnabled()) await app.plugins.setEnable(true);
    await app.plugins.disablePlugin(${JSON.stringify(id)});
    for (const note of ${JSON.stringify(demo.warm)}) {
      await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath(note));
      await new Promise((r) => setTimeout(r, 400));
    }
    const editor = app.workspace.activeEditor?.editor;
    editor?.setCursor(editor.lastLine());
    editor?.blur();
    await app.plugins.enablePlugin(${JSON.stringify(id)});
    await new Promise((r) => setTimeout(r, 1500));
  `);
}

// Plays the take in slow motion and saves each frame with steps.json for gif.py.
async function recordFrames(devtools, take, dir) {
  await devtools.send('Animation.enable');
  await devtools.send('Animation.setPlaybackRate', { playbackRate: 1 / SLOW });
  await devtools.evaluate(`window.setTimeout = ((setTimeout) => (f, ms = 0, ...a) => setTimeout(f, ms * ${SLOW}, ...a))(window.setTimeout);`);
  await sleep(800);
  const began = performance.now();
  let late = 0;
  for (const [i, step] of take.steps.entries()) {
    await dispatchInput(devtools, step);
    const wait = began + i * STEP * SLOW - performance.now();
    if (wait > 0) await sleep(wait);
    if (wait < -STEP) late++;
    const { data } = await devtools.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(dir, `${String(i).padStart(4, '0')}.png`), Buffer.from(data, 'base64'));
  }
  fs.writeFileSync(path.join(dir, 'steps.json'), JSON.stringify(take.steps));
  console.log(take.steps.length, 'frames and', late, 'late by more than a frame');
}

const part = process.argv[2];
const plugin = partDir(part);
const { default: demo } = await import(path.join(HERE, part, 'take.mjs'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dusty-gif-'));
const [vault, profile, frames] = ['vault', 'profile', 'frames'].map((name) => path.join(tmp, name));
fs.mkdirSync(profile);
fs.mkdirSync(frames);
try {
  const id = buildVault(vault, plugin, demo);
  const { obsidian, devtools } = await launchObsidian(profile, vault);
  try {
    await readyObsidian(devtools, id, demo);
    // The window's size at twice its pixels before the take is planned from where things are in it.
    await devtools.send('Emulation.setDeviceMetricsOverride', { width: 780, height: 440, deviceScaleFactor: 2, mobile: false });
    await sleep(500);
    const take = new Take(devtools);
    await demo.plan(take);
    await recordFrames(devtools, take, frames);
  } finally {
    devtools.socket.close();
    obsidian.kill();
    await new Promise((resolve) => obsidian.once('exit', resolve));
  }
  const gif = path.join(plugin, demo.gif);
  fs.mkdirSync(path.dirname(gif), { recursive: true });
  execFileSync(process.env.PYTHON ?? 'python3', [path.join(HERE, 'gif.py'), frames, gif], { stdio: 'inherit' });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
