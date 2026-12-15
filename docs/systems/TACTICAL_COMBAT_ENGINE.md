# ⚔️ Tactical Combat Engine

The Tactical Combat Engine is the **runtime** system for resolving grid-based encounters. It consumes canonical game/Atlas data and presents tactical movement, positioning, initiative and combat interactions.

> **Authoring boundary:** `BattleMapEditor` creates and edits battle-map authoring data. `CombatGrid` is the runtime tactical view. The editor is not a second combat engine.

## Status

**Implemented foundation / actively evolving.** The current tactical implementation provides the grid, Canvas-based rendering, token presentation, movement/pathfinding foundations, initiative and several spatial utilities. Advanced combat automation and some rule integration remain work in progress.

Do not document a feature as implemented solely because a UI placeholder or prototype exists.

## Data integrity

Combat entities and mechanical definitions should resolve from the canonical Atlas/runtime data. Avoid hard-coded monster, spell, equipment or ability definitions in UI components.

## Monster artwork roles

Atlas enemy records expose two different visual assets: `image` is tactical top-down token artwork, while `imageUrl` is the full portrait/illustration. The combat runtime preserves these roles as:

- `CombatMonster.tokenUrl`: artwork rendered on the tactical board by `CombatGrid` / `Token`.
- `CombatMonster.imageUrl` (with `portraitUrl` as its explicit alias): portrait artwork used by the hostile roster and MonsterProfile surfaces.
- Legacy records containing only one artwork URL remain usable: token-path URLs are treated as token art, and a lone portrait falls back as the board image only when no token art exists.

`useGameStore.addMonsterToCombat()` is the normalization boundary for both Atlas records and older combatant shapes. It preserves the canonical Atlas index and must never silently relabel token art as a full portrait or vice versa. Profile lookup uses that canonical index, never the broad creature type.

## Spatial model

The current tactical convention is:

- Square grid
- 32 × 20 default battle area where applicable
- 5 ft per cell
- Integer `[x, y]` coordinates
- Canvas for high-frequency map rendering
- React for token/UI overlays

The exact map dimensions should eventually come from the loaded battle-map definition rather than being treated as a universal runtime constant.

## Rendering architecture

`CombatGrid` uses a hybrid rendering model:

```text
Canvas
├── grid
├── terrain
├── walls / doors
├── spatial highlights
└── other high-frequency map visuals

React
├── tokens
├── token interaction
├── animation
└── surrounding combat UI
```

Do not create a React component for every grid cell.

## Movement and pathfinding

The tactical layer uses grid-based movement and A* pathfinding foundations. Movement must respect the active actor's speed and the map's blocking geometry.

Closed doors and blocking walls must prevent movement where appropriate.

Pathfinding and coordinate utilities should remain reusable and independent from React presentation.

## Doors, walls and geometry

Runtime combat should consume the map's semantic wall/door geometry.

The Battle Map Editor represents walls as segments between cells and doors as entities attached to wall geometry. The runtime adapter is responsible for translating that authoring model into the representation required by combat.

This distinction is important for:

- collision
- line of sight
- pathfinding
- door interaction
- cover
- future lighting

## Line of sight and fog of war

The tactical system has spatial visibility foundations including line-of-sight calculations and fog-of-war presentation.

LoS geometry should be based on actual blocking walls/doors rather than a purely visual approximation.

Fog of War has both an authoring concern (map layer) and a runtime concern (what the player can currently see). Keep those concerns separate.

## Initiative

Combat uses an initiative order and active-turn concept. Initiative is a runtime combat concern and should not be stored as editor state.

- **Pre-combat vs. mid-combat enrollment:** Combatants added before `startCombat()` remain queued in `combatState.monsters` and enter `initiativeOrder` when `startCombat()` rolls initiative. Living combatants added via `addMonsterToCombat()` or `spawnMonster()` while an encounter is already active roll initiative through the same canonical `1d20 + Dexterity modifier` path and are inserted strictly into the remaining turn slice (after `activeTurnIndex`) without interrupting the current actor or invalidating pending turn callbacks.
- **Encounter replacement (`loadCombatMap`):** Replacing the combat map (such as via `CombatTester.handleLoadCustomMap`) clears stale `initiativeOrder`, `activeTurnIndex`, `activeConditions`, and `victoryXp`, invalidates pending turn callbacks, preserves the authored `partySpawnPos` across `startCombat()` (reset on `completeCombat()`), and re-initializes initiative if combat mode is already active.

