// Dusty Notes' GIF: three dusty notes clicked in the file explorer blow their dust off there and show it on the page
// until typing in the last lifts it.
import fs from 'node:fs';
import path from 'node:path';

const DAY = 24 * 60 * 60 * 1000;
// Days since each demo note changed.
const AGES = {
  'Garden plans': 45, 'Gift ideas': 40, 'Home office setup': 220, 'Ideas for the novel': 150, 'Learning Ruby': 120,
  'Meeting notes': 2, 'Reading list': 3, 'Sourdough starter': 260, 'Trip to Lisbon': 400, 'Weekly review': 1
};
const CLICKED = ['Sourdough starter', 'Learning Ruby', 'Trip to Lisbon'];

export default {
  part: 'notes',
  gif: 'docs/dusty-notes.gif',
  warm: [...CLICKED, 'Weekly review'].map((name) => `${name}.md`),

  // Each note last changed and was opened its AGES ago.
  prepare(vault, plugin) {
    const opened = {};
    for (const [name, days] of Object.entries(AGES)) {
      const changed = new Date(Date.now() - days * DAY);
      fs.utimesSync(path.join(vault, `${name}.md`), changed, changed);
      opened[`${name}.md`] = changed.getTime();
    }
    fs.writeFileSync(path.join(plugin, 'data.json'), JSON.stringify({ opened }));
  },

  async plan(take) {
    take.hold(1600);
    for (const name of CLICKED) {
      take.move(await take.point(`
        const r = [...document.querySelectorAll('.nav-file-title')].find((e) => e.textContent === ${JSON.stringify(name)}).getBoundingClientRect();
        return [r.x + 34 + ${name.length} * 3.5, r.y + r.height / 2];
      `), 560);
      take.hold(240);
      take.click();
      take.hold(240);
      // Off the name before its tooltip shows and over the note's dust.
      take.move([600, 260], 520);
      take.hold(1000);
    }
    // After the end of the last note's line of text.
    take.move([700, 165], 640);
    take.hold(200);
    take.click();
    take.move([760, 235], 400);
    // A pause after the first key lets its dust lift before the rest is typed.
    take.type(' ', 1000);
    take.type('Ride tram 28.');
    take.hold(2000);
    take.move([560, 300], 720);
    take.hold(800);
  }
};
