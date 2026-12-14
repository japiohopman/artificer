# Artificer Architecture Status

> Living snapshot for human developers and coding agents. Update this document when architecture changes materially.

## Current direction

Artificer is a React/TypeScript application with domain-oriented Zustand stores, Atlas-backed data, Canvas-based tactical rendering, and a DevKit for authoring/testing content.

The current architectural priority is to keep **authoring tools separate from runtime systems** while reusing the same domain models and geometry rules wherever possible.

## State ownership & Ruleset Context

- `useGameStore` — runtime game/combat state and canonical campaign ruleset context (`ruleset: '2014' | '2024'`).
- `useUIStore` — UI/navigation state.
- `useWorldStore` — world/time/weather/discovery state.
- `useAtlasStore` — Atlas data and registries.
- `useInventoryStore` — domain command & controller layer for party inventory, equip/unequip, and transfers operating directly against canonical character state (`useCharacterStore`).
- Feature-local state — temporary editor/UI state that does not belong in global runtime stores.

### Character Panel Presentation Architecture
- **Shared Presentation Primitives**: `src/components/character/panel/` (`CharacterPanelBody`, `CharacterPanelAbilities`, `CharacterPanelSkills`, `CharacterPanelTraits`) forms the shared presentation foundation consumed by both `CreatorRightPanel` and runtime HUD `src/components/hud/CharacterPanel.tsx`.
- **CharacterStore Authority**: `useCharacterStore` owns active character state, stats, items, and proficiencies. No duplicate character state store exists.
- **Tab Availability**: Overview, Skills, and Traits tabs become available after Class selection.
- **Equipment Doll Domain**: `EquipmentDoll.tsx` remains strictly inside `src/components/character/equipment/`.

### Ruleset Context Ownership Contract & Audit Rule

- **Canonical Ruleset Owner:** `useGameStore` holds the single canonical ruleset identifier (`'2014'` or `'2024'`).
- **Canonical Resolution Boundary:** `getActiveRulesetContext(explicitRuleset?)` and `getRulesetVersionFolder(explicitRuleset?)` in `src/services/storageService.ts` form the single resolution boundary.
- **Ruleset Selection Rule:** *A ruleset selector is only meaningful when the selected ruleset controls the underlying canonical data/rules resolution.*
- **Versioned Domain Coverage:**
  - 2024 Species Foundation (`14/` vs `24/` — implemented / verified: All 9 PHB 2024 species and lineages: Dragonborn, Dwarf, Elf [Lineages: Drow, High Elf, Wood Elf], Gnome [Lineages: Forest, Rock], Goliath, Halfling, Human, Orc, Tiefling [Lineages: Abyssal, Chthonic, Infernal])
  - 2024 Class Foundation (`14/` vs `24/` — implemented / verified: All 12 core classes)
  - 2024 Class Levels / Features (`14/` vs `24/` — levels 1–20 implemented / verified for all 12 core classes)
  - 2024 Subclasses & Features (`14/` vs `24/` — 48/48 canonical subclasses fully audited and verified across all 12 core classes)
  - 2024 Backgrounds & Origins (`14/` vs `24/` — 16/16 PHB Origin Backgrounds, 10 Origin Feats in `/feats/json/24/origin-feats/`, ability score choice model [+2/+1 or +1/+1/+1], official markdown guides in `/ui/official/backgrounds/*.md`)
  - 2024 Feats Integration — Complete (`14/` vs `24/` — complete 75-feat catalogue across 10 Origin, 10 Fighting Style, 12 Epic Boon, and 43 General feats; index_24.json catalogue; strict ruleset isolation with zero silent cross-ruleset fallbacks)
  - 2024 Spells Catalogue & Runtime Integration — Complete (`14/` vs `24/` — complete 323 canonical SRD spell catalogue in `/spell/json/24/` synchronized with `index_24.json`; strict ruleset isolation with zero silent cross-ruleset fallbacks; canonical sprite manifest resolution and pure AOE geometry)
  - 2024 Equipment, Starting Equipment, Proficiencies, Derived Calculations, Rules & Tables — Complete (`14/` vs `24/` — complete 679 equipment records in `/equipment/json/24/` with strict ruleset isolation; starting equipment resolved from versioned class/background datasets; proficiencies & derived calculations evaluated dynamically; rules and tables backed by ruleset-aware `fetchRuleData` and `fetchTableData` loaders)
