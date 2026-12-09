# dsh-mode-model-link

**English** · [Tiếng Việt](README.vi.md)

A DeepSeek Harness **bundle** that makes plan mode and the model that suits it a
single action. Modelled for the Web GUI (no keybinding, no DOM, no client bundle).

Listed on [DSH Plugin](https://dsh-plugin.org/). This project authorizes [DSH Plugin](https://dsh-plugin.org/) to list this repository and display its plugin information.

![Plan and build lanes, each with the model it uses: deepseek-v4.1-flash at max effort for plan, at low effort for build, joined by /mode](assets/mode-model-link.png)

```
/mode plan    → plan mode  + the deep-reasoning pair
/mode build   → build mode + the fast / cheap pair
```

Switching mode anywhere else — the composer's Plan chip, `+ → Plan`, a typed
`/plan`, or `/plan off` — moves the model with it, so the two never drift apart.
`/mode pin` takes the model currently selected in the composer and makes it that
mode's default, written into the profile patch and applied live.

## Install

Three routes, all documented step by step in [AGENTS.md](AGENTS.md); the short
version:

```text
# agent inside DSH (preferred)
plugin_manager({ action: "install_bundle",
  target: "git+https://github.com/Lean-Duong/dsh-mode-model-link.git#<commit>" })
```

```powershell
# CLI: install, then append "dsh-mode-model-link" to dsh.profile.bundles
dsh plugin --profile <profile> add "git+https://github.com/Lean-Duong/dsh-mode-model-link.git#<commit>"
```

**GUI:** Plugins → Discover → Custom plugin indexes → add
`https://raw.githubusercontent.com/Lean-Duong/dsh-mode-model-link/main/index.json`.

`<commit>` is the 40-hex SHA in `versions[0].source.commit` of that index — never
`main`. Restart DSH once after installing; rows and commands are composed at boot.

## Configure the two targets

`cordis.patch.yml` ships an example pair. Override it from **your** profile
patch, `$DSH_HOME/profiles/<profile>/cordis.patch.yml`:

```yaml
- id: mode-model-link
  config:
    plan:
      provider: opencode-go
      model: deepseek-v4-pro
      reasoningEffort: high
    build:
      provider: opencode-go
      model: deepseek-v4.1-flash
      reasoningEffort: low
```

`reasoningEffort` is optional and must be an effort the model declares. A wrong
route is rejected by `/mode` before anything is written. Prefer no YAML at all?
Select the model in the composer and run `/mode pin`.

## Commands

| Command | Effect |
| --- | --- |
| `/mode` | Toggle plan ↔ build and switch to that mode's model |
| `/mode plan` / `/mode build` | Land in that mode and its model |
| `/mode pin` | Make the composer's current model the default of the mode you are in |
| `/mode pin plan` / `/mode pin build` | Same, for an explicit mode |
| `/mode reset` | Delete the stored pin, back to the bundle defaults |

`/mode`, `/mode plan`, `/mode build` and the pin verbs validate the target route
with `ctx.llm.resolveCallConfig` before switching, so a typo in the config cannot
put a dead route into the Session log. Everything is persisted as Session events
(`plan/mode`, `model/selection`), which is why it survives a restart.

## How it is built

A Host plugin only. `cordis.patch.yml` inserts one idle row; the plugin registers
`/mode` with `ctx.commands.register`, listens on `session/event` for `plan/mode`
changes (deferred one microtask, because the Session is still publishing), and
uses `configEditor.edit` for the pin. It never touches the DOM, the client
bundle, or `Shift+Tab`.

`autoPin: true` in the row config is opt-in: a model you pick by hand while
sitting in a mode becomes that mode's default.

## Compatibility

`engines.dsh`: `>=0.2.2-rc.1 <0.3.0`. The plugin relies on `commands`,
`sessionProjections`, `agents`, `llm`, `session/event` and the optional
`configEditor` service; a minor DSH bump may require a review of those surfaces.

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
`assets/mode-model-link.png` at 2×. Edit the HTML and re-render rather than
touching the PNG.

## License

MIT © Lucian Duong
