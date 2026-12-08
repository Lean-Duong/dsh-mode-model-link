# Install

Requirements: DSH `>=0.2.2-rc.1 <0.3.0`, Node 20+, a profile whose `dsh.profile.bundles`
you may extend. Installing touches nothing outside that profile.

The agent-grade, failure-mode-aware instructions live in [AGENTS.md](AGENTS.md).
This page is the short human version.

## Route A — agent tool inside DSH

```text
plugin_manager({ action: "install_bundle",
  target: "git+https://github.com/Lean-Duong/dsh-mode-model-link.git#<commit>" })
```

## Route B — CLI

```powershell
dsh plugin --profile <profile> add "git+https://github.com/Lean-Duong/dsh-mode-model-link.git#<commit>"
```

Then append `"dsh-mode-model-link"` to `dsh.profile.bundles` in
`$DSH_HOME/profiles/<profile>/package.json` — `dsh plugin` forwards to pnpm and
does not register the bundle itself.

## Route C — GUI

Plugins → Discover → Custom plugin indexes → add
`https://raw.githubusercontent.com/Lean-Duong/dsh-mode-model-link/main/index.json`,
then Install on the card.

## `<commit>`

Take it from `versions[0].source.commit` of that index, or:

```powershell
git ls-remote --tags https://github.com/Lean-Duong/dsh-mode-model-link.git refs/tags/v1.0.0
```

Never install from `main` or a branch name.

## After installing

1. Configure the two model targets (see [README](README.md#configure-the-two-targets));
   the shipped pair is an example.
2. Restart DSH — rows and commands are composed at boot.
3. Verify:

```powershell
dsh --profile <profile> --dump-config | Select-String -Context 0,4 'mode-model-link'
```

and in a **new** session: `/mode plan`, `/mode build`, `/mode pin`, `/mode reset`.

## Verify without disturbing an existing profile

Install into a throwaway profile and inspect its composed tree — no session is
started:

```powershell
dsh plugin --profile probe add "git+https://github.com/Lean-Duong/dsh-mode-model-link.git#<commit>"
# add "dsh-mode-model-link" to probe's dsh.profile.bundles, then:
dsh --profile probe --dump-config | Select-String 'mode-model-link'
```

Delete `$DSH_HOME/profiles/probe` afterwards.

## Uninstall

```text
plugin_manager({ action: "set_bundle", target: "dsh-mode-model-link", enabled: false })
```

or `dsh plugin --profile <profile> remove dsh-mode-model-link`, then remove the
name from `dsh.profile.bundles` and restart. Run `/mode reset` first if you used
`/mode pin`, so the override row is deleted instead of left behind.
