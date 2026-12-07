# Dusty

Notes and tasks and buttons you've neglected gather dust. Open a note or tick a task or click a button to blow the dust off. Spring clean shows the dustiest of everything in one place.

Dusty is [Dusty Notes](https://github.com/rainpour/obsidian-dusty-notes) and [Dusty Tasks](https://github.com/rainpour/obsidian-dusty-tasks) in one plugin, with dust on the interface and Spring clean on top.

- **Dusty notes.** Notes you haven't opened in a while gather dust in the file explorer, and so does a folder once all its notes have. Docs can gather dust by when they last changed or were reviewed instead.
- **Dusty tasks.** Tasks you've left undone gather dust where they sit in your notes. A task keeps its dust when it rolls over to another note.
- **Dusty interface.** Ribbon icons and sidebar tabs and buttons and menu items you don't use gather dust. Click one to blow it off.
- **Spring clean.** The sparkles icon opens a pane of your dustiest notes and tasks and interface, the dustiest first. It also lists plugins whose commands and icons you haven't used in a while, which you might turn off.

## Dusty interface

Dusty notices what you click and the commands you run, from the command palette or a hotkey. Something you haven't used in 60 days gets a light dusting. It's dustier after 180 days and thick with dust after 360. What you've never used counts from when you turned Dusty on, so nothing is dusty for the first 60 days.

- **Keep clean** in Spring clean stops something you rarely use but want to keep from gathering dust. Dusty's settings list what you've kept clean so you can let it gather dust again.
- **Plugins** without commands or ribbon icons work without being touched, so they're never listed as unused.
- **Menus** gather dust only with Obsidian's own menus. On a Mac turn off Native menus under Appearance.
- **Status bar items** are off at first, as their labels often say a state like a sync's rather than what they are. Turn them on in Dusty's settings.

See each part's README for how its dust works and its settings. Dusty's settings show both parts' settings one after the other.

## Switching from Dusty Notes or Dusty Tasks

Turn Dusty on and it takes over. Dusty Notes and Dusty Tasks turn themselves off while Dusty is on. The first time Dusty runs it reads what they saved, so every note and task keeps its dust. You can then uninstall them.

## Development

Dusty runs the parts' own code from the releases [parts.json](parts.json) names. Change a part in its own repo, release it, then name the new release in `parts.json`.

```sh
npm run build
npm test
```

`npm run build` reads each part from a folder beside this one, like `../obsidian-dusty-notes`. `NOTES_DIR` and `TASKS_DIR` read them from elsewhere. `NOTES_REF` and `TASKS_REF` build from another commit than the release, like `NOTES_REF=HEAD`.

### GIFs

`npm run gif notes` and `npm run gif tasks` record each part's GIF into its folder's `docs`. Each plays `gif/<part>/take.mjs` on the demo vault in `gif/<part>/vault` in a throwaway Obsidian with the part as it is in its folder. It needs macOS with Obsidian and gifsicle and a Python with Pillow, or `PYTHON` naming one.

## License

[MPL 2.0](LICENSE.txt)
