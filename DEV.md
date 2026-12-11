# Safe plugin dev — moved to dsh-devrig

Dev/test now lives in a **separate bundle**, not in this repo:

`E:\GitHub\configs\dsh\bundles\dsh-devrig` → skill `/devrig` (`README.md`, `skills/devrig/SKILL.md`).

It boots an isolated instance of the **same installed DSH version** (separate `DSH_HOME`, profile, port) and prints a token URL you can open and keep using — never restarting or modifying the live GUI.

```powershell
$p = 'E:\GitHub\plugins\dsh-model-per-mode'
& 'E:\GitHub\configs\dsh\bundles\dsh-devrig\lib\staging.ps1' prepare -Project $p
& 'E:\GitHub\configs\dsh\bundles\dsh-devrig\lib\staging.ps1' up      -Project $p -Open
& 'E:\GitHub\configs\dsh\bundles\dsh-devrig\lib\staging.ps1' smoke   -Project $p
& 'E:\GitHub\configs\dsh\bundles\dsh-devrig\lib\staging.ps1' down    -Project $p
```

The dev link variant shows the composer chip; `-Variant published` checks the pinned published install (header-only picker — no composer chip is expected). Run `npm test` for unit checks before staging. To promote, copy the tested package into the live profile and restart the gateway **from outside a session it serves**. See [COMPATIBILITY.md](COMPATIBILITY.md) for measured results.
