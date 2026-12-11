# Install

Requirements: DSH `>=0.2.2-rc.1 <0.3.0`, Node 20+, a profile whose `dsh.profile.bundles`
you may extend. Installing touches nothing outside that profile.

The agent-grade, failure-mode-aware instructions live in [AGENTS.md](AGENTS.md).
This page is the short human version.

## Route A — agent tool inside DSH

```text
plugin_manager({ action: "install_bundle",
  target: "git+https://github.com/Lean-Duong/dsh-model-per-mode.git#<commit>" })
```

## Route B — CLI

```powershell
dsh plugin --profile <profile> add "git+https://github.com/Lean-Duong/dsh-model-per-mode.git#<commit>"
```

Then append `"dsh-model-per-mode"` to `dsh.profile.bundles` in
`$DSH_HOME/profiles/<profile>/package.json` — `dsh plugin` forwards to pnpm and
does not register the bundle itself.

## Route C — GUI

Plugins → Discover → Custom plugin indexes → add
`https://raw.githubusercontent.com/Lean-Duong/dsh-model-per-mode/main/index.json`,
then Install on the card.

## `<commit>`

Take it from `versions[0].source.commit` of that index, or:

```powershell
git ls-remote --tags https://github.com/Lean-Duong/dsh-model-per-mode.git refs/tags/v1.1.0
```

Never install from `main` or a branch name.

## After installing

1. Configure the modes (see [README](README.md#configure-the-modes)); the shipped
   four are examples.
2. Restart DSH — rows and commands are composed at boot.
3. Verify:

```powershell
dsh --profile <profile> --dump-config | Select-String -Context 0,4 'model-per-mode'
```

and in a **new** session: `/mode list` (or `/mode help`), `/mode <mode-id>`
(or its display label), `/mode plan`, `/mode build`, `/mode pin`, `/mode reset`.
With the client bundle composed, the mode picker chip appears at the left end of
the chat input box (set `chipPlacement: header` in the profile patch to put it
back on the session header, or `both` for both).

What a user actually types day to day, and what the chip does, is in
[README → Quick start: switching in chat](README.md#quick-start-switching-in-chat)
(Vietnamese: [README.vi.md → Dùng nhanh trong chat](README.vi.md#dùng-nhanh-trong-chat)).

## Verify without disturbing an existing profile

Install into a throwaway profile and inspect its composed tree — no session is
started:

```powershell
dsh plugin --profile probe add "git+https://github.com/Lean-Duong/dsh-model-per-mode.git#<commit>"
# add "dsh-model-per-mode" to probe's dsh.profile.bundles, then:
dsh --profile probe --dump-config | Select-String 'model-per-mode'
```

Delete `$DSH_HOME/profiles/probe` afterwards.

## Uninstall

```text
plugin_manager({ action: "set_bundle", target: "dsh-model-per-mode", enabled: false })
```

or `dsh plugin --profile <profile> remove dsh-model-per-mode`, then remove the
name from `dsh.profile.bundles` and restart. Run `/mode reset` first if you used
`/mode pin`, so the override row is deleted instead of left behind.
