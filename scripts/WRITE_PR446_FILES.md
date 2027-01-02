# PR #446 — local materialize (required before CI goes green)

The empty/placeholder `tests/combat_hud_layout.test.ts` must be restored, and ActionPanel needs the spendable consume fix.

```powershell
git checkout fix/features-hud-and-2024-suffix
git pull

node scripts/restore-combat-hud-test.mjs
node scripts/apply-pr446-ci-fixes.mjs

git add tests/combat_hud_layout.test.ts src/components/hud/game/ActionPanel.tsx src/lib/tokenActionHud.ts
git commit -m "fix: restore HUD test + safe Features consume"
git push
```

Expected:
- `Wrote tests/combat_hud_layout.test.ts` with many chars
- `OK ActionPanel Features consume`
- test contains `RADIAL_ACTIONS[6]`
- ActionPanel contains `spendable`
