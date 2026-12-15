# GUI Desktop

A desktop Git client for macOS with the Git workflow of JetBrains IDEs (WebStorm 2024.3). It replaces SourceTree for daily work: commit selected hunks or lines, read the log graph, switch and compare branches, resolve conflicts, rebase interactively, stash, and push.

The app runs the `git` already installed on your Mac. It does not bundle its own copy.

## Install

You need macOS on Apple silicon and `git`. If `git --version` prints an error, install the Xcode Command Line Tools with `xcode-select --install`.

1. Get `GUI-Desktop-<version>-arm64.dmg` from the repository's Releases page, or build it with `npm run dist` (see [Build the dmg](#build-the-dmg)).
2. Open the dmg and drag **GUI Desktop** onto **Applications**.
3. Open **GUI Desktop** from Applications.

The app has an ad-hoc signature and is not notarized by Apple, so macOS blocks the first launch of a downloaded copy. To allow it, open **System Settings > Privacy & Security** and click **Open Anyway**. If macOS says the app is damaged, remove the download flag in Terminal instead:

```sh
xattr -dr com.apple.quarantine "/Applications/GUI Desktop.app"
```

## Use

Press ⌘O to open a repository. Each repository opens in its own window, and **File > Open Recent** lists the last 10. The keyboard shortcuts match WebStorm: ⌘K commits, ⌘⇧K pushes, ⌘T updates the project, ⌘0 shows the Commit pane, and ⌘9 shows the Git pane.

## Develop

You need Node.js 22.13 or later.

```sh
npm install
npm start          # run the app from this checkout
npm test           # type check, then unit and API tests
npm run e2e        # end-to-end tests in headless Chromium on localhost
npm run typecheck  # tsc only
npm run app        # build ~/Applications/GUI Desktop.app linked to this checkout
```

The `npm run app` copy links to your checkout, so it picks up code changes the next time it starts. Run it again after an Electron upgrade or after you edit `assets/icon.svg`.

### Build the dmg

```sh
npm run dist
```

The script writes `dist/GUI-Desktop-<version>-<arch>.dmg`. The app inside holds a copy of the committed `HEAD`, without tests, docs, or `node_modules`, so commit your changes first. Set the version in `package.json`. The dmg runs only on the architecture of the Mac that built it.

## How the code runs

The source is TypeScript with no build step. Electron 45 includes Node 24, and Node 24 loads `.ts` files directly. The page imports the same `.ts` modules, and `server.ts` removes the types before it serves them. `tsc` only checks types and never writes files. The code therefore uses only TypeScript syntax that can be erased, with no `enum` and no `namespace`.

| Path | Role |
|---|---|
| `main.ts` | Electron shell: windows, menus, recent repositories |
| `server.ts` | Localhost API that runs `git`. Every request needs the per-launch token |
| `git.ts` | Pure parsers for `git` output and the patch builder |
| `public/` | The page: core UI modules, `index.html`, and `style.css` |
| `features/<name>/` | One feature per folder, discovered at startup |
| `tools/make-app.sh` | Builds the dev app and the dmg |

## Docs

- [`docs/spec.md`](docs/spec.md): the app's rules, security boundary, and commit model
- [`docs/features.md`](docs/features.md): how to build a feature folder and the types it uses
- [`docs/ts-migration.md`](docs/ts-migration.md): the rules for typed code
- [`docs/parity.md`](docs/parity.md): WebStorm Git actions, done and excluded
