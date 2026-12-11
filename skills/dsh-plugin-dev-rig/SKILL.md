---
name: dsh-plugin-dev-rig
description: >
  Test a DeepSeek Harness plugin on an isolated copy of the live instance without
  ever restarting the live GUI. Use when editing/building a DSH plugin (especially
  a `link:`-installed one), when a restart broke the live instance, or before
  promoting a bundle change. Also for "test on a safe version instead" questions.
argument-hint: "[prepare|up|smoke|down]"
license: MIT
---

# /dsh-plugin-dev-rig — one safe copy, four commands

A restart issued from a session the gateway serves kills that session — that is
how live DSH breaks during plugin work. The fix is not "an older version" and not
"the desktop": it is a **separate instance** (own `DSH_HOME`, profile, port) of
the **same DSH version**. `D:\dsh` and ports 3081/3090/8080 are never touched.

```powershell
# from the plugin repo root
.\dev\staging.ps1 prepare
.\dev\staging.ps1 up
.\dev\staging.ps1 smoke
.\dev\staging.ps1 down
```

`npm test` first. Logs/token: `D:\dsh-stage\logs\live-copy-*`. `prepare` re-mirrors
the live profile bundle list; re-run it when that list changes. For the fresh-user
path add `-Variant published` (old published picker has no composer chip — that
is expected, not a failure).

Golden rules: never restart the gateway from the session it serves; never edit
an installed package to configure it (override from the profile patch); promote
only after a green smoke, and restart from outside the served session. Details:
`DEV.md`, `COMPATIBILITY.md` in the plugin repo.
