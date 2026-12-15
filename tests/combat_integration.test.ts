// @ts-nocheck
import { describe, it, expect, beforeEach } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { deserializeBattleMap } from '../src/components/devkit/BattleMapEditor/persistence/battleMapSerializer';
import { validateBattleMap } from '../src/components/devkit/BattleMapEditor/persistence/battleMapValidator';
import { migrateBattleMap } from '../src/components/devkit/BattleMapEditor/persistence/battleMapMigration';
import { hydrateBattleMapToCombatGrid } from '../src/components/devkit/BattleMapEditor/persistence/battleMapToCombatGrid';
import { isMoveBlockedByWalls, checkLoS, findPath } from '../src/components/combat/combatUtils';

describe('Combat Integration v1 — BattleMap -> CombatGrid Adapter Unit Tests', () => {
  const mapPath = join(process.cwd(), 'public/assets/atlas/combat/combat_maps/canonical_integration_map.json');
  let rawJson: string;

  beforeEach(() => {
    rawJson = readFileSync(mapPath, 'utf-8');
  });

  describe('1. Loading & Schema Migration', () => {
    it('loads and validates the canonical integration test map file', () => {
      const parsed = deserializeBattleMap(rawJson);
      const validation = validateBattleMap(parsed);
      expect(validation.isValid).toBe(true);
      expect(validation.errors.length).toBe(0);

      const migrated = migrateBattleMap(parsed);
      expect(migrated.name).toBe('Canonical Integration Test Map');
      expect(migrated.dimensions.width).toBe(12);
      expect(migrated.dimensions.height).toBe(10);
    });

    it('produces a useful validation error for invalid map data', () => {
      const invalidMap = { name: '', dimensions: { width: 2, height: 2 } };
      const validation = validateBattleMap(invalidMap);
      expect(validation.isValid).toBe(false);
      expect(validation.errors.some(e => e.includes('Map name is empty'))).toBe(true);
      expect(validation.errors.some(e => e.includes('Map dimensions must be at least 4x4'))).toBe(true);
    });
  });

  describe('2. BattleMap -> CombatGrid Adapter Direct Conversion', () => {
    it('maps cell terrain identity (stone, grass, mud) into TacticalCell types', async () => {
      const map = migrateBattleMap(deserializeBattleMap(rawJson));
      const converted = await hydrateBattleMapToCombatGrid(map, '2014');

      expect(converted.grid.length).toBe(10);
      expect(converted.grid[0].length).toBe(12);

      // Verify stone, grass, mud terrain identity survival
      expect(converted.grid[0][0].type).toBe('stone');
      expect(converted.grid[0][1].type).toBe('stone');
      expect(converted.grid[2][2].type).toBe('grass');
      expect(converted.grid[2][4].type).toBe('mud');
      expect(converted.grid[5][5].type).toBe('floor'); // unpainted default
    });

    it('returns authored wall/door boundary segments in the adapter output', async () => {
      const map = migrateBattleMap(deserializeBattleMap(rawJson));
      const converted = await hydrateBattleMapToCombatGrid(map, '2014');

      expect(converted.walls).toBeDefined();
      expect(converted.walls.length).toBe(2);
      expect(converted.walls[0].type).toBe('wall');
      expect(converted.walls[1].type).toBe('door');
    });

    it('resolves explicit party spawn entry point without turning spawn tokens into active combatants', async () => {
      const map = migrateBattleMap(deserializeBattleMap(rawJson));
      const converted = await hydrateBattleMapToCombatGrid(map, '2014');

      // Entry point output
      expect(converted.partySpawnPos).toEqual({ x: 2, y: 2 });

      // Ensure player spawn token is NOT added as a monster combatant
      expect(converted.monsters.some(m => m.name === 'Party Spawn Point')).toBe(false);
    });

    it('returns null partySpawnPos if no player token or entrance marker exists', async () => {
      const map = migrateBattleMap(deserializeBattleMap(rawJson));
      const mapNoSpawn = {
        ...map,
        tokens: map.tokens.filter(t => t.type !== 'player'),
        portals: [],
        markers: []
      };
      const converted = await hydrateBattleMapToCombatGrid(mapNoSpawn, '2014');
      expect(converted.partySpawnPos).toBeNull();
    });

    it('resolves enemy tokens to CombatMonster objects referencing Atlas store data', async () => {
      const map = migrateBattleMap(deserializeBattleMap(rawJson));
      const converted = await hydrateBattleMapToCombatGrid(map, '2014');

      expect(converted.monsters.length).toBe(1);
      const goblin = converted.monsters[0];
      expect(goblin.name).toBe('Goblin Scout');
      expect(goblin.type).toBe('enemy');
      expect(goblin.x).toBe(8);
      expect(goblin.y).toBe(8);
      expect(goblin.hp).toBeGreaterThan(0);
    });

    it('reads spawn marker coordinates for partySpawnPos and excludes all marker and player tokens from monsters', async () => {
      const map = migrateBattleMap(deserializeBattleMap(rawJson));
      const mapWithMarkers = {
        ...map,
        tokens: [
          {
            id: 'marker-spawn-1',
            name: 'Party Spawn Marker',
            type: 'marker' as const,
            x: 8,
            y: 7,
            size: 'Medium' as const
          },
          {
            id: 'marker-note-1',
            name: 'Ambush Trigger',
            type: 'marker' as const,
            x: 4,
            y: 4,
            size: 'Medium' as const
          },
          {
            id: 'npc-ally-1',
            name: 'Scout Ally',
            index: 'tjwqogi3a4ual7lc',
            type: 'npc' as const,
            x: 6,
            y: 7,
            size: 'Medium' as const
          },
          ...map.tokens
        ]
      };

      const converted = await hydrateBattleMapToCombatGrid(mapWithMarkers, '2014');

      expect(converted.partySpawnPos).toEqual({ x: 8, y: 7 });
      expect(converted.monsters.some(m => m.id === 'marker-spawn-1' || m.id === 'marker-note-1' || m.id === 'pc-entry-1')).toBe(false);
      expect(converted.monsters.map(m => ({ id: m.id, type: m.type, isAlly: m.isAlly }))).toEqual([
        { id: 'npc-ally-1', type: 'npc', isAlly: true },
        { id: 'enemy-goblin-1', type: 'enemy', isAlly: false }
      ]);
    });

    it('preserves boundary edge doors without overwriting underlying cell terrain', async () => {
      const map = migrateBattleMap(deserializeBattleMap(rawJson));
      const converted = await hydrateBattleMapToCombatGrid(map, '2014');

      // Door exists as boundary edge
      const doorEdge = converted.walls.find(w => w.type === 'door');
      expect(doorEdge).toBeDefined();
      expect(doorEdge!.doorState).toBe('closed');

      // The cell itself is NOT converted to type 'door' - terrain is preserved
      expect(converted.grid[6][5].type).not.toBe('door');
    });

    it('preserves cell hazards and explicit portal definitions in adapter output', async () => {
      const map = migrateBattleMap(deserializeBattleMap(rawJson));
      // Add a structured hazard to cell (2, 2)
      map.terrain = map.terrain.map(t => {
        if (t.x === 2 && t.y === 2) {
          return {
            ...t,
            hazards: [{
              id: 'hz-fire-1',
              category: 'surface',
              type: 'fire',
              damageType: 'fire',
              trigger: 'on-enter'
            }]
          };
        }
        return t;
      });

      const converted = await hydrateBattleMapToCombatGrid(map, '2014');
      expect(converted.grid[2][2].hazards).toBeDefined();
      expect(converted.grid[2][2].hazards!.length).toBe(1);
      expect(converted.grid[2][2].hazards![0].type).toBe('fire');
      expect(converted.grid[2][2].hazards![0].damageType).toBe('fire');

      // Portals output
      expect(converted.portals).toBeDefined();
      expect(converted.portals!.length).toBe(1);
      expect(converted.portals![0].type).toBe('entrance');
    });
  });

  describe('3. Wall Semantics & Boundary Interactions', () => {
    it('treats walls as cell edge boundaries rather than globally blocking entire cells', async () => {
      const map = migrateBattleMap(deserializeBattleMap(rawJson));
      const converted = await hydrateBattleMapToCombatGrid(map, '2014');
      const walls = converted.walls;

      const fromSouth = { x: 5, y: 5 };
      const toNorth = { x: 5, y: 4 };
      const toEast = { x: 6, y: 5 };

      // Crossing horizontal wall segment boundary from (5,5) to (5,4) is blocked
      expect(isMoveBlockedByWalls(fromSouth, toNorth, walls)).toBe(true);

      // Moving sideways from (5,5) to (6,5) does not cross the horizontal segment
      expect(isMoveBlockedByWalls(fromSouth, toEast, walls)).toBe(false);

      // Verify that cell (5,5) is not globally blocked
      expect(converted.grid[5][5].type).not.toBe('wall');
    });

    it('blocks Line of Sight across wall boundaries and allows LoS through open doors', async () => {
      const map = migrateBattleMap(deserializeBattleMap(rawJson));
      const converted = await hydrateBattleMapToCombatGrid(map, '2014');
      const walls = converted.walls;

      const posA = { x: 5, y: 5 };
      const posB = { x: 5, y: 4 };

      expect(checkLoS(posA, posB, [], walls)).toBe(false);

      // Door boundary at x: 5, y: 6 (vertical line between (4,6) and (5,6))
      const doorWest = { x: 4, y: 6 };
      const doorEast = { x: 5, y: 6 };

      // Closed door blocks LoS and movement
      expect(checkLoS(doorWest, doorEast, [], walls)).toBe(false);
      expect(isMoveBlockedByWalls(doorWest, doorEast, walls)).toBe(true);

      // Open door allows LoS and movement
      const openWalls = walls.map(w => w.type === 'door' ? { ...w, doorState: 'open' } : w);
      expect(checkLoS(doorWest, doorEast, [], openWalls)).toBe(true);
      expect(isMoveBlockedByWalls(doorWest, doorEast, openWalls)).toBe(false);

      // Low-wall allows LoS (half cover) but blocks movement
      const lowWallList = [...walls, { id: 'h:1,1', orientation: 'horizontal', x: 1, y: 1, type: 'low-wall' }];
      expect(checkLoS({ x: 1, y: 1 }, { x: 1, y: 0 }, [], lowWallList)).toBe(true);
      expect(isMoveBlockedByWalls({ x: 1, y: 1 }, { x: 1, y: 0 }, lowWallList)).toBe(true);
    });

    it('pathfinding respects boundary wall crossings', async () => {
      const map = migrateBattleMap(deserializeBattleMap(rawJson));
      const runtime = await hydrateBattleMapToCombatGrid(map, '2014');

      const path = findPath({ x: 5, y: 5 }, { x: 5, y: 4 }, runtime.grid, [], { x: -1, y: -1 }, 'Medium', runtime.walls);
      expect(path).not.toBeNull();
      if (path) {
        expect(path.length).toBeGreaterThan(1);
      }
    });
  });
});
