'use strict';

// Just enough of Obsidian's API for Dusty and its parts to load and run outside Obsidian.
class Component {
  constructor() {
    this.children = [];
    this.loaded = false;
  }

  // Its onload's promise is kept as loading so tests can wait for it as Obsidian doesn't.
  load() {
    this.loaded = true;
    this.loading = this.onload?.();
    this.children.forEach((child) => child.load());
  }

  addChild(child) {
    this.children.push(child);
    if (this.loaded) child.load();
    return child;
  }

  unload() { this.onunload?.(); this.unloaded = true; }
  registerEvent() {}
  registerInterval() {}
  register(fn) { (this.cleanups ??= []).push(fn); }
  registerDomEvent(el, type, fn) { (this.domEvents ??= []).push([type, fn]); }
}

class Plugin extends Component {
  constructor(app, manifest) {
    super();
    Object.assign(this, { app, manifest, commands: [], settingTabs: [], views: {}, ribbon: [], extensions: [], postProcessors: [], saved: null });
  }

  async loadData() { return this.data ?? null; }
  async saveData(data) { this.saved = structuredClone(data); }
  addCommand(command) { this.commands.push(command); }
  addSettingTab(tab) { this.settingTabs.push(tab); }
  registerView(type, make) { this.views[type] = make; }
  addRibbonIcon(icon, title, click) { this.ribbon.push({ icon, title, click }); }
  registerEditorExtension(extension) { this.extensions.push(extension); }
  registerMarkdownPostProcessor(processor) { this.postProcessors.push(processor); }
}

class ItemView extends Component {}

class Notice {
  static messages = [];

  constructor(message) { Notice.messages.push(message); }
}

class PluginSettingTab {
  constructor(app, plugin) { Object.assign(this, { app, plugin }); }
}

class Setting {
  static made = [];

  constructor() { Setting.made.push(this); }
  setName(name) { this.name = name; return this; }
  setDesc(desc) { this.desc = desc; return this; }
  setHeading() { this.heading = true; return this; }
  addToggle(make) { make(this.toggle = new Control()); return this; }
  addText(make) { make(this.text = new Control()); return this; }
  addButton(make) { make(this.button = new Control()); return this; }
}

// A toggle or text box or button whose change or click a test can set off.
class Control {
  setValue(value) { this.value = value; return this; }
  setButtonText(text) { this.text = text; return this; }
  onChange(fn) { this.change = fn; return this; }
  onClick(fn) { this.click = fn; return this; }
}

class FuzzySuggestModal {
  constructor(app) { this.app = app; }
  setPlaceholder() {}
}

class TFile {}
const Platform = { isMobile: false, isMacOS: false };
const editorInfoField = Symbol('editorInfoField');

// Runs at once as tests needn't wait.
const debounce = (fn) => fn;

module.exports = { FuzzySuggestModal, ItemView, Notice, Platform, Plugin, PluginSettingTab, Setting, TFile, debounce, editorInfoField };
