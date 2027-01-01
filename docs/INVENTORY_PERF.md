# Inventory performance notes

## Root cause
`EquipmentSprite` prefers sprite sheets. Anything not `status: READY` falls back to full images under `public/assets/atlas/equipment/images/`.

Several of those images are 1.0–1.7 MB (e.g. bagpipes, ball_bearings, apparatus_of_the_crab, armor_of_invulnerability). Opening an inventory that includes them loads multiple large webps at once.

Sprite sheets that *do* exist are healthy: 1024×1024 webp, 4×4 cells (~25–45 KB per sheet).

## Coverage today
READY (sprite path): core weapons, armor, starter packs, many spellcasting foci.
PLANNED (fallback path): most tools, ammo, extra adventuring gear, personal items.

## Fix order
1. **Compress outliers** – anything in `equipment/images/` over ~100 KB should be re-encoded (target ≤80 KB, or 256 px max edge for inventory thumbs).
2. **Fill PLANNED cells** – tools, arrow/bolt/quiver, lantern, chest, etc. in existing sheets; set `status: 'READY'`.
3. **Lazy / inspect-only full size** – grid uses sprite or thumb only; full image only on inspect.
4. **Optional thumbs dir** – `equipment/images/thumbs/` + prefer that in `normalizeImageUrl` for list views.

## Local compress sketch
```bash
# requires cwebp or sharp
find public/assets/atlas/equipment/images -name '*.webp' -size +100k -print
# then re-encode / generate thumbs
```

Do not delete originals until thumbs + sprites cover the hot path.
