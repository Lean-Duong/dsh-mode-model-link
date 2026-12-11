# dsh-model-per-mode

**English** · [Tiếng Việt](README.vi.md)

A DeepSeek Harness **bundle** that turns "switch into plan mode" and "switch to the
model that suits it" into one action — for as many named modes as you declare.
Host plugin first (the `/mode` command), plus an optional client bundle that adds a
mode picker to the session header.

Listed on [DSH Plugin](https://dsh-plugin.org/). This project authorizes [DSH Plugin](https://dsh-plugin.org/) to list this repository and display its plugin information. Formerly named `dsh-mode-model-link` — the listing entry is being re-keyed, and old links redirect.

![Plan and build lanes, each with its own model and reasoning effort — Deep plan uses deepseek-v4-pro at high effort, Fast build uses deepseek-v4.1-flash at low effort, joined by /mode](assets/model-per-mode.png)

```
/mode                → toggle plan ↔ build, landing in that flag's default mode
/mode plan-cheap     → plan mode + the cheap plan model
/mode build-strong   → build mode + the strong build model
/mode list           → every configured mode, with default/current marked
```

Switching mode anywhere else — the composer's Plan chip, `+ → Plan`, a typed
`/plan`, or `/plan off` — moves the model with it, so the two never drift apart.
`/mode pin` takes the model currently selected in the composer and makes it that
mode's default, written into the profile patch and applied live.

## Quick start: switching in chat

There are three surfaces, and all go through the same Host plugin:

1. **The mode chip in the session header** (needs the client bundle). It shows the
   current mode with a colored dot — blue for plan, green for build — and clicking
   it opens a popover grouped `plan` / `build`. Each row shows the mode's display
   name and, underneath, the model it switches to (`provider/model · effort`); the
   current mode is marked `✓` and the flag's default carries a `default` badge.
   Click a mode to land in that flag *and* switch to its model in one step. `Esc`
   or a click outside closes it.
2. **`/mode` in the composer.** It also appears under `+` → Commands, so your
   profile does not need the client bundle for it.
3. **Settings → Mode & model** (needs the client bundle). The no-YAML way to edit
   the modes: per mode a display name, provider, model and reasoning effort, plus
   `set default`; `+ Plan mode` / `+ Build mode` to add one with an auto id, `✕` to
   remove a non-last mode. Everything is validated against `ctx.llm` and written to
   the profile patch through `configEditor`, applied live.

Common moves:

| You want | Type |
| --- | --- |
| Flip plan ↔ build, at their default models | `/mode` |
| Cheap thinking pass | `/mode plan-cheap` |
| Strong planning pass | `/mode plan-deep` |
| Fast normal work | `/mode build-fast` |
| Strong normal work | `/mode build-strong` |
| See what is configured | `/mode list` |
| Adopt the model you just picked in the composer | `/mode pin` |
| Give a mode a friendlier name | `/mode label plan-deep "Deep thinking"` |
| Rename a mode id | `/mode rename plan-deep brain` |

Switching by any other route also carries the model: the composer's **Plan** chip,
`+` → **Plan**, `/plan`, `/plan off`. The plugin watches `session/event` for
`plan/mode` and repoints the model at that flag's default mode, so a plan sitting
over a build model (or the reverse) never happens.

Compatibility notes worth knowing:

- When a plan/build flag change comes in, the model moves to that flag's **default**
  mode. If the session already sits on a named mode of the same flag, the model is
  left alone — use `/mode <id>` to move within a flag.
- Sub-agent / worker sessions are skipped on purpose: they inherit the parent's
  route and never rewrite their own.
- `autoPin: true` is off by default. Leave it off while you compare models; with it
  on, every manual pick rewrites the profile patch.
- `/mode pin` and `/mode reset` write through `configEditor` and apply live — no
  restart. Everything else is composed at boot.
- Another plugin may register widgets in the same header slot. Ours has
  `id: dsh-model-per-mode`, `order: -20`, so `dsh-claude-style` and
  `dsh-design-studio` coexist with it; no keybinding is taken (Shift+Tab stays
  DSH's).

## Install

Three routes, all documented step by step in [AGENTS.md](AGENTS.md); the short
version:

```text
# agent inside DSH (preferred)
plugin_manager({ action: "install_bundle",
  target: "git+https://github.com/Lean-Duong/dsh-model-per-mode.git#<commit>" })
```

```powershell
# CLI: install, then append "dsh-model-per-mode" to dsh.profile.bundles
dsh plugin --profile <profile> add "git+https://github.com/Lean-Duong/dsh-model-per-mode.git#<commit>"
```

**GUI:** Plugins → Discover → Custom plugin indexes → add
`https://raw.githubusercontent.com/Lean-Duong/dsh-model-per-mode/main/index.json`.

`<commit>` is the 40-hex SHA in `versions[0].source.commit` of that index — never
`main`. Restart DSH once after installing; rows and commands are composed at boot.

## Configure the modes

`cordis.patch.yml` ships four example modes. Override the row from **your** profile
patch, `$DSH_HOME/profiles/<profile>/cordis.patch.yml`:

```yaml
- id: model-per-mode
  config:
    modes:
      plan-deep:
        plan: true            # plan mode
        provider: opencode-go
        model: deepseek-v4-pro
        reasoningEffort: high
      plan-cheap:
        plan: true
        provider: opencode-go
        model: deepseek-v4.1-flash
      build-fast:
        plan: false           # normal build mode
        provider: opencode-go
        model: deepseek-v4.1-flash
        reasoningEffort: low
      build-strong:
        plan: false
        provider: opencode-go
        model: deepseek-v4-pro
        reasoningEffort: low
    defaultPlan: plan-deep    # optional; the first plan mode otherwise
    defaultBuild: build-fast  # optional; the first build mode otherwise
```

- **Ids are free** (letters, digits, `.`, `_`, `-`) and are exactly what
  `/mode <id>` accepts. Declare two plan modes, five build modes, or one of each.
- **`label`** is optional and display-only: the chip, `/mode list` and every reply
  show it, while the id stays the key `/mode <id>` and `pin` match on. Set it in
  YAML, or from chat with `/mode label <id> "Something friendly"` (`/mode label
  <id> -` clears it). Ids themselves are renamed in place with
  `/mode rename <id> <new-id>` — the mode moves to the new key, `defaultPlan` /
  `defaultBuild` follow it, everything else stays untouched.
- **`plan`** puts the mode in plan mode (`true`) or normal build mode (`false`).
- **`reasoningEffort`** is optional and must be an effort the model declares.
- **`defaultPlan` / `defaultBuild`** are where the bare `/mode` toggle and a bare
  `/plan` land when they switch flags.
- A wrong route is rejected by `/mode` before anything is written. Prefer no YAML
  at all? Select the model in the composer and run `/mode pin <mode-id>`.

### Upgrading from 1.0

The original two-key row keeps working — it is read as the modes `plan` and
`build`:

```yaml
- id: model-per-mode
  config:
    plan:  { provider: p, model: m, reasoningEffort: high }
    build: { provider: p, model: m, reasoningEffort: low }
```

The first `/mode pin` migrates that row to the `modes` map, so the patch file ends
up in one shape instead of two.

## Commands

| Command | Effect |
| --- | --- |
| `/mode` | Toggle plan ↔ build, landing in that flag's default mode |
| `/mode <mode-id>` | Land in that mode's plan/build flag and switch to its model |
| `/mode plan` / `/mode build` | Shorthand for the flag's default mode |
| `/mode list` | Every mode, grouped by flag, with `default` / `current` marked |
| `/mode pin [<mode-id>]` | Make the composer's current model the default of that mode (the current one by default) |
| `/mode rename <id> <new-id>` | Rename a mode id in the profile patch; the defaults follow it, applied live |
| `/mode label <id> <text>` | Set that mode's display name (`-` clears it); the id keeps selecting it |
| `/mode reset` | Delete the stored pin, back to the bundle defaults |

Every verb validates the target route with `ctx.llm.resolveCallConfig` before
switching, so a typo in the config cannot put a dead route into the Session log.
Everything is persisted as Session events (`plan/mode`, `model/selection`), which
is why it survives a restart.

## The mode picker and Settings page (client bundle)

When the profile composes the client bundle (`dsh.client` in `package.json`), two
places appear:

- **Session header chip** — shows the current mode. The popover lists every mode
  grouped by plan/build, each row showing the display name plus the model it
  switches to (`provider/model · effort`), with `✓` on the current mode and a
  `default` badge on the flag's default.
- **Settings → Mode & model** — one card per flag with a row per mode: display
  name, provider, model, reasoning effort, `set default`, and `✕` remove. `+ Plan
  mode` / `+ Build mode` append a mode with an auto id (`plan-custom-1`, …). Every
  control writes through the Host plugin, which validates the route with
  `ctx.llm.resolveCallConfig` before saving, so a mistake is reported in place and
  the profile patch is never left with a dead route.

Both halves talk to the plugin's small JSON API:

| Route | Purpose |
| --- | --- |
| `GET /dsh-model-per-mode/api/state?session=<id>` | modes (name, provider, model, effort), defaults, current mode |
| `POST /dsh-model-per-mode/api/select` | `{ session, mode }` → applies that mode |
| `GET /dsh-model-per-mode/api/catalog` | providers with the models this profile can use |
| `POST /dsh-model-per-mode/api/save` | `{ id, provider?, model?, reasoningEffort?, label? }` → retarget or rename a mode |
| `POST /dsh-model-per-mode/api/add` | `{ plan, provider, model, reasoningEffort? }` → append a mode, returns its id |
| `POST /dsh-model-per-mode/api/remove` | `{ id }` → delete a mode (refuses the last of a flag) |
| `POST /dsh-model-per-mode/api/default` | `{ id, plan }` → make it that flag's default |

The browser never changes a model itself: it only asks the Host plugin, which runs
the same `applyMode` path as `/mode`. A profile without the client bundle loses
only the chip and the settings page — `/mode` still does everything, and the Web
GUI still lists it under `+` → Commands.

## How it is built

The Host half is `index.js`: `cordis.patch.yml` inserts one idle row; the plugin
registers `/mode` with `ctx.commands.register`, listens on `session/event` for
`plan/mode` changes (deferred one microtask, because the Session is still
publishing), uses `configEditor.edit` for every config write, and registers the
JSON routes only if a `webServer` service exists. The client half is `client.js`, a
single hand-written module that registers two slots: the header picker
(`conversation.session.header.utilities`) and the settings page
(`settings.section`, order 46, label `Mode & model`).

`autoPin: true` in the row config is opt-in: a model you pick by hand while
sitting in a mode becomes that mode's default.

## Compatibility

`engines.dsh`: `>=0.2.2-rc.1 <0.3.0`. The plugin relies on `commands`,
`sessionProjections`, `agents`, `llm`, `session/event` and the optional
`configEditor` and `webServer` services; the client bundle relies on the
`conversation.session.header.utilities` and `settings.section` slots. A minor DSH
bump may require a review of those surfaces.

## Development

```powershell
npm ci
npm test                          # test/mode.test.mjs, hand-rolled cordis-like ctx
node scripts/build-index.mjs       # regenerate index.json from git HEAD
node scripts/build-index.mjs --verify
```

`market.json` holds the localized texts the index publishes; `scripts/build-index.mjs`
stamps the version entry with the release commit and validates the result with
DSH's own `parseMarketIndex`.

The hero image is not a mock-up: `assets/src/hero.html` is its source, using the
DeepSeek brand tokens copied into `assets/src/tokens.css`, rendered to
`assets/model-per-mode.png` at 2×. Edit the HTML and re-render rather than
touching the PNG.

## License

MIT © Lucian Duong
