# SVG Icon Contract

## Canonical ownership

- Physical artwork lives in \`public/assets/icons/svg/\`.
- \`tools/generateIconRegistry.cjs\` scans the asset tree and generates \`src/lib/iconRegistry.generated.ts\`.
- \`src/game_icons.tsx\` is the runtime loading and rendering boundary.
- Never edit the generated registry manually. Run \`npm run generate:icon-registry\` after changing SVG files.

## Monochrome filled icons

Omit the child path's \`fill\` attribute. The outer \`GameIcon\` SVG supplies \`fill="currentColor"\`, so the artwork inherits the active text/theme colour. Do not write \`fill="null"\` and do not add redundant explicit white, black, or \`currentColor\` fills to every path.

## Outline icons

Use \`fill="none"\` and \`stroke="currentColor"\` where the geometry is outline-based. Avoid fixed stroke colours. Verify the artwork through \`GameIcon\`, not only by opening the standalone file.

## Intentional colour artwork

Multicolour artwork may retain semantic paint values only when the colours are intrinsic to the subject and must not follow the UI theme. Add the relative SVG path to \`EDITOR_SVG_EXCEPTIONS\` in \`tools/validateSvgIcons.cjs\` and record why it is an exception here. Exceptions do not permit opaque full-canvas backgrounds or invalid SVG paint values.

## Backgrounds and canvas

Monochrome UI icons must not contain a full-canvas background rectangle or path. The validator resolves inherited presentation attributes and inline style declarations before deciding whether full-canvas geometry is opaque. Embedded \`<style>\` elements are rejected for monochrome editor icons because their CSS can otherwise override theme-safe presentation attributes. The icon is placed on parchment, dark panels, and other surfaces; the surface belongs to the component, not the artwork.

## Lookup and duplicate names

Use \`<GameIcon category="editor" name="..."/>\` when the icon category is known. Category-scoped lookup resolves duplicate basenames deterministically. \`getIcon(category, name)\` follows the same contract. Existing category-less callers continue to resolve through the legacy flat map.

The generated \`ICON_ID_COLLISIONS\` export records repeated basenames for audit. Do not silently rename existing assets to resolve an unrelated collision.

## Validation

- \`npm run validate:assets\` also validates SVG structure, invalid \`fill="null"\`, opaque full-canvas backgrounds in editor icons, and fixed `--icon-fill` / `--icon-stroke` fallbacks across all categories, and hard-coded editor fill/stroke colours.
- \`npm run test:icons\` tests the validation rules, including library-wide theme-variable fallbacks, outline preservation, equivalent rectangle path syntax, stylesheet rejection, and a documented colour exception.
