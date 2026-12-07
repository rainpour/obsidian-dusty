'use strict';

// Notes and tasks and the interface you've neglected gather dust and Spring clean shows the dustiest, running Dusty Notes and Dusty Tasks inside it.
const { ItemView, Platform, Plugin, PluginSettingTab, Setting, debounce } = require('obsidian');

const VIEW = 'dusty-spring-clean';
// Each part by the key its saved data goes under, with the id it has as a plugin of its own.
const PARTS = [
  { key: 'notes', id: 'dusty-notes', name: 'Dusty Notes', Part: part('notes') },
  { key: 'tasks', id: 'dusty-tasks', name: 'Dusty Tasks', Part: part('tasks') }
];

class DustyPlugin extends Plugin {
  async onload() {
    PARTS.forEach(({ id }) => this.app.plugins?.plugins?.[id]?.stepAside?.());
    this.data = (await this.loadData()) ?? {};
    await this.takePartsData();
    // Each part's settings tab with its name, which Dusty's own tab shows one after another.
    this.settingSections = [];
    this.parts = Object.fromEntries(PARTS.map(({ key, name, Part }) => [key, this.addChild(this.partPlugin(key, name, Part))]));
    const saveInterface = debounce(() => this.saveData(this.data), 1000, true);
    this.interface = new InterfaceDust(this.app, this.data.interface, { save: saveInterface, dustLevel: PARTS[1].Part.dustLevel });
    this.data.interface = this.interface.data;
    this.interface.start(this);

    this.addSettingTab(new DustySettingTab(this.app, this));
    this.registerView(VIEW, (leaf) => new SpringCleanView(leaf, this));
    this.addRibbonIcon('sparkles', 'Spring clean', () => this.openSpringClean());
    this.addCommand({ id: 'spring-clean', name: 'Spring clean', callback: () => this.openSpringClean() });
  }

  // The part as a plugin with Dusty's id, keeping its data under its key in Dusty's and its settings in Dusty's tab.
  partPlugin(key, name, Part) {
    return Object.assign(new Part(this.app, this.manifest), {
      loadData: async () => this.data[key] ?? null,
      saveData: async (data) => {
        this.data[key] = data;
        await this.saveData(this.data);
      },
      addSettingTab: (tab) => this.settingSections.push({ name, tab })
    });
  }

  // What Dusty Notes and Dusty Tasks saved on their own the first time Dusty runs, so nothing they remember is lost.
  async takePartsData() {
    const { adapter, configDir } = this.app.vault;
    let took = false;
    for (const { key, id } of PARTS) {
      const file = `${configDir}/plugins/${id}/data.json`;
      if (this.data[key] || !(await adapter.exists(file))) continue;

      try {
        this.data[key] = JSON.parse(await adapter.read(file));
        took = true;
      } catch (error) {
        console.warn(`Dusty couldn't read ${file}`, error);
      }
    }
    if (took) await this.saveData(this.data);
  }

  // Every dusty note and task and interface element and plugin the dustiest first with its days and level.
  async springClean(root = document) {
    const { notes, tasks } = this.parts;
    return {
      notes: notes.dustyNotes().map(([file, days]) => ({ file, days, level: notes.levelOf(file) })),
      tasks: (await tasks.dustyTasks()).map(({ file, task, days }) => ({ file, task, days, level: tasks.levelOf(task, file) })),
      elements: this.interface.dustyElements(root),
      plugins: this.interface.dustyPlugins()
    };
  }

  async saveSettings() {
    await this.saveData(this.data);
    this.interface.draw();
  }

  async openSpringClean() {
    const { workspace } = this.app;
    const leaf = workspace.getLeavesOfType(VIEW)[0] ?? workspace.getRightLeaf(false);
    await leaf.setViewState({ type: VIEW, active: true });
    workspace.revealLeaf(leaf);
  }
}

