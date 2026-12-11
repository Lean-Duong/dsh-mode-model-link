# AGENTS.md — install `dsh-model-per-mode` into a DeepSeek Harness profile

Written for an autonomous coding agent. Every step has a command, the expected
result, and what to do when it does not match. Do not skip §2: the shipped modes
are examples, not a universal default.

## 0. What you are installing

| Layer | What it is | Where it lives here |
| --- | --- | --- |
| package | an npm package (git, npm, or `link:`) | this repository root |
| **bundle** | a package that declares `dsh.bundle.patch` and therefore pushes Loader rows into a profile | `package.json` → `dsh.bundle.patch` → `cordis.patch.yml` |
| plugin | one Loader row with `apply()`; this bundle inserts one Host plugin | `cordis.patch.yml` → `- id: model-per-mode` → `index.js` |
| client bundle (optional) | a Web-GUI module that registers the composer picker (default), an opt-in header picker, and the Settings page | `package.json` → `dsh.client` → `client.js` |

A DSH profile is "an ordered stack of plugin-bundle patch layers"; the bundle
name must be listed in that profile's `dsh.profile.bundles`. Installing therefore
means **two** things: make the package resolvable by the profile, and list its
name in the bundle order. Route A does both in one call; Route B needs the manual
list edit.

The Host half registers `/mode`, which the Web GUI discovers through
`ctx.remote.commands.list()` and shows under `+` → Commands. The client bundle is
optional: it adds a mode-picker chip at the left end of the chat input box (default)
plus a Settings → Mode & model page, and when the profile does not compose it the
plugin loses only those.

Requirements: DSH `>=0.2.2-rc.1 <0.3.0` (`engines.dsh`), Node 20+, and any DSH
profile. Nothing outside the profile is modified.

## 1. Install (pick ONE route)

### Route A — agent tool inside DSH (preferred, no UI, no manual JSON)

Read the pinned commit from the index, then install that exact spec:

```text
plugin_manager({ action: "install_bundle",
  target: "git+https://github.com/Lean-Duong/dsh-model-per-mode.git#<commit>" })
```

Get `<commit>` from `versions[0].source.commit` of
`https://raw.githubusercontent.com/Lean-Duong/dsh-model-per-mode/main/index.json`,
or from `git ls-remote --tags https://github.com/Lean-Duong/dsh-model-per-mode.git refs/tags/v1.1.0`.
Never use `main`, `HEAD`, or a tag as the pin.

Expected: the tool reports the installed bundle. Then restart DSH (see §4).

### Route B — CLI

```powershell
dsh plugin --profile <profile> add "git+https://github.com/Lean-Duong/dsh-model-per-mode.git#<commit>"
```

`dsh plugin` forwards its arguments verbatim to pnpm, so it does **not** register
the bundle. Edit `$DSH_HOME/profiles/<profile>/package.json` and append the name
to the ordered list:

```json
"dsh": { "profile": { "bundles": [ "…existing…", "dsh-model-per-mode" ] } }
```

Expected after the edit: the file stays valid JSON and the name appears exactly once.

### Route C — human, through the GUI

Plugins → **Discover** → Custom plugin indexes → add
`https://raw.githubusercontent.com/Lean-Duong/dsh-model-per-mode/main/index.json`
→ Install. Use this only when no agent is available; the card shows the same
localized title/description stored in `index.json`.

## 2. Set the mode targets (REQUIRED for anyone but the author)

`cordis.patch.yml` ships four example modes on the author's provider. Replace
them with routes that exist in this profile. List the ids first — `/model` in any
chat, or Settings → Models, shows every `provider/model`.

Override in the **profile** patch, `$DSH_HOME/profiles/<profile>/cordis.patch.yml`
(never edit the installed package):

```yaml
- id: model-per-mode
  config:
    modes:
      plan-deep:                  # any id: /mode plan-deep is what selects it
        plan: true                # belongs to plan mode
        provider: <provider id>
        model: <deep-reasoning model id>
        reasoningEffort: high     # only efforts the model declares in Settings → Models
      build-fast:
        plan: false               # belongs to normal build mode
        provider: <provider id>
        model: <fast/cheap model id>
        reasoningEffort: low
    defaultPlan: plan-deep        # optional; first plan mode otherwise
    defaultBuild: build-fast      # optional; first build mode otherwise
    chipPlacement: composer       # composer (default), header, or both
```

Add as many modes as you want, on either flag. The original two-key row
(`config.plan` / `config.build`) is still read, as the modes `plan` and `build`,
so an already-installed profile keeps working; the first `/mode pin` rewrites it
into the `modes` map.

Expected: `/mode list` shows every mode with its id, provider/model, effort and
`default`/`current` marks; `/mode help` shows the same list. `/mode <id>` (or a
display `label`, case/separator-insensitive) reports `plan mode · <id> ·
<provider>/<model>` (or `build mode · …`). A wrong route/label is answered with an
error by `/mode` (it resolves the target before switching) and leaves DSH
untouched — it cannot corrupt the Session log.