- **Playable recruited allies:** A recruited ally may have a temporary Character record marked `isCombatOnlyAlly` in `useCharacterStore` and one matching allied `CombatMonster` token with the same runtime ID in `useGameStore`. The Character record supplies the normal action HUD, equipment, spell and action-economy data; the monster token remains canonical for encounter coordinates, visibility, movement, hostile target selection and combat HP synchronization. Temporary records are excluded from party staging and cleaned up on token removal, map replacement and encounter completion. Ally turns remain player-controlled and never dispatch hostile AI.
- **BattleMap Editor deployment:** `BattleMapEditor.handleBakeToRuntime` uses `loadCombatMap()` with the adapter's normalized walls and authored `partySpawnPos`, so editor deployment follows the same encounter-replacement lifecycle as CombatTester map loading.

Future work includes stricter action/turn validation and richer combatant state.

## Combat state

`useGameStore` owns transient combat/session state. The exact shape is implementation-owned and should not be copied into documentation as a second schema. When the runtime model changes, update this document and the canonical TypeScript types together.

The editor's persisted `BattleMap` schema is intentionally different from combat runtime state.

## AI combat

Automated enemy tactical behaviour is integrated into the runtime combat loop (`executeMonsterTurn` in `useGameStore.ts`):

- **Active Encounter Awareness:** In active combat (`startCombat`), participating hostile combatants are in gevecht awareness. Turns are not lost or restricted to 90° view-cone patrol rotations.
- **Physical Edge Obstruction:** Boundary edges and closed doors (`combatState.walls`) physically obstruct Line of Sight (`checkLoS`) and pathfinding (`findPath`). Active combat allows pathfinding around obstacles toward player coordinates, but **never** grants line of sight through walls or closed doors.
- **Edge-Aware Pathfinding:** `findPath` takes `combatState.walls` and normalized creature footprints (Small normalized to Medium $1 \times 1$ footprint, Large $2 \times 2$ footprint) to navigate corridors and doorways.
- **Canonical Atlas Attack & Equipment Resolution:** Monster actions are filtered strictly for valid attack definitions (`action.damage[0]?.damage_dice`). Non-attack traits (e.g. *Nimble Escape*, *Aggressive*) are rejected. Normal attack ranges are resolved from canonical Atlas equipment records (`range.normal / 5`), respecting properties such as `thrown` (e.g. Javelin 30 ft = 6 cells) and reach. Missing attacks or damage values are never fabricated.
- **Fresh LoS Verification Before Attack:** Attacks are only permitted if a fresh `checkLoS(monster, target, grid, walls)` evaluates to true. Enemies cannot strike or shoot through solid boundary walls or closed doors.
- **Turn Lifecycle Safeguards:** Asynchronous turn advancement and timers are guarded locally against stale callbacks, deceased actors (`hp <= 0`), ended encounters, or duplicate `nextTurn` increments. Removing the active combatant (`removeMonsterFromCombat`) automatically initializes and dispatches the turn for the incoming actor in the initiative order without stalling combat.

## Area of effect

AOE targeting for cones, spheres and lines is planned as part of the tactical rules layer. Geometry utilities should be pure and testable and should eventually be shared by the runtime UI and rule resolution.

## Runtime map loading

The intended flow is:

```text
Saved BattleMap
      ↓
validation / deserialization
      ↓
BattleMap → combat adapter
      ↓
combat runtime state
      ↓
CombatGrid
```

The adapter is the boundary between editor-only authoring data and runtime combat data.

## Development priorities

1. Keep spatial conventions consistent.
2. Keep combat rules out of presentation components.
3. Reuse Atlas data instead of duplicating definitions.
4. Separate map authoring from combat runtime.
5. Make geometry utilities deterministic and testable.
6. Add advanced AI/rules only after the runtime state model can support them cleanly.

---

**Related documentation:**

- `docs/modules/mapEditor.md` — Battle Map authoring architecture
- `docs/modules/tactical_combat_blueprint.md` — tactical roadmap/research
- `docs/systems/DATA_FLOW.md` — application state/data flow
- `docs/ARCHITECTURE_STATUS.md` — current architectural contract for agents