- **Unversioned / Missing 2024 Datasets:** See `docs/audits/ruleset-2024-gap-analysis.md`.
- **Character Persistence Relationship:** `Character.ruleset` remains saved character metadata. Loading character saves into slots does not alter the active global game ruleset. Activating a character session (`setActiveCharacter` / `setMainCharacter`) explicitly synchronizes `useGameStore.ruleset` to the character's ruleset.

Do not recreate the old monolithic store pattern.

## Tactical systems

`CombatGrid` is the runtime tactical representation. It is not the map-authoring editor.

The integration relationship is established:

```text
BattleMapEditor
      ↓
BattleMap authoring JSON (public/assets/atlas/combat/combat_maps/)
      ↓
loader (battleMapStorage.ts)
      ↓
adapter (battleMapToCombatGrid.ts)
      ↓
CombatTester / runtime combatState
      ↓
CombatGrid
```

### Integration & Boundary Rules
- **Authoring Source:** `public/assets/atlas/combat/combat_maps/` holds canonical JSON authoring files.
- **Loader Ownership:** `battleMapStorage.ts` owns server map fetching, validation, and migration.
- **Atlas Hydration Boundary (#436):** `hydrateBattleMapToCombatGrid()` resolves every non-player/non-marker token against `fetchMonsterList(activeRuleset)` and the full `fetchMonsterData(index, activeRuleset)` record before runtime conversion. Legacy aliases and cross-ruleset IDs are accepted only when they resolve to exactly one active-ruleset Atlas record; saved MapToken IDs are not rewritten.
- **Pure Adapter Ownership:** `battleMapToCombatGrid.ts` converts the authoring map plus an explicit token-ID → full Atlas-record map into `TacticalCell[][]` and `CombatMonster[]`. It does not read the Atlas store, fetch data, or invent generic monster HP, ability scores, AC, movement, or attacks.
- **Wall Semantics:** Walls are represented as boundary line segments in `combatState.walls`, keeping cells navigable while enforcing physical edge collisions for movement and line-of-sight.
- **Terrain Semantics:** Authoring cell terrain types (stone, grass, wood, mud, water, ice, etc.) survive conversion into `TacticalCell.type`.
- **Hostile Monster Turns (#418):** `executeMonsterTurn` consumes canonical `combatState.walls` for pathfinding and line-of-sight, resolves attack ranges from canonical Atlas equipment records (respecting `thrown` and reach), forbids wall-penetrating attacks, and prevents duplicate/stale turn advancement.

The Battle Map Editor may contain authoring-only information such as DM notes, hidden objects, layers, generator metadata and editing state. Runtime combat should receive only the information it needs.

## Battle Map Editor

The editor lives under:

```text
src/components/devkit/BattleMapEditor/
```

`BattleMapEditor.tsx` is the composition root. Supporting code belongs in the module's `components`, `state`, `types`, `tools`, `rendering`, `geometry`, `commands` and `persistence` areas as appropriate.

- **Status & In-Progress Contracts:** The editor provides working canvas authoring, command history (undo/redo), wall/door snapping, and terrain painting. In Issue #369, the spatial foundation transitions to **BattleMap v2**: explicit four-direction boundary spines (`MapEdge`), non-destructive door edge toggling, structured cell hazards, explicit portals, and unified CombatTester loading.
- **Authoritative Specification:** See [`docs/architecture/BATTLE_MAP_V2_SPECIFICATION.md`](./architecture/BATTLE_MAP_V2_SPECIFICATION.md) and [`docs/modules/mapEditor.md`](./modules/mapEditor.md) for the complete data model, boundary rules, and migration contracts.

## Geometry rule

Walls are represented as geometry between cells, not as ordinary blocked cells. This is required for consistent doors, line-of-sight, collision, pathfinding and future lighting/cover calculations.

## Agent rules

1. Inspect existing stores, services and runtime components before introducing new infrastructure.
2. Reuse existing Atlas/asset registries instead of creating parallel registries.
3. Do not move authoring state into global runtime stores without a documented reason.
4. Do not duplicate CombatGrid rules inside the editor.
5. Treat placeholder UI as incomplete functionality.
6. Update the relevant module documentation when a design decision changes.
7. Focus implementation work strictly on assigned GitHub Issues.
8. Use `docs/PROGRESS.md` for project-level status, not speculative task lists.
