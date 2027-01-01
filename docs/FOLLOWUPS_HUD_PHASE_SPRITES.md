# Follow-ups: HUD features, phase gate, sprites

## Manual smoke test (2024 features in combat)
1. Create a **2024** Fighter (or Rogue) level 1.
2. Confirm the sheet lists features with real descriptions (Second Wind / Sneak Attack — not empty stubs).
3. Enter combat on a map; on the token radial open **Features**.
4. Selecting a feature logs the use and spends the inferred action economy (bonus / reaction / action).

Run after applying `node scripts/apply-feature-2024-suffix-strip.mjs` on `main` (strips `_2024` when resolving `json/24/` paths).

## Phase Safety Gate
`.github/workflows/phase-safety-gate.yml` requires every PR body to include:
- Sections: Phase, Goal, Scope completed, Safety / architecture, Verification, Data / content integrity, Documentation, Definition of Done
- An issue link: `Closes #N` / `Refs #N` / etc.

Quick fix PRs without that template fail **Validate phase contract**. Use the template or open a tracking issue first.

## PLANNED inventory sprites
`src/lib/inventoryVisuals/spriteManifest.ts` marks many tools/ammo/gear as `PLANNED` (no sheet row/col). Those still hit the chroma-key fallback path. After compression + ChromaKey downscale, remaining lag is mostly unmapped sheet cells — prioritize high-frequency starter-kit items when painting the next sheet.