Users who would rather not edit YAML can pick the model in the composer and run
`/mode pin <mode-id>` (writes through `configEditor`, applied live, no restart).
The same route renames a mode when the user asks for it — `/mode rename <id>
<new-id>` rewrites the key and moves the defaults with it, and `/mode label <id>
"<text>"` sets a display name while the id keeps selecting the mode. Both write
through `configEditor` and apply live, so an agent can do the rename on request
without touching the YAML by hand.

## 3. Verify (do not report success before this passes)

```powershell
# a) the row is composed into the profile, with config, no "skipping" warning
dsh --profile <profile> --dump-config | Select-String -Context 0,4 'model-per-mode'
```

Expected: `- id: model-per-mode` plus `name: 'dsh-model-per-mode'`, the `modes`
map (or the legacy `plan`/`build` keys), and no `skipping profile bundle` on stderr.

```text
# b) inside a NEW session (a session opened before the restart will not have /mode)
/mode list    # → every mode with id/provider/model/effort, grouped by flag, [default]/[current] marked
/mode help    # → same list
/mode build-fast   # → "build mode · build-fast · <provider>/<model> · low"
/mode plan         # → "plan mode · <defaultPlan> · <provider>/<model> · high"
/mode pin          # → "pinned <mode-id> · <provider>/<model> · saved to the profile patch, applied live"
/mode reset        # → "pin cleared · every mode uses the bundle defaults again"
```

`/mode` must also appear under `+` → Commands with no extra wiring. If the profile
composes the client bundle, two more surfaces appear: a mode chip at the left end
of the chat input box (default `chipPlacement: composer`; `header` restores the old
session-header chip, `both` shows it in both places), whose popover rows show each
mode's name **and id** plus `provider/model · effort`, `✓` on the current mode and
a `default` badge on the flag default; and a **Settings → Mode & model** page where
every mode can be renamed, retargeted, added, removed and made default without
touching YAML. Both talk to the plugin's JSON API: `state`, `select`, `catalog`,
`save`, `add`, `remove`, `default` under `/dsh-model-per-mode/api/`.

Hand over the "everyday" usage, not just the verification verbs: which chip does
what, the toggle vs. named-mode distinction, that the composer Plan chip / `+` →
Plan / `/plan` also pull the model, that Settings → Mode & model is the GUI for the
defaults, and that `pin`/`reset` need no restart. It is written out in
[README → Quick start](README.md#quick-start-switching-in-chat); do not re-derive it
from the code.

## 4. Restart (required after install or after a bundle-list change)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "<DSH_HOME>\skills\remote\scripts\remote-up.ps1"
```

The new Web GUI URL is written to `<DSH_HOME>\cache\remote-gateway\url.txt`. Rows
and commands are composed at boot; `/mode pin` and `/mode reset` are the only
operations that do not need a restart.

## 5. Uninstall / rollback

```text
plugin_manager({ action: "set_bundle", target: "dsh-model-per-mode", enabled: false })
```

or, fully:

```powershell
dsh plugin --profile <profile> remove dsh-model-per-mode
```

Then remove the name from `dsh.profile.bundles` and restart. Any `/mode pin`
targets live in the profile patch row `- id: model-per-mode`; delete that row
with `/mode reset` first, or it stays behind as a harmless override.

## 6. Never do

- Never pin `main`, a tag name, or a branch in an install spec — DSH validates
  and prefers a 40-hex commit.
- Never edit files inside the installed package to configure it; override the row
  from the profile patch instead (a reinstall would silently drop the edit).
- Never test `/mode` in a session that was already open before the restart.
- Never add a client-side keybinding or DOM bridge for `/mode`: it needs neither,
  and Shift+Tab is reserved by DSH. The optional client bundle registers exactly
  three slots (`conversation.input.left`, the opt-in
  `conversation.session.header.utilities`, and `settings.section`) and no
  keybinding.
- Do not run `/mode` with an `autoPin: true` row while comparing models in a
  loop — every manual pick rewrites the profile patch.

## 7. What is verified upstream

`npm test` runs `test/mode.test.mjs`, a hand-rolled cordis-like context covering:
legacy and named configs, config validation, every `/mode` verb, the plan/build
observer, the JSON `state`/`select` routes, the client bundle's slot registrations
(composer picker + opt-in header picker + settings page), label selectors and
`chipPlacement`,
`/mode pin` + `/mode reset` writes (including the legacy→`modes` migration), a
missing `configEditor`, invalid target rejection, and the `autoPin` observer. Run
it before trusting a fork:

```powershell
npm ci
npm test
node scripts/build-index.mjs --check
```

For source changes during development, do not restart the live DSH to test: use
the isolated same-version copy in [DEV.md](DEV.md) (`dev/staging.ps1 prepare |
up | smoke | down`), which mirrors the live profile on its own port and never
touches `D:\dsh`. Only verify `/mode` in a session opened AFTER any real restart.
