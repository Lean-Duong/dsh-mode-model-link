# AGENTS.md — install `dsh-mode-model-link` into a DeepSeek Harness profile

Written for an autonomous coding agent. Every step has a command, the expected
result, and what to do when it does not match. Do not skip §2: the shipped model
pair is an example, not a universal default.

## 0. What you are installing

| Layer | What it is | Where it lives here |
| --- | --- | --- |
| package | an npm package (git, npm, or `link:`) | this repository root |
| **bundle** | a package that declares `dsh.bundle.patch` and therefore pushes Loader rows into a profile | `package.json` → `dsh.bundle.patch` → `cordis.patch.yml` |
| plugin | one Loader row with `apply()`; this bundle inserts one Host plugin | `cordis.patch.yml` → `- id: mode-model-link` → `index.js` |

A DSH profile is "an ordered stack of plugin-bundle patch layers"; the bundle
name must be listed in that profile's `dsh.profile.bundles`. Installing therefore
means **two** things: make the package resolvable by the profile, and list its
name in the bundle order. Route A does both in one call; Route B needs the manual
list edit.

There is no client bundle, no keybinding, and no DOM here — the Web GUI discovers
`/mode` through `ctx.remote.commands.list()` and shows it under `+` → Commands.

Requirements: DSH `>=0.2.2-rc.1 <0.3.0` (`engines.dsh`), Node 20+, and any DSH
profile. Nothing outside the profile is modified.

## 1. Install (pick ONE route)

### Route A — agent tool inside DSH (preferred, no UI, no manual JSON)

Read the pinned commit from the index, then install that exact spec:

```text
plugin_manager({ action: "install_bundle",
  target: "git+https://github.com/Lean-Duong/dsh-mode-model-link.git#<commit>" })
```

Get `<commit>` from `versions[0].source.commit` of
`https://raw.githubusercontent.com/Lean-Duong/dsh-mode-model-link/main/index.json`,
or from `git ls-remote --tags https://github.com/Lean-Duong/dsh-mode-model-link.git refs/tags/v1.0.0`.
Never use `main`, `HEAD`, or a tag as the pin.

Expected: the tool reports the installed bundle. Then restart DSH (see §4).

### Route B — CLI

```powershell
dsh plugin --profile <profile> add "git+https://github.com/Lean-Duong/dsh-mode-model-link.git#<commit>"
```

`dsh plugin` forwards its arguments verbatim to pnpm, so it does **not** register
the bundle. Edit `$DSH_HOME/profiles/<profile>/package.json` and append the name
to the ordered list:

```json
"dsh": { "profile": { "bundles": [ "…existing…", "dsh-mode-model-link" ] } }
```

Expected after the edit: the file stays valid JSON and the name appears exactly once.

### Route C — human, through the GUI

Plugins → **Discover** → Custom plugin indexes → add
`https://raw.githubusercontent.com/Lean-Duong/dsh-mode-model-link/main/index.json`
→ Install. Use this only when no agent is available; the card shows the same
localized title/description stored in `index.json`.

## 2. Set the two model targets (REQUIRED for anyone but the author)

`cordis.patch.yml` ships an example pair (`opencode-go/deepseek-v4-pro` for plan,
`opencode-go/deepseek-v4.1-flash` for build). Replace it with two routes that
exist in this profile. List the ids first — `/model` in any chat, or Settings →
Models, shows every `provider/model`.

Override in the **profile** patch, `$DSH_HOME/profiles/<profile>/cordis.patch.yml`
(never edit the installed package):

```yaml
- id: mode-model-link
  config:
    plan:
      provider: <provider id>
      model: <deep-reasoning model id>
      reasoningEffort: high   # only efforts the model declares in Settings → Models
    build:
      provider: <provider id>
      model: <fast/cheap model id>
      reasoningEffort: low
```

Expected: `/mode plan` reports the deep pair, `/mode build` the fast pair. A wrong
route is answered with an error by `/mode` (it resolves the route before
switching) and leaves DSH untouched — it cannot corrupt the Session log.

Users who would rather not edit YAML can pick the model in the composer and run
`/mode pin` (writes through `configEditor`, applied live, no restart).

## 3. Verify (do not report success before this passes)

```powershell
# a) the row is composed into the profile, with config, no "skipping" warning
dsh --profile <profile> --dump-config | Select-String -Context 0,4 'mode-model-link'
```

Expected: `- id: mode-model-link` plus `name: 'dsh-mode-model-link'`, the two
targets, and no `skipping profile bundle` on stderr.

```text
# b) inside a NEW session (a session opened before the restart will not have /mode)
/mode plan    # → "plan mode · <provider>/<model> · high"
/mode build   # → "build mode · <provider>/<model> · low"
/mode pin     # → "pinned <key> · <provider>/<model> · saved to the profile patch, applied live"
/mode reset   # → "pin cleared · both modes use the bundle defaults again"
```

`/mode` must also appear under `+` → Commands with no extra wiring.

## 4. Restart (required after install or after a bundle-list change)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "<DSH_HOME>\skills\remote\scripts\remote-up.ps1"
```

The new Web GUI URL is written to `<DSH_HOME>\cache\remote-gateway\url.txt`. Rows
and commands are composed at boot; `/mode pin` and `/mode reset` are the only
operations that do not need a restart.

## 5. Uninstall / rollback

```text
plugin_manager({ action: "set_bundle", target: "dsh-mode-model-link", enabled: false })
```

or, fully:

```powershell
dsh plugin --profile <profile> remove dsh-mode-model-link
```

Then remove the name from `dsh.profile.bundles` and restart. Any `/mode pin`
targets live in the profile patch row `- id: mode-model-link`; delete that row
with `/mode reset` first, or it stays behind as a harmless override.

## 6. Never do

- Never pin `main`, a tag name, or a branch in an install spec — DSH validates
  and prefers a 40-hex commit.
- Never edit files inside the installed package to configure it; override the row
  from the profile patch instead (a reinstall would silently drop the edit).
- Never test `/mode` in a session that was already open before the restart.
- Never add the client-side keybinding or DOM bridges: `/mode` needs neither, and
  Shift+Tab is reserved by DSH.
- Do not run `/mode` with an `autoPin: true` row while comparing models in a
  loop — every manual pick rewrites the profile patch.

## 7. What is verified upstream

`npm test` runs `test/mode.test.mjs`, a hand-rolled cordis-like context covering:
toggle/plan/build, `/mode pin` + `/mode reset` writes, missing `configEditor`,
invalid target rejection, and the `autoPin` observer. Run it before trusting a
fork:

```powershell
npm ci
npm test
node scripts/build-index.mjs --check
```