// The dustiest notes and tasks side by side, each opening where it is, kept up to date as notes change and open.
class SpringCleanView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.showSoon = debounce(() => this.show(), 500, true);
  }

  getViewType() { return VIEW; }
  getDisplayText() { return 'Spring clean'; }
  getIcon() { return 'sparkles'; }

  async onOpen() {
    this.registerEvent(this.app.metadataCache.on('changed', this.showSoon));
    this.registerEvent(this.app.workspace.on('file-open', this.showSoon));
    await this.show();
  }

  async show() {
    const { notes, tasks, elements, plugins } = await this.plugin.springClean();
    const el = this.contentEl;
    el.empty();
    el.addClass('dusty-spring-clean');
    el.createEl('p', { cls: 'dusty-spring-clean-summary', text: springCleanSummary({ note: notes.length, task: tasks.length, button: elements.length, plugin: plugins.length }) });
    this.showDusty('Notes', notes, ({ file }) => file.basename, ({ days }) => `${days} days`, ({ file }) => this.app.workspace.getLeaf(false).openFile(file));
    this.showDusty('Tasks', tasks, ({ task }) => task.text, ({ file, days }) => `${file.basename} · ${days} days`, ({ file, task }) => {
      this.app.workspace.getLeaf(false).openFile(file, { state: { mode: 'source' }, eState: { line: task.number } });
    });
    this.showDusty('Interface', elements, ({ name }) => name, ({ area, days }) => `${INTERFACE_AREAS[area].name} · ${days} days`, null, (row, { key }) => {
      row.createEl('button', { text: 'Keep clean' }).addEventListener('click', () => {
        this.plugin.interface.keepClean(key);
        this.show();
      });
    });
    this.showDusty('Plugins', plugins, ({ name }) => name, ({ days }) => `Unused for ${days} days`, () => {
      this.app.setting.open();
      this.app.setting.openTabById('community-plugins');
    });
  }

  // A heading then a row for each item, dusty as it is, opening it when clicked and with extra things added by add.
  showDusty(heading, items, name, detail, open, add) {
    if (!items.length) return;

    this.contentEl.createEl('h4', { text: heading });
    for (const item of items) {
      const row = this.contentEl.createDiv({ cls: 'dusty-spring-clean-item', attr: { 'data-dust': String(item.level) } });
      const text = row.createDiv({ cls: 'dusty-spring-clean-text' });
      text.createDiv({ cls: 'dusty-spring-clean-name', text: name(item) });
      text.createDiv({ cls: 'dusty-spring-clean-detail', text: detail(item) });
      if (open) row.addEventListener('click', () => open(item));
      else row.addClass('is-static');
      add?.(row, item);
    }
  }
}

// Whether menus are the computer's own, as they are on a Mac unless Native menus is turned off.
function nativeMenus(app) {
  return app.vault.getConfig?.('nativeMenus') ?? Platform.isMacOS;
}

// How many of each thing are dusty, like '3 dusty notes and 1 dusty task', leaving out those with none.
function springCleanSummary(counts) {
  const dusty = Object.entries(counts).filter(([, n]) => n).map(([thing, n]) => `${n} dusty ${thing}${n === 1 ? '' : 's'}`);
  if (!dusty.length) return 'Nothing is dusty. Your vault is spotless.';

  return `${dusty.join(' and ')}. The dustiest are first.`;
}

class DustySettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  // Interface dust's settings then each part's under its name, each part in its own element as each empties its own when it shows.
  display() {
    this.containerEl.empty();
    this.displayInterface();
    for (const { name, tab } of this.plugin.settingSections) {
      new Setting(this.containerEl).setName(name).setHeading();
      tab.containerEl = this.containerEl.createDiv();
      tab.display();
    }
  }

  displayInterface() {
    const { interface: interfaceDust } = this.plugin;
    const { settings } = interfaceDust;
    const changed = () => this.plugin.saveSettings();
    new Setting(this.containerEl).setName('Interface').setHeading();
    new Setting(this.containerEl)
      .setName('Dust the interface')
      .setDesc("Ribbon icons and tabs and buttons and menu items you don't use gather dust. So do plugins whose commands and icons you don't use, in Spring clean.")
      .addToggle((toggle) => toggle.setValue(settings.on).onChange((on) => {
        settings.on = on;
        changed();
        this.display();
      }));
    if (!settings.on) return;

    new Setting(this.containerEl)
      .setName('Days before dust')
      .setDesc('Days something goes unused before it gets dusty. It gets dustier at three and six times as long.')
      .addText((text) => text.setValue(String(settings.dustAfterDays)).onChange((value) => {
        if (Number(value) > 0) settings.dustAfterDays = Number(value);
        changed();
      }));
    for (const [area, { name }] of Object.entries(INTERFACE_AREAS)) {
      const setting = new Setting(this.containerEl).setName(name).addToggle((toggle) => toggle.setValue(settings.areas[area]).onChange((on) => {
        settings.areas[area] = on;
        changed();
      }));
      if (area === 'menus' && nativeMenus(this.app)) setting.setDesc("Your menus are your computer's own, which Dusty can't see. Turn off Native menus under Appearance to dust them.");
    }
    for (const key of interfaceDust.data.keptClean) {
      new Setting(this.containerEl)
        .setName(key.replace(/^(label|menu):/, ''))
        .setDesc('Kept clean')
        .addButton((button) => button.setButtonText('Let it gather dust').onClick(() => {
          interfaceDust.undoKeepClean(key);
          this.display();
        }));
    }
  }
}

module.exports = DustyPlugin;
Object.assign(module.exports, { springCleanSummary, InterfaceDust });
