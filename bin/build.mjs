// Builds main.js and styles.css from src and the parts' releases in parts.json or the commits NOTES_REF and TASKS_REF name.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const parts = JSON.parse(fs.readFileSync(path.join(root, 'parts.json'), 'utf8'));

// The part's file as it is at its release or at its REF.
function partFile(key, file) {
  const { dir, version } = parts[key];
  const env = key.toUpperCase();
  const ref = process.env[`${env}_REF`] ?? version;
  return execFileSync('git', ['-C', path.resolve(root, process.env[`${env}_DIR`] ?? dir), 'show', `${ref}:${file}`], { encoding: 'utf8' });
}

const built = Object.keys(parts).map((key) => {
  const { name, version } = JSON.parse(partFile(key, 'manifest.json'));
  if (!process.env[`${key.toUpperCase()}_REF`] && version !== parts[key].version) throw new Error(`${name} is ${version} but parts.json says ${parts[key].version}`);

  return { key, name, version, main: partFile(key, 'main.js'), styles: partFile(key, 'styles.css') };
});

const main = [
  "'use strict';",
  '',
  `// Built by bin/build.mjs from ${built.map(({ name, version }) => `${name} ${version}`).join(' and ')} and src/, which to change rather than this.`,
  'const parts = {',
  ...built.map(({ key, main }) => `  ${key}(module, exports, require) {\n${main}\n  },`),
  '};',
  '',
  '// The part by its key in parts.json as the plugin it exports.',
  'function part(key) {',
  '  const module = { exports: {} };',
  '  parts[key](module, module.exports, require);',
  '  return module.exports;',
  '}',
  '',
  ...['src/interface.js', 'src/dusty.js'].map((file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/^'use strict';\n\n/, ''))
].join('\n');

const styles = [
  ...built.map(({ name, version, styles }) => `/* ${name} ${version} */\n${styles}`),
  `/* Dusty */\n${fs.readFileSync(path.join(root, 'src/dusty.css'), 'utf8')}`
].join('\n');

fs.writeFileSync(path.join(root, 'main.js'), main);
fs.writeFileSync(path.join(root, 'styles.css'), styles);
console.log(`Built main.js and styles.css from ${built.map(({ name, version }) => `${name} ${version}`).join(' and ')}: ${(main.length / 1024).toFixed(1)} KB and ${(styles.length / 1024).toFixed(1)} KB`);
