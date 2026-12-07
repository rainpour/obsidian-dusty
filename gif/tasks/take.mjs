// Dusty Tasks' GIF: three dusty tasks ticked in a note blow their dust off.
import fs from 'node:fs';
import path from 'node:path';

const DAY = 24 * 60 * 60 * 1000;
// Days each demo task has waited undone.
const AGES = {
  'Fix the garden gate': 120, 'Buy a new kettle': 2, 'Clean the gutters': 50, 'Water the plants': 1,
  'Book the chimney sweep': 20, 'Paint the fence': 100, 'Hang the hallway mirror': 30
};
const TICKED = ['Fix the garden gate', 'Clean the gutters', 'Paint the fence'];

export default {
  part: 'tasks',
  gif: 'docs/dusty-tasks.gif',
  warm: ['Around the house.md'],

  // Each task was first seen its AGES ago.
  prepare(vault, plugin) {
    const seen = Object.fromEntries(Object.entries(AGES).map(([task, days]) => [task.toLowerCase(), Date.now() - days * DAY]));
    fs.writeFileSync(path.join(plugin, 'data.json'), JSON.stringify({ seen, seeded: true }));
  },

  async plan(take) {
    take.hold(1600);
    for (const task of TICKED) {
      take.move(await take.point(`
        const line = [...document.querySelectorAll('.cm-line')].find((l) => l.textContent.includes(${JSON.stringify(task)}));
        const r = line.querySelector('input[type=checkbox]').getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2];
      `), 640);
      take.hold(320);
      take.click();
      take.hold(1500);
    }
    take.move([560, 330], 720);
    take.hold(1000);
  }
};
