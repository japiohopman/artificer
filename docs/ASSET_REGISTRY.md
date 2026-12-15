# Artificer Asset Registry

## Overview
This registry tracks all non-code assets used in the project, including sounds, images, and data schemas.

## Sounds
- **Location**: `public/assets/sounds/`
- **Structure**:
  - `system/`: UI, notifications, menus.
  - `voice/`: NPC and PC voice lines.
  - `sfx/`: Magic, combat, environment effects.
  - `creatures/`: Monster sounds.
  - `ambient/`: Background loops (Nature, Caves, Taverns).
  - `music/`: Thematic tracks.

## Atlas Data (JSON)
- **Location**: `public/assets/atlas/`
- **Key Domains**:
  - `enemies/`: Monster stats and traits.
  - `equipment/`: Items, weapons, and armor.
  - `spell/`: Magic definitions.
  - `maps/`: Tactical and world maps.

## Images
## Icons
- **Canonical artwork location**: `public/assets/icons/svg/`.
- **Generated registry**: `src/lib/iconRegistry.generated.ts`, created by `tools/generateIconRegistry.cjs`.
- **Runtime renderer**: `GameIcon` in `src/game_icons.tsx`; use category-scoped names when the category is known.
- **Contract**: monochrome filled artwork inherits `currentColor`; outline artwork uses `fill="none"` and `stroke="currentColor"`; intentionally multicolour assets must be documented exceptions.
- **Validation**: `tools/validateSvgIcons.cjs`, invoked through `npm run validate:assets`.
- **Detailed guidance**: `docs/ICON_SVG_CONTRACT.md`.
- Generated files must never be edited manually.
- **Characters**: `public/assets/atlas/characters/`
- **Items**: `public/assets/atlas/equipment/images/`
- **Monsters**: `public/assets/atlas/enemies/images/`

## Tracking & Quality
- **Validation**: Run `npm run validate:assets` to check path integrity.
- **Normalization**: Assets should use `snake_case` filenames and `.webp` or `.png` formats for images.
