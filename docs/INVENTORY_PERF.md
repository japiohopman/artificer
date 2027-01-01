# Inventory performance notes

## Root cause
`EquipmentSprite` prefers sprite sheets. Anything not `status: READY` falls back to full images under `public/assets/atlas/equipment/images/`.

Several of those images are 1.0–1.7 MB. Opening an inventory that includes them used to:
1. Decode each full-resolution webp
2. Run green-screen chroma key over every pixel on the main thread (`ChromaKeyImage`)

Sprite sheets that *do* exist are healthy: 1024×1024 webp, 4×4 cells (~25–45 KB per sheet).

## Code fixes (branch `fix/inventory-chroma-perf`)
- **Shared image cache** – same sprite sheet is only decoded once for many cells
- **Downscale before chroma** – inventory path caps pixel work at 256px longest edge (`maxProcessSize`)
- **No per-cell dimension probe** – sheets are known 1024×1024; crop math is instant
- **Compress script** – `scripts/compress-equipment-images.mjs` rewrites outliers in place

## Coverage today
READY (sprite path): core weapons, armor, starter packs, many spellcasting foci.
PLANNED (fallback path): most tools, ammo, extra adventuring gear, personal items.

## Fix order
1. **Ship code path** (this PR) – cache + downscale chroma
2. **Compress outliers** locally:
   ```bash
   node scripts/compress-equipment-images.mjs
   node scripts/compress-equipment-images.mjs --apply
   # optional: npm i -D sharp
   ```
3. **Fill PLANNED cells** – tools, arrow/bolt/quiver, lantern, chest, etc.; set `status: 'READY'`
4. **Inspect-only full size** – grid stays on 256px path; full image only in inspect modal

Do not delete originals until thumbs + sprites cover the hot path.
