# Development

Dusty runs the parts' own code from the releases [parts.json](parts.json) names. Change a part in its own repo, release it, then name the new release in `parts.json`.

```sh
npm run build
npm test
```

`npm run build` reads each part from a folder beside this one, like `../obsidian-dusty-notes`. `NOTES_DIR` and `TASKS_DIR` read them from elsewhere. `NOTES_REF` and `TASKS_REF` build from another commit than the release, like `NOTES_REF=HEAD`.

## GIFs

`npm run gif notes` and `npm run gif tasks` record each part's GIF into its folder's `docs`. Each plays `gif/<part>/take.mjs` on the demo vault in `gif/<part>/vault` in a throwaway Obsidian with the part as it is in its folder. It needs macOS with Obsidian and gifsicle and a Python with Pillow, or `PYTHON` naming one.
