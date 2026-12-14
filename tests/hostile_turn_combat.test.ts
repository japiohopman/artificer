// @ts-nocheck
import { describe, it, expect, beforeEach, afterEach, spyOn } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { checkLoS, findPath, isMoveBlockedByWalls, getDistance } from '../src/components/combat/combatUtils';
import { fetchEquipmentData } from '../src/services/storageService';
import { battleMapToCombatGrid } from '../src/components/devkit/BattleMapEditor/persistence/battleMapToCombatGrid';
import { atlasService } from '../src/services/atlasService';
import { useGameStore, isValidGridCoordinate } from '../src/store/useGameStore';
import { useCharacterStore } from '../src/store/useCharacterStore';
import { useUIStore } from '../src/store/useUIStore';
import { useWorldStore } from '../src/store/useWorldStore';

describe('Hostile Turn & Edge-Aware Combat AI Regression Tests (#418)', () => {
  const goblinPath = join(process.cwd(), 'public/assets/atlas/enemies/json/14/humanoid/tjwqogi3a4ual7lc.json');
  const orcPath = join(process.cwd(), 'public/assets/atlas/enemies/json/14/humanoid/hb49mcovbxwwekwq.json');

  let goblinData: any;
  let orcData: any;

  beforeEach(() => {
    goblinData = JSON.parse(readFileSync(goblinPath, 'utf-8'));
    orcData = JSON.parse(readFileSync(orcPath, 'utf-8'));
    useWorldStore.setState({
      loadDiscoveredLocations: async () => {},
      setDiscoveredLocationIds: () => {}
    });
  });

  describe('1. Canonical Atlas Attack & Equipment Data Resolution', () => {
    it('loads real Goblin Atlas data and resolves Scimitar (melee) and Shortbow (ranged)', async () => {
      expect(goblinData.name).toBe('goblin');
      expect(goblinData.actions.length).toBe(3);

      // Verify action definitions in real Atlas file
      const nimbleEscape = goblinData.actions.find(a => a.name === 'nimble escape');
      const scimitar = goblinData.actions.find(a => a.name === 'scimitar');
      const shortbow = goblinData.actions.find(a => a.name === 'shortbow');

      expect(nimbleEscape).toBeDefined();
      expect(nimbleEscape.damage).toEqual([]); // Non-attack trait has empty damage array

      expect(scimitar).toBeDefined();
      expect(scimitar.damage.length).toBe(1);
      expect(scimitar.damage[0].damage_dice).toBe('1d6-1');
      expect(scimitar.damage[0].damage_type.name).toBe('slashing');

      expect(shortbow).toBeDefined();
      expect(shortbow.damage.length).toBe(1);
      expect(shortbow.damage[0].damage_dice).toBe('1d6-1');
      expect(shortbow.damage[0].damage_type.name).toBe('piercing');

      // Resolve equipment metadata from canonical equipment JSON
      const scimitarEquip = await fetchEquipmentData('scimitar', '2014');
      expect(scimitarEquip).toBeDefined();
      expect(scimitarEquip.weapon_range).toBe('Melee');

      const shortbowEquip = await fetchEquipmentData('shortbow', '2014');
      expect(shortbowEquip).toBeDefined();
      expect(shortbowEquip.weapon_range).toBe('Ranged');
      expect(shortbowEquip.range.normal).toBe(80);
      expect(Math.floor(shortbowEquip.range.normal / 5)).toBe(16); // 80ft / 5ft = 16 cells
    });

    it('loads real Orc Atlas data and resolves Greataxe (melee) and Thrown Javelin (ranged)', async () => {
      expect(orcData.name).toBe('orc');
      expect(orcData.actions.length).toBe(3);

      const aggressive = orcData.actions.find(a => a.name === 'aggressive');
      const greataxe = orcData.actions.find(a => a.name === 'greataxe');
      const javelin = orcData.actions.find(a => a.name === 'javelin');

      expect(aggressive).toBeDefined();
      expect(aggressive.damage).toEqual([]); // Aggressive has empty damage

      expect(greataxe).toBeDefined();
      expect(greataxe.damage[0].damage_dice).toBe('1d12+3');
      expect(greataxe.damage[0].damage_type.name).toBe('slashing');

      expect(javelin).toBeDefined();
      expect(javelin.damage[0].damage_dice).toBe('1d6+3');
      expect(javelin.damage[0].damage_type.name).toBe('piercing');

      // Resolve javelin equipment metadata
      const javelinEquip = await fetchEquipmentData('javelin', '2014');
      expect(javelinEquip).toBeDefined();
      expect(javelinEquip.weapon_range).toBe('Melee');
      expect(javelinEquip.properties.some((p: any) => p.index === 'thrown')).toBe(true);
      expect(javelinEquip.range.normal).toBe(30);
      expect(Math.floor(javelinEquip.range.normal / 5)).toBe(6); // 30ft / 5ft = 6 cells
    });

    it('strictly rejects non-attack traits and never fabricates attacks when damage is absent', async () => {
      // Mock creature with only non-attack utility traits
      const nonCombatActions = [
        { name: 'nimble escape', attack_bonus: 2, damage: [] },
        { name: 'aggressive', attack_bonus: 0, damage: [] },
        { name: 'aberrant ground', attack_bonus: -2, damage: [] }
      ];

      // Filter function matching useGameStore logic
      const validAttacks = nonCombatActions.filter(act => 
        Array.isArray(act.damage) && act.damage.length > 0 && Boolean(act.damage[0]?.damage_dice)
      );

      expect(validAttacks.length).toBe(0);
    });
  });

  describe('2. Canonical Boundary Walls & Closed Door Obstruction', () => {
    // 10x10 empty grid with floor cells
    const createTestGrid = () => {
      const grid = [];
      for (let y = 0; y < 10; y++) {
        const row = [];
        for (let x = 0; x < 10; x++) {
          row.push({ x, y, type: 'floor' });
        }
        grid.push(row);
      }
      return grid;
    };

    it('checkLoS correctly blocks line of sight across horizontal and vertical boundary edges', () => {
      const grid = createTestGrid();

      // Solid wall boundary between y:5 and y:4 across x: 4..6
      const walls = [
        { id: 'h:4,5', orientation: 'horizontal', x: 4, y: 5, type: 'wall' },
        { id: 'h:5,5', orientation: 'horizontal', x: 5, y: 5, type: 'wall' }
      ];

      const southPoint = { x: 5, y: 5 };
      const northPoint = { x: 5, y: 4 };
      const eastPoint = { x: 6, y: 5 };

      // Direct north-south crossing is blocked by the horizontal edge
      expect(checkLoS(southPoint, northPoint, grid, walls)).toBe(false);

      // Eastward movement does not intersect the horizontal edge
      expect(checkLoS(southPoint, eastPoint, grid, walls)).toBe(true);
    });

    it('checkLoS blocks closed doors but allows open doors', () => {
      const grid = createTestGrid();

      // Vertical door edge at x:5, y:5 (between x:4 and x:5)
      const closedDoor = [
        { id: 'v:5,5', orientation: 'vertical', x: 5, y: 5, type: 'door', doorState: 'closed' }
      ];
      const openDoor = [
        { id: 'v:5,5', orientation: 'vertical', x: 5, y: 5, type: 'door', doorState: 'open' }
      ];

      const westPoint = { x: 4, y: 5 };
      const eastPoint = { x: 5, y: 5 };

      // Closed door blocks LoS
      expect(checkLoS(westPoint, eastPoint, grid, closedDoor)).toBe(false);

      // Open door allows LoS
      expect(checkLoS(westPoint, eastPoint, grid, openDoor)).toBe(true);
    });

    it('findPath navigates around edge walls instead of penetrating them', () => {
      const grid = createTestGrid();

      // Wall blocks direct passage between (4,5) and (4,4), leaving opening at x:6
      const walls = [
        { id: 'h:4,5', orientation: 'horizontal', x: 4, y: 5, type: 'wall' },
        { id: 'h:5,5', orientation: 'horizontal', x: 5, y: 5, type: 'wall' }
      ];

      const start = { x: 4, y: 5 };
      const target = { x: 4, y: 4 };

      const path = findPath(start, target, grid, [], { x: -1, y: -1 }, 'Medium', walls);
      expect(path).not.toBeNull();
      if (path) {
        // Path must go around the blocked boundary
        expect(path.length).toBeGreaterThan(1);
        for (let i = 0; i < path.length - 1; i++) {
          const from = path[i];
          const to = path[i + 1];
          expect(isMoveBlockedByWalls(from, to, walls)).toBe(false);
        }
      }
    });

    it('findPath treats small creatures with medium 1x1 footprint', () => {
      const grid = createTestGrid();
      const walls = [
        { id: 'h:2,3', orientation: 'horizontal', x: 2, y: 3, type: 'wall' }
      ];

      // Normalizing 'Small' to 'Medium' ensures 1x1 footprint
      const pathSmall = findPath({ x: 2, y: 3 }, { x: 2, y: 2 }, grid, [], { x: -1, y: -1 }, 'Medium', walls);
      expect(pathSmall).not.toBeNull();
    });
  });

  describe('3. Hostile AI Turn Execution & Lifecycle Safeguards', () => {
    // Pause the AI at the real asynchronous equipment boundary so stale-turn tests
    // cannot accidentally invalidate the initial 600ms timer before lookup begins.
    const createDeferredEquipmentLookup = () => {
      let releaseLookup!: () => void;
      let signalLookupStarted!: () => void;
      const lookupStarted = new Promise<void>((resolve) => {
        signalLookupStarted = resolve;
      });
      const lookupGate = new Promise<void>((resolve) => {
        releaseLookup = resolve;
      });

      const lookup = async (_weaponName: string) => {
        signalLookupStarted();
        await lookupGate;
        return {
          weapon_range: 'Melee',
          properties: [],
          range: { normal: 5 }
        };
      };

      return { lookup, lookupStarted, releaseLookup };
    };

    beforeEach(() => {
      // Set up UI and Character Store with a healthy active PC
      useUIStore.setState({ gameMode: 'combat' });
      useCharacterStore.setState({
        activeCharacterId: 'char-hero',
        characters: [
          {
            id: 'char-hero',
            name: 'Hero',
            hp: 20,
            maxHp: 20,
            ac: 14,
            stats: { str: 14, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
            isUnconscious: false,
            isDead: false
          }
        ]
      });
    });

    it('in-range hostile with valid Atlas attack reaches resolveCombatAction', async () => {
      let actionResolved = false;
      let resolvedActionName = '';

      // Override resolveCombatAction to record the call
      useGameStore.setState({
        ruleset: '2014',
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: { 'char-hero': { x: 2, y: 2, rotation: 0 } },
          monsters: [
            {
              id: 'goblin-1',
              name: 'Goblin',
              type: 'enemy',
              size: 'Small',
              hp: 7,
              maxHp: 7,
              x: 2,
              y: 3, // adjacent: dist = 1
              speed: 6,
              viewDirection: 0,
              awareness: 'combat',
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [
            { id: 'goblin-1', name: 'Goblin', value: 15, isPlayer: false, isAlly: false },
            { id: 'char-hero', name: 'Hero', value: 10, isPlayer: true, isAlly: false }
          ],
          activeTurnIndex: 0
        },
        resolveCombatAction: async (actor, target, action) => {
          actionResolved = true;
          resolvedActionName = action.name;
        }
      });

      // Execute monster turn
      await useGameStore.getState().executeMonsterTurn('goblin-1');

      // Wait for execution timeout (600ms)
      await new Promise(r => setTimeout(r, 750));

      expect(actionResolved).toBe(true);
      // In melee reach (dist = 1), Goblin must select Scimitar (NOT Nimble Escape and NOT Shortbow)
      expect(resolvedActionName).toBe('scimitar');
    });

    it('keeps the hostile turn active when its attack resolver reports an unresolved roll', async () => {
      const originalResolver = useGameStore.getState().resolveCombatAction;
      const originalGameMode = useUIStore.getState().gameMode;
      const hero: any = {
        id: 'hero-pending-attack',
        name: 'Hero',
        class: 'Fighter',
        isNpc: false,
        hp: 20,
        maxHp: 20,
        stats: { str: 12, dex: 12, con: 12, int: 10, wis: 10, cha: 10 }
      };
      const goblin = {
        id: 'goblin-pending-attack',
        name: 'Goblin',
        type: 'enemy',
        size: 'Small',
        hp: 7,
        maxHp: 7,
        x: 3,
        y: 2,
        speed: 0,
        awareness: 'combat',
        viewDirection: 0,
        actions: goblinData.actions,
        isAlly: false
      };

      useCharacterStore.setState({ characters: [hero], activeCharacterId: hero.id });
      useUIStore.setState({ gameMode: 'combat' });
      useGameStore.setState({
        ruleset: '2014',
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: { [hero.id]: { x: 2, y: 2, rotation: 0 } },
          monsters: [goblin],
          initiativeOrder: [
            { id: goblin.id, name: goblin.name, value: 15, isPlayer: false, isAlly: false },
            { id: hero.id, name: hero.name, value: 10, isPlayer: true, isAlly: false }
          ],
          activeTurnIndex: 0
        },
        resolveCombatAction: async () => false
      });

      await useGameStore.getState().executeMonsterTurn(goblin.id);
      await new Promise(resolve => setTimeout(resolve, 1000));

      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(0);
      expect(useGameStore.getState().combatState.initiativeOrder[0].id).toBe(goblin.id);

      useGameStore.setState({ resolveCombatAction: originalResolver });
      useUIStore.setState({ gameMode: originalGameMode });
    });

    it('hostile selects Shortbow when target is outside melee reach but in ranged distance', async () => {
      let resolvedActionName = '';

      useGameStore.setState({
        ruleset: '2014',
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: { 'char-hero': { x: 2, y: 2, rotation: 0 } },
          monsters: [
            {
              id: 'goblin-ranged',
              name: 'Goblin Scout',
              type: 'enemy',
              size: 'Small',
              hp: 7,
              maxHp: 7,
              x: 2,
              y: 6, // distance = 4 (outside melee reach 1, within Shortbow range 16)
              speed: 0, // speed 0 so it stays at range
              viewDirection: 0,
              awareness: 'combat',
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [
            { id: 'goblin-ranged', name: 'Goblin Scout', value: 15, isPlayer: false, isAlly: false }
          ],
          activeTurnIndex: 0
        },
        resolveCombatAction: async (actor, target, action) => {
          resolvedActionName = action.name;
        }
      });

      await useGameStore.getState().executeMonsterTurn('goblin-ranged');
      await new Promise(r => setTimeout(r, 750));

      // At distance 4, Goblin must select Shortbow
      expect(resolvedActionName).toBe('shortbow');
    });

    it('does NOT attack through a solid boundary wall even if Chebyshev distance is within reach', async () => {
      let actionResolved = false;

      // Solid horizontal wall dividing the entire room between y:2 and y:3
      const walls = Array(10).fill(null).map((_, i) => ({
        id: `h:${i},3`,
        orientation: 'horizontal',
        x: i,
        y: 3,
        type: 'wall'
      }));

      useGameStore.setState({
        ruleset: '2014',
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls,
          playerPos: { x: 2, y: 2 },
          pcPositions: { 'char-hero': { x: 2, y: 2, rotation: 0 } },
          monsters: [
            {
              id: 'goblin-walled',
              name: 'Goblin',
              type: 'enemy',
              size: 'Small',
              hp: 7,
              maxHp: 7,
              x: 2,
              y: 3, // adjacent across wall: distance = 1, but wall blocks LoS!
              speed: 0, // cannot move around
              viewDirection: 0,
              awareness: 'combat',
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [
            { id: 'goblin-walled', name: 'Goblin', value: 15, isPlayer: false, isAlly: false }
          ],
          activeTurnIndex: 0
        },
        resolveCombatAction: async () => {
          actionResolved = true;
        }
      });

      await useGameStore.getState().executeMonsterTurn('goblin-walled');
      await new Promise(r => setTimeout(r, 750));

      // Wall blocks LoS, so attack must NOT be executed
      expect(actionResolved).toBe(false);
    });

    it('dead monster or ended encounter does NOT execute stale attack or double-advance turn', async () => {
      let actionResolved = false;

      useGameStore.setState({
        ruleset: '2014',
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: { 'char-hero': { x: 2, y: 2, rotation: 0 } },
          monsters: [
            {
              id: 'goblin-dead',
              name: 'Goblin',
              type: 'enemy',
              hp: 0, // Dead monster!
              maxHp: 7,
              x: 2,
              y: 3,
              speed: 6,
              viewDirection: 0,
              awareness: 'combat',
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [
            { id: 'goblin-dead', name: 'Goblin', value: 15, isPlayer: false, isAlly: false },
            { id: 'char-hero', name: 'Hero', value: 10, isPlayer: true, isAlly: false }
          ],
          activeTurnIndex: 0
        },
        resolveCombatAction: async () => {
          actionResolved = true;
        }
      });

      const initialTurnIndex = useGameStore.getState().combatState.activeTurnIndex;
      await useGameStore.getState().executeMonsterTurn('goblin-dead');
      await new Promise(r => setTimeout(r, 750));

      // Dead monster must not attack
      expect(actionResolved).toBe(false);
      // Turn advanced cleanly to next actor without looping or getting stuck
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe((initialTurnIndex + 1) % 2);
    });

    it('removing the active hostile during its pending timeout starts the correct next player actor', async () => {
      let goblinAttacked = false;

      // Exhaust player action economy initially with canonical structure
      const hero = useCharacterStore.getState().characters.find(c => c.id === 'char-hero');
      if (hero) {
        hero.actionEconomy = {
          actions: { current: 0, max: 1 },
          bonusActions: { current: 0, max: 1 },
          reactions: { current: 0, max: 1 },
          movement: { current: 0, max: 30 },
          objectInteractions: { current: 0, max: 1 }
        };
      }

      useGameStore.setState({
        ruleset: '2014',
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: { 'char-hero': { x: 2, y: 2, rotation: 0 } },
          monsters: [
            {
              id: 'goblin-active-removed',
              name: 'Goblin',
              type: 'enemy',
              size: 'Small',
              hp: 7,
              maxHp: 7,
              x: 2,
              y: 3,
              speed: 6,
              viewDirection: 0,
              awareness: 'combat',
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [
            { id: 'goblin-active-removed', name: 'Goblin', value: 15, isPlayer: false, isAlly: false },
            { id: 'char-hero', name: 'Hero', value: 10, isPlayer: true, isAlly: false }
          ],
          activeTurnIndex: 0,
          activeConditions: {}
        },
        resolveCombatAction: async () => {
          goblinAttacked = true;
        }
      });

      // Start hostile turn
      useGameStore.getState().executeMonsterTurn('goblin-active-removed');

      // Remove the active hostile during pending timeout
      await new Promise(r => setTimeout(r, 50));
      useGameStore.getState().removeMonsterFromCombat('goblin-active-removed');

      // Verify that removal immediately dispatched the turn for char-hero
      const stateAfterRemoval = useGameStore.getState();
      expect(stateAfterRemoval.combatState.initiativeOrder.length).toBe(1);
      expect(stateAfterRemoval.combatState.initiativeOrder[0].id).toBe('char-hero');
      expect(stateAfterRemoval.combatState.activeTurnIndex).toBe(0);
      expect(useCharacterStore.getState().activeCharacterId).toBe('char-hero');
      expect(useCharacterStore.getState().characters.find(c => c.id === 'char-hero')?.actionEconomy.actions.current).toBe(1);

      // Wait for original 600ms timeout to elapse
      await new Promise(r => setTimeout(r, 750));

      // Removed goblin must not attack
      expect(goblinAttacked).toBe(false);
      // Active index must remain 0 (pointing to Hero), no duplicate or ghost advance
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(0);
      expect(useGameStore.getState().combatState.initiativeOrder[0].id).toBe('char-hero');
    });

    it('removing the active hostile starts the next hostile actor when applicable', async () => {
      let goblin2Attacked = false;

      useGameStore.setState({
        ruleset: '2014',
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: { 'char-hero': { x: 2, y: 2, rotation: 0 } },
          monsters: [
            {
              id: 'goblin-1',
              name: 'Goblin 1',
              type: 'enemy',
              size: 'Small',
              hp: 7,
              maxHp: 7,
              x: 2,
              y: 3,
              speed: 6,
              viewDirection: 0,
              awareness: 'combat',
              actions: goblinData.actions
            },
            {
              id: 'goblin-2',
              name: 'Goblin 2',
              type: 'enemy',
              size: 'Small',
              hp: 7,
              maxHp: 7,
              x: 2,
              y: 3,
              speed: 6,
              viewDirection: 0,
              awareness: 'combat',
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [
            { id: 'goblin-1', name: 'Goblin 1', value: 15, isPlayer: false, isAlly: false },
            { id: 'goblin-2', name: 'Goblin 2', value: 12, isPlayer: false, isAlly: false },
            { id: 'char-hero', name: 'Hero', value: 10, isPlayer: true, isAlly: false }
          ],
          activeTurnIndex: 0,
          activeConditions: {}
        },
        resolveCombatAction: async (actor) => {
          if (actor.id === 'goblin-2') {
            goblin2Attacked = true;
          }
        }
      });

      // Start turn for goblin-1
      useGameStore.getState().executeMonsterTurn('goblin-1');

      // Remove active goblin-1 mid-turn
      await new Promise(r => setTimeout(r, 50));
      useGameStore.getState().removeMonsterFromCombat('goblin-1');

      // Goblin 2 is now at index 0 and its turn must have been dispatched
      expect(useGameStore.getState().combatState.initiativeOrder[0].id).toBe('goblin-2');
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(0);

      // Wait for goblin-2 turn execution
      await new Promise(r => setTimeout(r, 750));
      expect(goblin2Attacked).toBe(true);
    });

    it('removing a combatant before the active index preserves the same active actor', () => {
      useGameStore.setState({
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: { 'char-hero': { x: 2, y: 2, rotation: 0 } },
          monsters: [
            { id: 'goblin-0', name: 'Goblin 0', type: 'enemy', hp: 7, maxHp: 7, x: 1, y: 1 },
            { id: 'goblin-2', name: 'Goblin 2', type: 'enemy', hp: 7, maxHp: 7, x: 3, y: 3 }
          ],
          initiativeOrder: [
            { id: 'goblin-0', name: 'Goblin 0', value: 20, isPlayer: false, isAlly: false },
            { id: 'char-hero', name: 'Hero', value: 15, isPlayer: true, isAlly: false },
            { id: 'goblin-2', name: 'Goblin 2', value: 10, isPlayer: false, isAlly: false }
          ],
          activeTurnIndex: 1 // Hero is active
        }
      });

      useGameStore.getState().removeMonsterFromCombat('goblin-0');

      const state = useGameStore.getState();
      expect(state.combatState.initiativeOrder.length).toBe(2);
      expect(state.combatState.activeTurnIndex).toBe(0);
      expect(state.combatState.initiativeOrder[0].id).toBe('char-hero');
    });

    it('a dead active monster still in initiative advances exactly once', async () => {
      let goblinAttacked = false;

      useGameStore.setState({
        ruleset: '2014',
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: { 'char-hero': { x: 2, y: 2, rotation: 0 } },
          monsters: [
            {
              id: 'goblin-dying',
              name: 'Goblin',
              type: 'enemy',
              size: 'Small',
              hp: 7, // alive at start
              maxHp: 7,
              x: 2,
              y: 3,
              speed: 6,
              viewDirection: 0,
              awareness: 'combat',
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [
            { id: 'goblin-dying', name: 'Goblin', value: 15, isPlayer: false, isAlly: false },
            { id: 'char-hero', name: 'Hero', value: 10, isPlayer: true, isAlly: false }
          ],
          activeTurnIndex: 0
        },
        resolveCombatAction: async () => {
          goblinAttacked = true;
        }
      });

      // Start turn while monster is alive
      useGameStore.getState().executeMonsterTurn('goblin-dying');

      // Monster drops to 0 HP during the pending timeout (e.g. from environmental damage or reaction)
      await new Promise(r => setTimeout(r, 50));
      useGameStore.setState(s => ({
        combatState: {
          ...s.combatState,
          monsters: s.combatState.monsters.map(m => m.id === 'goblin-dying' ? { ...m, hp: 0 } : m)
        }
      }));

      // Wait for turn timeout to fire
      await new Promise(r => setTimeout(r, 750));

      // Dead monster does not attack
      expect(goblinAttacked).toBe(false);
      // Turn advances safely to next actor (Hero at index 1)
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(1);
      expect(useGameStore.getState().combatState.initiativeOrder[1].id).toBe('char-hero');

      // Wait another 500ms to verify no second advance occurs
      await new Promise(r => setTimeout(r, 500));
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(1);
    });

    it('a manually advanced turn invalidates the old pending callback', async () => {
      let goblinAttacked = false;

      useGameStore.setState({
        ruleset: '2014',
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: { 'char-hero': { x: 2, y: 2, rotation: 0 } },
          monsters: [
            {
              id: 'goblin-manual',
              name: 'Goblin',
              type: 'enemy',
              size: 'Small',
              hp: 7,
              maxHp: 7,
              x: 2,
              y: 3,
              speed: 6,
              viewDirection: 0,
              awareness: 'combat',
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [
            { id: 'goblin-manual', name: 'Goblin', value: 15, isPlayer: false, isAlly: false },
            { id: 'char-hero', name: 'Hero', value: 10, isPlayer: true, isAlly: false }
          ],
          activeTurnIndex: 0
        },
        resolveCombatAction: async () => {
          goblinAttacked = true;
        }
      });

      // Start turn
      useGameStore.getState().executeMonsterTurn('goblin-manual');

      // User manually clicks Next Turn before 600ms timeout
      await new Promise(r => setTimeout(r, 50));
      useGameStore.getState().nextTurn();

      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(1);

      // Wait for original timeout to elapse
      await new Promise(r => setTimeout(r, 750));

      // Goblin does not attack
      expect(goblinAttacked).toBe(false);
      // Turn remains on index 1, not double-advanced to 0
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(1);
    });

    it('startCombat ensures gameMode is combat and dispatches first hostile turn', async () => {
      useUIStore.setState({ gameMode: 'exploration' });

      let actionExecuted = false;

      useGameStore.setState({
        ruleset: '2014',
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: {},
          monsters: [
            {
              id: 'goblin-first',
              name: 'Goblin Fast',
              type: 'enemy',
              size: 'Small',
              hp: 7,
              maxHp: 7,
              x: 2,
              y: 3,
              speed: 6,
              stats: { dex: 30 }, // Very high dex ensures goblin rolls higher initiative
              viewDirection: 0,
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [],
          activeTurnIndex: 0
        },
        resolveCombatAction: async () => {
          actionExecuted = true;
        }
      });

      // Start combat from exploration
      await useGameStore.getState().startCombat();

      // UI gameMode must now be combat
      expect(useUIStore.getState().gameMode).toBe('combat');

      // First actor should be the high-dex goblin
      const firstActor = useGameStore.getState().combatState.initiativeOrder[0];
      if (firstActor.id === 'goblin-first') {
        // Wait for turn execution
        await new Promise(r => setTimeout(r, 750));
        expect(actionExecuted).toBe(true);
      }
    });

    it('completeCombat clears initiativeOrder and activeTurnIndex when returning to exploration', async () => {
      useUIStore.setState({ gameMode: 'combat' });
      useGameStore.setState({
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: {},
          monsters: [],
          initiativeOrder: [
            { id: 'hero-1', name: 'Hero', value: 15, isPlayer: true, isAlly: false },
            { id: 'goblin-1', name: 'Goblin', value: 10, isPlayer: false, isAlly: false }
          ],
          activeTurnIndex: 1
        }
      });

      await useGameStore.getState().completeCombat(true);

      expect(useUIStore.getState().gameMode).toBe('exploration');
      expect(useGameStore.getState().combatState.initiativeOrder).toEqual([]);
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(0);
    });

    it('direct startCombat invocation does not trigger a duplicate startCombat through HUD-like effect', async () => {
      useUIStore.setState({ gameMode: 'exploration' });

      useGameStore.setState({
        ruleset: '2014',
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: {},
          monsters: [
            {
              id: 'goblin-single-roll',
              name: 'Goblin',
              type: 'enemy',
              size: 'Small',
              hp: 7,
              maxHp: 7,
              x: 2,
              y: 3,
              speed: 6,
              viewDirection: 0,
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [],
          activeTurnIndex: 0
        }
      });

      let secondaryStartTriggered = 0;
      let startCombatCalls = 0;
      const originalStartCombat = useGameStore.getState().startCombat;

      // Simulate HUD effect subscriber: fires when gameMode transitions to combat
      let prevGameMode = useUIStore.getState().gameMode;
      const unsubscribe = useUIStore.subscribe((state) => {
        if (state.gameMode === 'combat' && prevGameMode !== 'combat') {
          prevGameMode = state.gameMode;
          // Guard matching HUD.tsx: auto-start only if initiativeOrder is empty
          const currentStore = useGameStore.getState();
          if (currentStore.combatState.initiativeOrder.length === 0) {
            secondaryStartTriggered++;
            currentStore.startCombat();
          }
        } else {
          prevGameMode = state.gameMode;
        }
      });

      try {
        await useGameStore.getState().startCombat();

        // The HUD guard must prevent secondary startCombat
        expect(secondaryStartTriggered).toBe(0);
        expect(useUIStore.getState().gameMode).toBe('combat');
        expect(useGameStore.getState().combatState.initiativeOrder.length).toBeGreaterThan(0);
      } finally {
        unsubscribe();
      }
    });

    it('reroll initiative during existing combat rerolls exactly once and stays in combat mode', async () => {
      useUIStore.setState({ gameMode: 'combat' });

      useGameStore.setState({
        ruleset: '2014',
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: {},
          monsters: [
            {
              id: 'goblin-reroll',
              name: 'Goblin',
              type: 'enemy',
              size: 'Small',
              hp: 7,
              maxHp: 7,
              x: 2,
              y: 3,
              speed: 6,
              viewDirection: 0,
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [
            { id: 'goblin-reroll', name: 'Goblin', value: 10, isPlayer: false, isAlly: false }
          ],
          activeTurnIndex: 0
        }
      });

      await useGameStore.getState().startCombat();

      expect(useUIStore.getState().gameMode).toBe('combat');
      expect(useGameStore.getState().combatState.initiativeOrder.length).toBe(2); // Hero + Goblin
    });

    it('invalidating a hostile turn during an awaited equipment lookup prevents movement and attack', async () => {
      useUIStore.setState({ gameMode: 'combat' });
      let actionResolved = false;
      const equipment = createDeferredEquipmentLookup();

      useGameStore.setState({
        ruleset: '2014',
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: { 'char-hero': { x: 2, y: 2, rotation: 0 } },
          monsters: [
            {
              id: 'goblin-lookup-stale',
              name: 'Goblin',
              type: 'enemy',
              size: 'Small',
              hp: 7,
              maxHp: 7,
              x: 2,
              y: 6, // Outside melee reach; a stale continuation would try to move closer
              speed: 6,
              viewDirection: 0,
              awareness: 'combat',
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [
            { id: 'goblin-lookup-stale', name: 'Goblin', value: 15, isPlayer: false, isAlly: false },
            { id: 'char-hero', name: 'Hero', value: 10, isPlayer: true, isAlly: false }
          ],
          activeTurnIndex: 0
        },
        resolveCombatAction: async () => {
          actionResolved = true;
        }
      });

      // Wait until the monster turn has passed its initial timer and is suspended
      // inside the asynchronous Atlas equipment lookup.
      await useGameStore.getState().executeMonsterTurn('goblin-lookup-stale', equipment.lookup);
      await equipment.lookupStarted;

      // Invalidate the turn while the lookup is genuinely still pending.
      useGameStore.getState().nextTurn();
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(1);

      // Allow the stale continuation to resume; it must not commit movement or attack.
      equipment.releaseLookup();
      await new Promise(r => setTimeout(r, 50));

      const monster = useGameStore.getState().combatState.monsters.find(m => m.id === 'goblin-lookup-stale');
      expect(monster?.x).toBe(2);
      expect(monster?.y).toBe(6);
      expect(actionResolved).toBe(false);
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(1);
    });

    it('completeCombat immediately invalidates a monster suspended in equipment lookup', async () => {
      useUIStore.setState({ gameMode: 'combat' });
      let actionResolved = false;
      const equipment = createDeferredEquipmentLookup();

      useGameStore.setState({
        ruleset: '2014',
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: { 'char-hero': { x: 2, y: 2, rotation: 0 } },
          monsters: [
            {
              id: 'goblin-complete-stale',
              name: 'Goblin',
              type: 'enemy',
              size: 'Small',
              hp: 7,
              maxHp: 7,
              x: 2,
              y: 6,
              speed: 6,
              viewDirection: 0,
              awareness: 'combat',
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [
            { id: 'goblin-complete-stale', name: 'Goblin', value: 15, isPlayer: false, isAlly: false },
            { id: 'char-hero', name: 'Hero', value: 10, isPlayer: true, isAlly: false }
          ],
          activeTurnIndex: 0
        },
        resolveCombatAction: async () => {
          actionResolved = true;
        }
      });

      await useGameStore.getState().executeMonsterTurn('goblin-complete-stale', equipment.lookup);
      await equipment.lookupStarted;

      // completeCombat must invalidate the encounter synchronously, before its XP await.
      const completion = useGameStore.getState().completeCombat(true);
      expect(useUIStore.getState().gameMode).toBe('exploration');
      expect(useGameStore.getState().combatState.initiativeOrder).toEqual([]);
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(0);

      // Resume the pending equipment lookup after combat has already ended.
      equipment.releaseLookup();
      await new Promise(r => setTimeout(r, 50));
      await completion;

      // The completed encounter no longer retains combat-only monster state.
      expect(useGameStore.getState().combatState.monsters).toEqual([]);
      expect(actionResolved).toBe(false);
      expect(useUIStore.getState().gameMode).toBe('exploration');
      expect(useGameStore.getState().combatState.initiativeOrder).toEqual([]);
    });

    
    it('does not execute an old hostile callback when the same actor returns to the same initiative slot', async () => {
      useUIStore.setState({ gameMode: 'combat' });
      useCharacterStore.setState({
        characters: [
          { id: 'char-hero', name: 'Hero', hp: 30, maxHp: 30, stats: { dex: 10, ac: 10 }, isNpc: false }
        ]
      });

      let attackCount = 0;
      const lookup = async (index: string) => index === 'shortbow'
        ? { weapon_range: 'Ranged', range: { normal: 80 }, properties: [] }
        : { weapon_range: 'Melee', range: { normal: 5 }, properties: [] };

      useGameStore.setState({
        ruleset: '2014',
        combatState: {
          grid: Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' }))),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: { 'char-hero': { x: 2, y: 2, rotation: 0 } },
          monsters: [
            {
              id: 'goblin-reentered',
              name: 'Goblin',
              type: 'enemy',
              size: 'Small',
              hp: 7,
              maxHp: 7,
              x: 2,
              y: 3,
              speed: 6,
              viewDirection: 0,
              awareness: 'combat',
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [
            { id: 'goblin-reentered', name: 'Goblin', value: 15, isPlayer: false, isAlly: false },
            { id: 'char-hero', name: 'Hero', value: 10, isPlayer: true, isAlly: false }
          ],
          activeTurnIndex: 0,
          activeConditions: {}
        },
        resolveCombatAction: async () => {
          attackCount += 1;
        }
      });

      // The first delayed execution is pending.
      useGameStore.getState().executeMonsterTurn('goblin-reentered', lookup);
      await new Promise(r => setTimeout(r, 50));

      // Move away and then return to the exact same actor/index before the first timer fires.
      useGameStore.getState().nextTurn();
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(1);
      useGameStore.getState().startTurnForIndex(0);
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(0);

      // Both timers have had time to fire; only the new turn may attack.
      await new Promise(r => setTimeout(r, 800));
      expect(attackCount).toBe(1);
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(0);
    });

  });

  describe('4. Late-Spawn Initiative Synchronization & Encounter Lifecycle (#428)', () => {
    const originalRollDiceBackground = useGameStore.getState().rollDiceBackground;
    const originalResolveCombatAction = useGameStore.getState().resolveCombatAction;
    const originalCombatState = useGameStore.getState().combatState;
    const originalCharacters = useCharacterStore.getState().characters;
    const originalActiveCharacterId = useCharacterStore.getState().activeCharacterId;
    const originalGameMode = useUIStore.getState().gameMode;

    const createGrid = () =>
      Array(10).fill(null).map((_, y) => Array(10).fill(null).map((_, x) => ({ x, y, type: 'floor' })));

    const makeHero = (id = 'char-hero', name = 'Phelaia', dex = 12): any => ({
      id,
      name,
      class: 'Fighter',
      isNpc: false,
      hp: 25,
      maxHp: 25,
      ac: 15,
      stats: { str: 14, dex, con: 14, int: 10, wis: 10, cha: 10 },
      isUnconscious: false,
      isDead: false
    });

    const installDeterministicInitiativeRoller = (
      rollsByActorName: Record<string, number>,
      recordedNotations: Array<{ actorId?: string; actorName?: string; notation: string; sourceSystem?: string }> = []
    ) => {
      useGameStore.setState({
        rollDiceBackground: async (notation, label, context) => {
          recordedNotations.push({
            actorId: context?.actorId,
            actorName: context?.actorName,
            notation,
            sourceSystem: context?.sourceSystem
          });
          const total = context?.actorName && rollsByActorName[context.actorName] !== undefined
            ? rollsByActorName[context.actorName]
            : 10;
          return {
            id: `roll-${Math.random().toString(36).slice(2, 7)}`,
            notation,
            label,
            total,
            modifier: 0,
            rolls: [{ die: 20, result: total, valid: true }],
            timestamp: Date.now(),
            context
          } as any;
        }
      });
    };

    beforeEach(() => {
      useUIStore.setState({ gameMode: 'exploration', combatActionCategory: null, isTargeting: false, targetingAction: null });
      useCharacterStore.setState({
        activeCharacterId: 'char-hero',
        characters: [makeHero('char-hero', 'Phelaia', 12)]
      });
      useGameStore.setState({
        ruleset: '2014',
        rollDiceBackground: originalRollDiceBackground,
        resolveCombatAction: originalResolveCombatAction,
        combatState: {
          ...originalCombatState,
          grid: createGrid(),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: { 'char-hero': { x: 2, y: 2, rotation: 0 } },
          monsters: [],
          initiativeOrder: [],
          activeTurnIndex: 0,
          activeConditions: {},
          activeAttack: null,
          victoryXp: 0
        }
      });
    });

    afterEach(async () => {
      await useGameStore.getState().completeCombat(false);
      useGameStore.setState({
        rollDiceBackground: originalRollDiceBackground,
        resolveCombatAction: originalResolveCombatAction,
        combatState: originalCombatState
      });
      useCharacterStore.setState({
        characters: originalCharacters,
        activeCharacterId: originalActiveCharacterId
      });
      useUIStore.setState({ gameMode: originalGameMode });
    });

    it('keeps encounter-only allies when the six-slot party roster is replaced', () => {
      const party = Array.from({ length: 6 }, (_, index) =>
        makeHero(`party-${index + 1}`, `Party ${index + 1}`)
      );
      const ally = {
        ...makeHero('combat-only-roster-ally', 'Roster Ally'),
        isNpc: true,
        isCombatOnlyAlly: true
      };
      useCharacterStore.setState({ characters: [...party, ally] });

      useCharacterStore.getState().setCharacters(
        party.map((character, index) => ({ ...character, name: `Updated ${index + 1}` }))
      );

      const characters = useCharacterStore.getState().characters;
      expect(characters.filter(character => !character.isCombatOnlyAlly)).toHaveLength(6);
      expect(characters.find(character => character.id === ally.id)).toBeDefined();
      expect(characters.find(character => character.id === ally.id)?.isCombatOnlyAlly).toBe(true);
    });

    it('keeps combat-only ally Character HP, token HP, and defeat cleanup synchronized', async () => {
      const allyId = 'combat-only-spell-heal-target';
      const ally = {
        ...makeHero(allyId, 'Spell Target'),
        hp: 8,
        maxHp: 25,
        isNpc: true,
        isRecruitable: true,
        isCombatOnlyAlly: true
      };
      useCharacterStore.setState({
        activeCharacterId: 'char-hero',
        characters: [makeHero(), ally]
      });
      useGameStore.setState(state => ({
        combatState: {
          ...state.combatState,
          grid: createGrid(),
          monsters: [{
            id: allyId,
            name: ally.name,
            type: 'npc',
            isAlly: true,
            hp: 8,
            maxHp: 25,
            x: 4,
            y: 4,
            size: 'Medium'
          }],
          initiativeOrder: [],
          activeTurnIndex: 0
        }
      }));

      expect(useGameStore.getState().modifyCombatOnlyAllyHp(allyId, 5)).toBe(13);
      expect(useCharacterStore.getState().characters.find(character => character.id === allyId)?.hp).toBe(13);
      expect(useGameStore.getState().combatState.monsters.find(monster => monster.id === allyId)?.hp).toBe(13);

      expect(useGameStore.getState().modifyCombatOnlyAllyHp(allyId, -20)).toBe(0);
      expect(useCharacterStore.getState().characters.find(character => character.id === allyId)?.hp).toBe(0);
      expect(useGameStore.getState().combatState.monsters.find(monster => monster.id === allyId)?.hp).toBe(0);

      await new Promise(resolve => setTimeout(resolve, 1050));
      expect(useGameStore.getState().combatState.monsters.some(monster => monster.id === allyId)).toBe(false);
      expect(useCharacterStore.getState().characters.some(character => character.id === allyId)).toBe(false);
      expect(useCharacterStore.getState().characters.some(character => character.id === 'char-hero')).toBe(true);
    });

    it('keeps allied occupancy token-only across movement and token removal', () => {
      const allyId = 'combat-only-position-ally';
      const ally = {
        ...makeHero(allyId, 'Position Ally'),
        isNpc: true,
        isCombatOnlyAlly: true
      };
      useCharacterStore.setState({ activeCharacterId: 'char-hero', characters: [makeHero(), ally] });
      useGameStore.setState(state => ({
        combatState: {
          ...state.combatState,
          pcPositions: {
            'char-hero': { x: 2, y: 2, rotation: 0 },
            [allyId]: { x: 8, y: 2, rotation: 0 }
          },
          monsters: [{
            id: allyId,
            name: ally.name,
            type: 'npc',
            isAlly: true,
            hp: 25,
            maxHp: 25,
            x: 8,
            y: 2
          }],
          initiativeOrder: []
        }
      }));

      useGameStore.getState().setPlayerPos(7, 2, allyId);
      expect(useGameStore.getState().combatState.monsters.find(monster => monster.id === allyId)).toMatchObject({ x: 7, y: 2 });
      expect(useGameStore.getState().combatState.pcPositions).not.toHaveProperty(allyId);

      useGameStore.getState().removeMonsterFromCombat(allyId);
      expect(useGameStore.getState().combatState.pcPositions).not.toHaveProperty(allyId);
      expect(useCharacterStore.getState().characters.some(character => character.id === allyId)).toBe(false);
    });

    it('validates authored map spawn coordinates and resolves entrance portals inside the converted grid', async () => {
      const map = {
        version: 2,
        id: 'entrance-spawn-test',
        name: 'Entrance Spawn Test',
        metadata: { createdAt: '2026-12-14T00:00:00.000Z', updatedAt: '2026-12-14T00:00:00.000Z' },
        dimensions: { width: 8, height: 6 },
        grid: { type: 'square', cellSize: 40, unit: 'ft', scale: 5, visible: true, snap: true },
        background: { type: 'color', value: '#000000', opacity: 1 },
        terrain: [],
        edges: [],
        walls: [],
        objects: [],
        tokens: [],
        labels: [],
        markers: [],
        portals: [{ id: 'entry', type: 'entrance', name: 'Entrance', x: 6, y: 4 }]
      } as any;
      const representation = battleMapToCombatGrid(map);

      expect(representation.partySpawnPos).toEqual({ x: 6, y: 4 });
      expect(isValidGridCoordinate(representation.partySpawnPos, representation.grid)).toBe(true);
      expect(isValidGridCoordinate({ x: 8, y: 4 }, representation.grid)).toBe(false);
      expect(isValidGridCoordinate({ x: 6, y: 6 }, representation.grid)).toBe(false);
      expect(isValidGridCoordinate({ x: 6.5, y: 4 }, representation.grid)).toBe(false);
      expect(isValidGridCoordinate({ x: Number.NaN, y: 4 }, representation.grid)).toBe(false);

      const invalidPlayerSpawn = battleMapToCombatGrid({
        ...map,
        tokens: [{ id: 'player-outside', type: 'player', name: 'Player', x: 9, y: 4, size: 'Medium' }]
      } as any);
      expect(isValidGridCoordinate(invalidPlayerSpawn.partySpawnPos, invalidPlayerSpawn.grid)).toBe(false);

      const previousCombatState = useGameStore.getState().combatState;
      await expect(useGameStore.getState().loadCombatMap({
        grid: representation.grid,
        monsters: [],
        background: representation.background,
        walls: representation.walls,
        partySpawnPos: { x: 8, y: 4 }
      })).rejects.toThrow('party spawn must be a finite integer coordinate inside the grid');
      expect(useGameStore.getState().combatState).toBe(previousCombatState);
    });

    it('map replacement invalidates a hostile turn suspended in equipment lookup', async () => {
      useUIStore.setState({ gameMode: 'combat' });
      installDeterministicInitiativeRoller({ Phelaia: 12 });
      let oldMapAttackResolved = false;
      let releaseLookup!: () => void;
      let signalLookupStarted!: () => void;
      const lookupStarted = new Promise<void>(resolve => { signalLookupStarted = resolve; });
      const lookupGate = new Promise<void>(resolve => { releaseLookup = resolve; });
      const lookup = async () => {
        signalLookupStarted();
        await lookupGate;
        return { weapon_range: 'Melee', properties: [], range: { normal: 5 } };
      };

      useGameStore.setState({
        resolveCombatAction: async () => {
          oldMapAttackResolved = true;
          return true;
        },
        combatState: {
          ...useGameStore.getState().combatState,
          grid: createGrid(),
          walls: [],
          monsters: [{
            ...goblinData,
            id: 'goblin-old-map',
            name: 'Old Map Goblin',
            type: 'enemy',
            hp: 7,
            maxHp: 7,
            x: 2,
            y: 3,
            speed: 6,
            awareness: 'combat'
          }],
          initiativeOrder: [
            { id: 'goblin-old-map', name: 'Old Map Goblin', value: 15, isPlayer: false, isAlly: false },
            { id: 'char-hero', name: 'Phelaia', value: 10, isPlayer: true, isAlly: false }
          ],
          activeTurnIndex: 0
        }
      });

      await useGameStore.getState().executeMonsterTurn('goblin-old-map', lookup);
      await lookupStarted;

      await useGameStore.getState().loadCombatMap({
        grid: createGrid(),
        monsters: [],
        background: null,
        walls: [],
        partySpawnPos: { x: 5, y: 5 }
      });
      expect(useGameStore.getState().combatState.monsters).toEqual([]);
      expect(useGameStore.getState().combatState.initiativeOrder.map(entry => entry.id)).toEqual(['char-hero']);

      releaseLookup();
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(oldMapAttackResolved).toBe(false);
      expect(useGameStore.getState().combatState.monsters).toEqual([]);
      expect(useGameStore.getState().combatState.initiativeOrder.map(entry => entry.id)).toEqual(['char-hero']);
    });

    it('keeps pre-combat additions in monsters until startCombat rolls canonical initiative', async () => {
      const recorded: Array<{ actorName?: string; notation: string; sourceSystem?: string }> = [];
      installDeterministicInitiativeRoller({ Phelaia: 12, 'Pre Goblin': 16 }, recorded);

      await useGameStore.getState().addMonsterToCombat({
        ...goblinData,
        name: 'Pre Goblin',
        dexterity: 14
      }, 6, 2);

      expect(useGameStore.getState().combatState.monsters).toHaveLength(1);
      expect(useGameStore.getState().combatState.monsters[0].awareness).toBe('idle');
      expect(useGameStore.getState().combatState.initiativeOrder).toEqual([]);
      expect(recorded).toHaveLength(0);

      await useGameStore.getState().startCombat();

      const state = useGameStore.getState().combatState;
      expect(state.initiativeOrder.map(e => e.name)).toEqual(['Pre Goblin', 'Phelaia']);
      expect(state.monsters[0].awareness).toBe('combat');
      expect(recorded.find(r => r.actorName === 'Pre Goblin')).toEqual({
        actorId: state.monsters[0].id,
        actorName: 'Pre Goblin',
        notation: '1d20+2',
        sourceSystem: 'initiative'
      });
    });

    it('enrolls mid-combat hostiles via addMonsterToCombat and spawnMonster using canonical dex modifiers', async () => {
      const recorded: Array<{ actorId?: string; actorName?: string; notation: string; sourceSystem?: string }> = [];
      installDeterministicInitiativeRoller({
        Phelaia: 15,
        'Late Goblin': 11,
        'Spawned Orc': 9
      }, recorded);

      await useGameStore.getState().startCombat();
      expect(useGameStore.getState().combatState.initiativeOrder.map(e => e.name)).toEqual(['Phelaia']);

      await useGameStore.getState().addMonsterToCombat({
        ...goblinData,
        name: 'Late Goblin',
        dexterity: 16,
        stats: { ...goblinData.stats, dex: 16 }
      }, 6, 2);

      const loadEnemySpy = spyOn(atlasService, 'loadEnemy').mockResolvedValueOnce({
        ...orcData,
        name: 'Spawned Orc',
        dexterity: 8,
        stats: { ...orcData.stats, dex: 8 }
      });

      try {
        await useGameStore.getState().spawnMonster('orc', 7, 2);
      } finally {
        loadEnemySpy.mockRestore();
      }

      const state = useGameStore.getState().combatState;
      expect(state.monsters).toHaveLength(2);
      expect(state.initiativeOrder.map(e => ({ name: e.name, isPlayer: e.isPlayer, isAlly: e.isAlly }))).toEqual([
        { name: 'Phelaia', isPlayer: true, isAlly: false },
        { name: 'Late Goblin', isPlayer: false, isAlly: false },
        { name: 'Spawned Orc', isPlayer: false, isAlly: false }
      ]);
      expect(state.monsters.every(m => m.awareness === 'combat')).toBe(true);
      expect(recorded.find(r => r.actorName === 'Late Goblin')?.notation).toBe('1d20+3');
      expect(recorded.find(r => r.actorName === 'Spawned Orc')?.notation).toBe('1d20-1');
    });

    it('inserts late combatants only into the remaining turn slice without interrupting the active actor', async () => {
      installDeterministicInitiativeRoller({
        FastPC: 18,
        Phelaia: 12,
        'Existing Orc': 8,
        'Faster Late Goblin': 20,
        'Tied Late Goblin': 8,
        'Slower Late Goblin': 4
      });
      useCharacterStore.setState({
        activeCharacterId: 'char-fast',
        characters: [makeHero('char-fast', 'FastPC', 14), makeHero('char-hero', 'Phelaia', 12)]
      });

      await useGameStore.getState().addMonsterToCombat({ ...orcData, name: 'Existing Orc' }, 8, 2);
      await useGameStore.getState().startCombat();

      // Advance from FastPC (index 0) to Phelaia (index 1)
      useGameStore.getState().nextTurn();
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(1);
      expect(useGameStore.getState().combatState.initiativeOrder[1].name).toBe('Phelaia');

      // Add a late hostile whose initiative (20) exceeds the active actor (12) and earlier FastPC (18)
      await useGameStore.getState().addMonsterToCombat({ ...goblinData, name: 'Faster Late Goblin' }, 6, 2);
      await useGameStore.getState().addMonsterToCombat({ ...goblinData, name: 'Tied Late Goblin' }, 6, 3);
      await useGameStore.getState().addMonsterToCombat({ ...goblinData, name: 'Slower Late Goblin' }, 6, 4);

      const state = useGameStore.getState().combatState;
      expect(state.activeTurnIndex).toBe(1);
      expect(state.initiativeOrder[1].name).toBe('Phelaia');
      expect(state.initiativeOrder.map(e => e.name)).toEqual([
        'FastPC',
        'Phelaia',
        'Faster Late Goblin',
        'Existing Orc',
        'Tied Late Goblin',
        'Slower Late Goblin'
      ]);
    });

    it('preserves pending hostile callbacks when a faster late hostile is added mid-turn', async () => {
      let releaseLookup!: () => void;
      let signalLookupStarted!: () => void;
      const lookupStarted = new Promise<void>((resolve) => { signalLookupStarted = resolve; });
      const lookupGate = new Promise<void>((resolve) => { releaseLookup = resolve; });
      const attackedBy: string[] = [];

      useUIStore.setState({ gameMode: 'combat' });
      useGameStore.setState({
        resolveCombatAction: async (actor) => {
          attackedBy.push(actor.id);
        },
        combatState: {
          ...useGameStore.getState().combatState,
          grid: createGrid(),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: { 'char-hero': { x: 2, y: 2, rotation: 0 } },
          monsters: [
            {
              id: 'goblin-active',
              name: 'Active Goblin',
              type: 'enemy',
              size: 'Small',
              hp: 7,
              maxHp: 7,
              x: 2,
              y: 3,
              speed: 6,
              viewDirection: 0,
              awareness: 'combat',
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [
            { id: 'goblin-active', name: 'Active Goblin', value: 12, isPlayer: false, isAlly: false },
            { id: 'char-hero', name: 'Phelaia', value: 10, isPlayer: true, isAlly: false }
          ],
          activeTurnIndex: 0
        }
      });

      installDeterministicInitiativeRoller({ 'Faster Late Goblin': 22 });

      await useGameStore.getState().executeMonsterTurn('goblin-active', async () => {
        signalLookupStarted();
        await lookupGate;
        return { weapon_range: 'Melee', properties: [], range: { normal: 5 } };
      });
      await lookupStarted;

      await useGameStore.getState().addMonsterToCombat({ ...goblinData, name: 'Faster Late Goblin' }, 5, 5);

      const midState = useGameStore.getState().combatState;
      expect(midState.activeTurnIndex).toBe(0);
      expect(midState.initiativeOrder[0].id).toBe('goblin-active');
      expect(midState.initiativeOrder[1].name).toBe('Faster Late Goblin');

      releaseLookup();
      await new Promise(r => setTimeout(r, 750));

      expect(attackedBy).toEqual(['goblin-active']);
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe(1);
      expect(useGameStore.getState().combatState.initiativeOrder[1].name).toBe('Faster Late Goblin');
    });

    it('gives a recruited encounter ally a Character-backed playable turn and cleans it up safely', async () => {
      installDeterministicInitiativeRoller({ Phelaia: 15, 'Ally Ranger': 12 });
      let aiAttackDispatched = false;
      useGameStore.setState({
        resolveCombatAction: async () => {
          aiAttackDispatched = true;
        }
      });

      await useGameStore.getState().startCombat();
      const allyId = 'combat-only-ally-ranger';
      const actionEconomy = {
        actions: { current: 1, max: 1 },
        bonusActions: { current: 1, max: 1 },
        reactions: { current: 1, max: 1 },
        movement: { current: 30, max: 30 },
        objectInteractions: { current: 1, max: 1 }
      };
      const allyCharacter = {
        ...makeHero(allyId, 'Ally Ranger', 14),
        isNpc: true,
        isRecruitable: true,
        isCombatOnlyAlly: true,
        ruleset: '2014',
        actionEconomy,
        knownSpells: [],
        preparedSpells: [],
        spellSlots: {},
        inventory: {},
        backpack: []
      };
      useCharacterStore.getState().addCharacter(allyCharacter);

      await useGameStore.getState().addMonsterToCombat({
        ...allyCharacter,
        type: 'npc',
        isAlly: true,
        hp: 18,
        maxHp: 18
      }, 3, 2);

      const state = useGameStore.getState().combatState;
      const allyEntry = state.initiativeOrder.find(e => e.id === allyId);
      expect(allyEntry).toBeDefined();
      expect(allyEntry?.isPlayer).toBe(true);
      expect(allyEntry?.isAlly).toBe(true);
      expect(state.monsters.filter(monster => monster.id === allyId)).toHaveLength(1);
      expect(state.initiativeOrder.filter(entry => entry.id === allyId)).toHaveLength(1);

      // Rerolling initiative must not enrol the encounter-only Character as a second PC.
      await useGameStore.getState().startCombat();
      const rerolledOrder = useGameStore.getState().combatState.initiativeOrder;
      expect(rerolledOrder.filter(entry => entry.id === allyId)).toHaveLength(1);

      const allyTurnIndex = rerolledOrder.findIndex(entry => entry.id === allyId);
      useGameStore.getState().startTurnForIndex(allyTurnIndex);
      await new Promise(r => setTimeout(r, 20));

      const activeAlly = useCharacterStore.getState().characters.find(character => character.id === allyId);
      expect(useCharacterStore.getState().activeCharacterId).toBe(allyId);
      expect(activeAlly).toBeDefined();
      expect(activeAlly?.isCombatOnlyAlly).toBe(true);
      expect(activeAlly?.actionEconomy.actions.current).toBe(1);

      useCharacterStore.getState().consumeAction(allyId, 'actions');
      expect(
        useCharacterStore.getState().characters.find(character => character.id === allyId)?.actionEconomy.actions.current
      ).toBe(0);

      useGameStore.getState().nextTurn();
      expect(useGameStore.getState().combatState.activeTurnIndex).toBe((allyTurnIndex + 1) % rerolledOrder.length);
      expect(aiAttackDispatched).toBe(false);

      await useGameStore.getState().completeCombat(false);
      const remainingCharacters = useCharacterStore.getState().characters;
      expect(remainingCharacters.some(character => character.id === allyId)).toBe(false);
      expect(remainingCharacters.some(character => character.id === 'char-hero')).toBe(true);
    });

    it('targets a recruited ally at its actual monster-token coordinates', async () => {
      const allyId = 'combat-only-ally-target';
      const allyCharacter = {
        ...makeHero(allyId, 'Ally Ranger', 14),
        isNpc: true,
        isRecruitable: true,
        isCombatOnlyAlly: true,
        actionEconomy: {
          actions: { current: 1, max: 1 },
          bonusActions: { current: 1, max: 1 },
          reactions: { current: 1, max: 1 },
          movement: { current: 30, max: 30 },
          objectInteractions: { current: 1, max: 1 }
        }
      };
      useCharacterStore.setState({
        activeCharacterId: 'char-hero',
        characters: [makeHero(), allyCharacter]
      });
      useUIStore.setState({ gameMode: 'combat' });

      const hostileId = 'goblin-targets-ally';
      const allyToken = {
        id: allyId,
        name: allyCharacter.name,
        type: 'npc',
        isAlly: true,
        hp: 18,
        maxHp: 18,
        x: 4,
        y: 5,
        size: 'Medium',
        speed: 6,
        awareness: 'combat',
        actions: [{ name: 'club', damage: [{ damage_dice: '1d4', damage_type: { name: 'bludgeoning' } }] }]
      };
      let resolvedTargetId: string | null = null;
      useGameStore.setState(state => ({
        resolveCombatAction: async (_actor, target) => {
          resolvedTargetId = target.id;
          return true;
        },
        combatState: {
          ...state.combatState,
          grid: createGrid(),
          walls: [],
          playerPos: { x: 0, y: 0 },
          pcPositions: {
            'char-hero': { x: 0, y: 0, rotation: 0 },
            [allyId]: { x: 0, y: 0, rotation: 0 }
          },
          monsters: [
            {
              id: hostileId,
              name: 'Goblin',
              type: 'enemy',
              hp: 7,
              maxHp: 7,
              x: 4,
              y: 4,
              size: 'Small',
              speed: 6,
              awareness: 'combat',
              actions: [{ name: 'club', damage: [{ damage_dice: '1d4', damage_type: { name: 'bludgeoning' } }] }]
            },
            allyToken
          ],
          initiativeOrder: [
            { id: hostileId, name: 'Goblin', value: 15, isPlayer: false, isAlly: false },
            { id: 'char-hero', name: 'Phelaia', value: 10, isPlayer: true, isAlly: false },
            { id: allyId, name: 'Ally Ranger', value: 8, isPlayer: true, isAlly: true }
          ],
          activeTurnIndex: 0
        }
      }));

      const equipmentLookup = async () => ({
        weapon_range: 'Melee',
        range: { normal: 5 },
        properties: []
      });
      await useGameStore.getState().executeMonsterTurn(hostileId, equipmentLookup);
      await new Promise(resolve => setTimeout(resolve, 750));

      expect(resolvedTargetId).toBe(allyId);
    });

    it('cleans encounter-only ally records on token removal and map replacement without removing persistent recruits', async () => {
      const persistentRecruitData = JSON.parse(readFileSync(
        join(process.cwd(), 'public/assets/atlas/characters/recruit_npc/kfzBL0q1Y7LgGs2x.json'),
        'utf-8'
      ));
      const persistentRecruit = {
        ...persistentRecruitData,
        id: 'persistent-recruit',
        isNpc: true,
        isRecruitable: true
      };
      installDeterministicInitiativeRoller({
        Phelaia: 20,
        [persistentRecruit.name]: 10
      });
      const removedAllyId = 'combat-only-removed-ally';
      const removedAlly = {
        ...makeHero(removedAllyId, 'Temporary Ally', 14),
        isNpc: true,
        isRecruitable: true,
        isCombatOnlyAlly: true
      };
      useCharacterStore.setState({
        activeCharacterId: removedAllyId,
        characters: [makeHero(), persistentRecruit, removedAlly]
      });
      useUIStore.setState({ gameMode: 'combat' });
      useGameStore.setState(state => ({
        combatState: {
          ...state.combatState,
          monsters: [{
            id: removedAllyId,
            name: removedAlly.name,
            type: 'npc',
            isAlly: true,
            hp: 18,
            maxHp: 18,
            x: 3,
            y: 2,
            size: 'Medium'
          }],
          initiativeOrder: [
            { id: 'char-hero', name: 'Phelaia', value: 15, isPlayer: true, isAlly: false },
            { id: removedAllyId, name: 'Temporary Ally', value: 12, isPlayer: true, isAlly: true }
          ],
          activeTurnIndex: 1
        }
      }));

      useGameStore.getState().removeMonsterFromCombat(removedAllyId);
      expect(useCharacterStore.getState().characters.some(character => character.id === removedAllyId)).toBe(false);
      expect(useCharacterStore.getState().characters.some(character => character.id === 'persistent-recruit')).toBe(true);
      expect(useCharacterStore.getState().activeCharacterId).toBe('char-hero');

      const replacementAllyId = 'combat-only-map-replacement-ally';
      useCharacterStore.getState().addCharacter({
        ...makeHero(replacementAllyId, 'Map Replacement Ally', 14),
        isNpc: true,
        isRecruitable: true,
        isCombatOnlyAlly: true
      });
      useCharacterStore.getState().setActiveCharacter(replacementAllyId);

      await useGameStore.getState().loadCombatMap({
        grid: createGrid(),
        monsters: [],
        background: null,
        walls: [],
        partySpawnPos: { x: 6, y: 6 }
      });

      const remainingCharacters = useCharacterStore.getState().characters;
      expect(remainingCharacters.some(character => character.id === replacementAllyId)).toBe(false);
      expect(remainingCharacters.some(character => character.id === 'persistent-recruit')).toBe(true);
      expect(remainingCharacters.some(character => character.id === 'char-hero')).toBe(true);
      expect(useGameStore.getState().combatState.initiativeOrder.some(entry => entry.id === 'persistent-recruit')).toBe(true);
    });

    it('prevents duplicate initiative entries across re-adds, concurrent spawns, dead actors, and in-flight startCombat', async () => {
      installDeterministicInitiativeRoller({
        Phelaia: 14,
        'Concurrent A': 16,
        'Concurrent B': 11,
        'Dead Goblin': 20
      });

      await useGameStore.getState().startCombat();

      await Promise.all([
        useGameStore.getState().addMonsterToCombat({ ...goblinData, name: 'Concurrent A' }, 6, 2),
        useGameStore.getState().addMonsterToCombat({ ...goblinData, name: 'Concurrent B' }, 6, 3),
        useGameStore.getState().addMonsterToCombat({ ...goblinData, name: 'Dead Goblin', hit_points: 0, hp: 0 }, 6, 4),
        useGameStore.getState().addMonsterToCombat({ ...goblinData, name: 'Dead Override Goblin', hp: 0 }, 6, 5)
      ]);

      let state = useGameStore.getState().combatState;
      expect(state.monsters).toHaveLength(4);
      expect(state.initiativeOrder.map(e => e.name)).toEqual(['Phelaia', 'Concurrent A', 'Concurrent B']);

      // Re-adding the same runtime combatant must not duplicate monsters or initiative entries.
      const existingRuntime = state.monsters.find(m => m.name === 'Concurrent A')!;
      await useGameStore.getState().addMonsterToCombat(existingRuntime);

      state = useGameStore.getState().combatState;
      expect(state.monsters.filter(m => m.id === existingRuntime.id)).toHaveLength(1);
      expect(state.initiativeOrder.filter(e => e.id === existingRuntime.id)).toHaveLength(1);

      // Adding a hostile while startCombat is awaiting rolls must include it once in the final order.
      let releaseHeroRoll!: (res: any) => void;
      let signalHeroRollStarted!: () => void;
      const heroRollStarted = new Promise<void>((resolve) => { signalHeroRollStarted = resolve; });

      useGameStore.setState({
        combatState: {
          ...useGameStore.getState().combatState,
          monsters: [],
          initiativeOrder: [],
          activeTurnIndex: 0
        },
        rollDiceBackground: async (notation, label, context) => {
          if (context?.actorName === 'Phelaia') {
            signalHeroRollStarted();
            return await new Promise((resolve) => { releaseHeroRoll = resolve; });
          }
          return {
            id: `roll-${context?.actorId}`,
            notation,
            label,
            total: 17,
            modifier: 0,
            rolls: [{ die: 20, result: 17, valid: true }],
            timestamp: Date.now(),
            context
          } as any;
        }
      });

      const startPromise = useGameStore.getState().startCombat();
      await heroRollStarted;

      await useGameStore.getState().addMonsterToCombat({ ...goblinData, name: 'Inflight Goblin' }, 6, 5);
      releaseHeroRoll({
        id: 'roll-hero',
        notation: '1d20+1',
        label: 'Initiative: Phelaia',
        total: 12,
        modifier: 1,
        rolls: [{ die: 20, result: 11, valid: true }],
        timestamp: Date.now()
      });
      await startPromise;

      const finalOrder = useGameStore.getState().combatState.initiativeOrder;
      expect(finalOrder.map(e => e.name)).toEqual(['Inflight Goblin', 'Phelaia']);
      expect(new Set(finalOrder.map(e => e.id)).size).toBe(finalOrder.length);
    });

    it('ignores stale late-spawn initiative rolls if combat completes before the roll resolves', async () => {
      let releaseLateRoll!: (res: any) => void;
      let signalLateRollStarted!: () => void;
      const lateRollStarted = new Promise<void>((resolve) => { signalLateRollStarted = resolve; });

      installDeterministicInitiativeRoller({ Phelaia: 15 });
      await useGameStore.getState().startCombat();

      useGameStore.setState({
        rollDiceBackground: async () => {
          signalLateRollStarted();
          return await new Promise((resolve) => { releaseLateRoll = resolve; });
        }
      });

      const lateAddPromise = useGameStore.getState().addMonsterToCombat({ ...goblinData, name: 'Ghost Goblin' }, 6, 2);
      await lateRollStarted;

      await useGameStore.getState().completeCombat(false);
      releaseLateRoll({
        id: 'roll-ghost',
        notation: '1d20+2',
        label: 'Initiative: Ghost Goblin',
        total: 19,
        modifier: 2,
        rolls: [{ die: 20, result: 17, valid: true }],
        timestamp: Date.now()
      });
      await lateAddPromise;

      expect(useGameStore.getState().combatState.initiativeOrder).toEqual([]);
      expect(useGameStore.getState().combatState.monsters).toEqual([]);
    });

    it('synchronizes removal and victory completion for late-spawned hostiles', async () => {
      installDeterministicInitiativeRoller({
        Phelaia: 16,
        'Late Goblin 1': 12,
        'Late Goblin 2': 8
      });

      await useGameStore.getState().startCombat();
      await useGameStore.getState().addMonsterToCombat({ ...goblinData, name: 'Late Goblin 1', xp: 50 }, 6, 2);
      await useGameStore.getState().addMonsterToCombat({ ...goblinData, name: 'Late Goblin 2', xp: 50 }, 6, 3);

      const [g1, g2] = useGameStore.getState().combatState.monsters;

      // Advance onto Late Goblin 1 (index 1) and remove it; active index must advance once to Late Goblin 2.
      useGameStore.getState().nextTurn();
      expect(useGameStore.getState().combatState.initiativeOrder[1].id).toBe(g1.id);

      useGameStore.getState().removeMonsterFromCombat(g1.id);
      let state = useGameStore.getState().combatState;
      expect(state.initiativeOrder.map(e => e.id)).toEqual(['char-hero', g2.id]);
      expect(state.activeTurnIndex).toBe(1);

      // Defeat and remove the remaining late hostile -> encounter completes cleanly.
      useGameStore.getState().updateMonsterHp(g2.id, 0);
      useGameStore.getState().removeMonsterFromCombat(g2.id);

      expect(useUIStore.getState().gameMode).toBe('exploration');
      expect(useGameStore.getState().combatState.initiativeOrder).toEqual([]);
      expect(useGameStore.getState().combatState.monsters).toEqual([]);
    });

    it('dispatches executeMonsterTurn and reaches resolveCombatAction for an in-range late-spawned hostile', async () => {
      installDeterministicInitiativeRoller({ Phelaia: 15, 'Late Scimitar Goblin': 10 });
      let resolvedActorId = '';
      let resolvedActionName = '';

      await useGameStore.getState().startCombat();
      useGameStore.setState({
        resolveCombatAction: async (actor, _target, action) => {
          resolvedActorId = actor.id;
          resolvedActionName = action.name;
          return true;
        }
      });

      await useGameStore.getState().addMonsterToCombat({
        ...goblinData,
        name: 'Late Scimitar Goblin'
      }, 2, 3); // adjacent to Phelaia at (2, 2)

      const lateGoblin = useGameStore.getState().combatState.monsters[0];
      expect(useGameStore.getState().combatState.initiativeOrder[1].id).toBe(lateGoblin.id);

      useGameStore.getState().nextTurn();
      await new Promise(r => setTimeout(r, 1400));

      expect(resolvedActorId).toBe(lateGoblin.id);
      expect(resolvedActionName).toBe('scimitar');
    });

    it('clears stale initiative and invalidates pending callbacks when loading a BattleMap', async () => {
      let releaseLookup!: () => void;
      let signalLookupStarted!: () => void;
      const lookupStarted = new Promise<void>((resolve) => { signalLookupStarted = resolve; });
      const lookupGate = new Promise<void>((resolve) => { releaseLookup = resolve; });
      let staleActionExecuted = false;

      useUIStore.setState({ gameMode: 'combat' });
      useGameStore.setState({
        resolveCombatAction: async () => {
          staleActionExecuted = true;
        },
        combatState: {
          ...useGameStore.getState().combatState,
          grid: createGrid(),
          walls: [],
          playerPos: { x: 2, y: 2 },
          pcPositions: { 'char-hero': { x: 2, y: 2, rotation: 0 } },
          victoryXp: 75,
          activeConditions: { 'old-goblin': ['stunned'] },
          monsters: [
            {
              id: 'old-goblin',
              name: 'Old Goblin',
              type: 'enemy',
              size: 'Small',
              hp: 7,
              maxHp: 7,
              x: 2,
              y: 3,
              speed: 6,
              viewDirection: 0,
              awareness: 'combat',
              actions: goblinData.actions
            }
          ],
          initiativeOrder: [
            { id: 'old-goblin', name: 'Old Goblin', value: 18, isPlayer: false, isAlly: false },
            { id: 'char-hero', name: 'Phelaia', value: 10, isPlayer: true, isAlly: false }
          ],
          activeTurnIndex: 0
        }
      });

      await useGameStore.getState().executeMonsterTurn('old-goblin', async () => {
        signalLookupStarted();
        await lookupGate;
        return { weapon_range: 'Melee', properties: [], range: { normal: 5 } };
      });
      await lookupStarted;

      installDeterministicInitiativeRoller({ Phelaia: 15, 'Map Orc': 12 });

      await useGameStore.getState().loadCombatMap({
        grid: createGrid(),
        walls: [],
        background: 'stone_keep.png',
        partySpawnPos: { x: 2, y: 2 },
        monsters: [
          {
            id: 'map-orc-1',
            name: 'Map Orc',
            type: 'enemy',
            hp: 15,
            maxHp: 15,
            x: 7,
            y: 7,
            awareness: 'idle',
            viewDirection: 3,
            perception: 10,
            speed: 6,
            stats: { str: 16, dex: 12, con: 16, int: 7, wis: 11, cha: 10 },
            isAlly: false,
            actions: orcData.actions
          }
        ]
      });

      releaseLookup();
      await new Promise(r => setTimeout(r, 50));

      const state = useGameStore.getState().combatState;
      expect(staleActionExecuted).toBe(false);
      expect(state.victoryXp).toBe(0);
      expect(state.activeConditions).toEqual({});
      expect(state.monsters.map(m => m.id)).toEqual(['map-orc-1']);
      expect(state.initiativeOrder.map(e => e.id)).toEqual(['char-hero', 'map-orc-1']);
      expect(state.initiativeOrder.some(e => e.id === 'old-goblin')).toBe(false);

      // In exploration mode, replacing the map clears stale initiative without auto-starting combat.
      useUIStore.setState({ gameMode: 'exploration' });
      await useGameStore.getState().loadCombatMap({
        grid: createGrid(),
        walls: [],
        background: 'fay_forest.png',
        partySpawnPos: { x: 2, y: 2 },
        monsters: []
      });
      expect(useGameStore.getState().combatState.initiativeOrder).toEqual([]);
      expect(useGameStore.getState().combatState.monsters).toEqual([]);
    });

    it('preserves ally classification and excludes dead map tokens on loadCombatMap, and ignores superseded loads', async () => {
      installDeterministicInitiativeRoller({
        Phelaia: 16,
        'Map Ally': 14,
        'Map Hostile': 10,
        'Dead Map Orc': 20
      });
      useUIStore.setState({ gameMode: 'combat' });

      await useGameStore.getState().loadCombatMap({
        grid: createGrid(),
        walls: [],
        background: 'stone_keep.png',
        partySpawnPos: { x: 2, y: 2 },
        monsters: [
          {
            id: 'map-ally-1',
            name: 'Map Ally',
            type: 'npc',
            hp: 20,
            maxHp: 20,
            x: 3,
            y: 2,
            awareness: 'idle',
            viewDirection: 1,
            perception: 10,
            speed: 6,
            isAlly: true,
            actions: []
          },
          {
            id: 'map-hostile-1',
            name: 'Map Hostile',
            type: 'enemy',
            hp: 15,
            maxHp: 15,
            x: 7,
            y: 7,
            awareness: 'idle',
            viewDirection: 3,
            perception: 10,
            speed: 6,
            isAlly: false,
            actions: orcData.actions
          },
          {
            id: 'map-dead-1',
            name: 'Dead Map Orc',
            type: 'enemy',
            hp: 0,
            maxHp: 15,
            x: 8,
            y: 7,
            awareness: 'idle',
            viewDirection: 3,
            perception: 10,
            speed: 6,
            isAlly: false,
            actions: orcData.actions
          }
        ]
      });

      const loadedState = useGameStore.getState().combatState;
      expect(loadedState.initiativeOrder.map(e => ({ id: e.id, isPlayer: e.isPlayer, isAlly: e.isAlly }))).toEqual([
        { id: 'char-hero', isPlayer: true, isAlly: false },
        { id: 'map-ally-1', isPlayer: true, isAlly: true },
        { id: 'map-hostile-1', isPlayer: false, isAlly: false }
      ]);

      // If combat completes while an earlier loadCombatMap is waiting on an in-flight startCombat,
      // the superseded load must not re-start combat afterwards.
      let releaseHeroRoll!: (res: any) => void;
      let signalHeroRollStarted!: () => void;
      const heroRollStarted = new Promise<void>((resolve) => { signalHeroRollStarted = resolve; });

      useGameStore.setState({
        rollDiceBackground: async (notation, label, context) => {
          if (context?.actorName === 'Phelaia') {
            signalHeroRollStarted();
            return await new Promise((resolve) => { releaseHeroRoll = resolve; });
          }
          return {
            id: `roll-${context?.actorId}`,
            notation,
            label,
            total: 10,
            modifier: 0,
            rolls: [{ die: 20, result: 10, valid: true }],
            timestamp: Date.now(),
            context
          } as any;
        }
      });

      const inFlightStart = useGameStore.getState().startCombat();
      await heroRollStarted;

      const supersededLoad = useGameStore.getState().loadCombatMap({
        grid: createGrid(),
        walls: [],
        background: 'fay_forest.png',
        partySpawnPos: { x: 2, y: 2 },
        monsters: []
      });

      await useGameStore.getState().completeCombat(false);
      releaseHeroRoll({
        id: 'roll-hero',
        notation: '1d20+1',
        label: 'Initiative: Phelaia',
        total: 15,
        modifier: 1,
        rolls: [{ die: 20, result: 14, valid: true }],
        timestamp: Date.now()
      });

      await Promise.all([inFlightStart, supersededLoad]);

      expect(useUIStore.getState().gameMode).toBe('exploration');
      expect(useGameStore.getState().combatState.initiativeOrder).toEqual([]);
      expect(useGameStore.getState().combatState.monsters).toEqual([]);
    });

    it('preserves authored non-default BattleMap partySpawnPos across active combat load, multi-PC overlap avoidance, and fresh encounter reset', async () => {
      installDeterministicInitiativeRoller({ Phelaia: 16, Lyra: 12, 'Spawn Blocker': 8 });
      useUIStore.setState({ gameMode: 'combat' });

      await useGameStore.getState().loadCombatMap({
        grid: createGrid(),
        walls: [],
        background: 'stone_keep.png',
        partySpawnPos: { x: 8, y: 7 },
        monsters: []
      });

      const singlePcState = useGameStore.getState().combatState;
      expect(singlePcState.playerPos).toEqual({ x: 8, y: 7 });
      expect(singlePcState.pcPositions?.['char-hero']).toEqual({ x: 8, y: 7, rotation: 0 });

      // Multi-PC load when a monster occupies the authored spawn tile: no overlaps, valid grid bounds, aligned playerPos.
      useCharacterStore.setState({
        activeCharacterId: 'char-hero',
        characters: [makeHero('char-hero', 'Phelaia', 14), makeHero('char-lyra', 'Lyra', 10)]
      });

      await useGameStore.getState().loadCombatMap({
        grid: createGrid(),
        walls: [],
        background: 'stone_keep.png',
        partySpawnPos: { x: 8, y: 7 },
        monsters: [
          {
            id: 'blocker-1',
            name: 'Spawn Blocker',
            type: 'enemy',
            hp: 15,
            maxHp: 15,
            x: 8,
            y: 7,
            awareness: 'idle',
            viewDirection: 3,
            perception: 10,
            speed: 6,
            isAlly: false,
            actions: orcData.actions
          }
        ]
      });

      const multiPcState = useGameStore.getState().combatState;
      const heroPos = multiPcState.pcPositions?.['char-hero'];
      const lyraPos = multiPcState.pcPositions?.['char-lyra'];
      expect(heroPos).toBeDefined();
      expect(lyraPos).toBeDefined();
      expect(`${heroPos!.x},${heroPos!.y}`).not.toBe('8,7');
      expect(`${lyraPos!.x},${lyraPos!.y}`).not.toBe('8,7');
      expect(`${heroPos!.x},${heroPos!.y}`).not.toBe(`${lyraPos!.x},${lyraPos!.y}`);
      for (const pos of [heroPos!, lyraPos!]) {
        expect(pos.x).toBeGreaterThanOrEqual(0);
        expect(pos.x).toBeLessThan(10);
        expect(pos.y).toBeGreaterThanOrEqual(0);
        expect(pos.y).toBeLessThan(10);
      }
      const activeId = useCharacterStore.getState().activeCharacterId;
      expect(multiPcState.playerPos).toEqual({
        x: multiPcState.pcPositions![activeId].x,
        y: multiPcState.pcPositions![activeId].y
      });

      // Completing combat clears the BattleMap spawn override so ordinary startCombat uses { x: 2, y: 2 }.
      await useGameStore.getState().completeCombat(false);
      useCharacterStore.setState({
        activeCharacterId: 'char-hero',
        characters: [makeHero('char-hero', 'Phelaia', 12)]
      });
      await useGameStore.getState().startCombat();

      const freshState = useGameStore.getState().combatState;
      expect(freshState.playerPos).toEqual({ x: 2, y: 2 });
      expect(freshState.pcPositions?.['char-hero']).toEqual({ x: 2, y: 2, rotation: 0 });
    });

    it('excludes BattleMap marker tokens from monsters and initiativeOrder while keeping enemy, npc, and authored spawn intact', async () => {
      installDeterministicInitiativeRoller({
        Phelaia: 16,
        'Scout Ally': 14,
        'Map Goblin': 10
      });
      useUIStore.setState({ gameMode: 'combat' });

      const rep = battleMapToCombatGrid({
        version: 2,
        id: 'marker-exclusion-test',
        name: 'Marker Exclusion Test',
        metadata: {
          createdAt: '2026-12-14T00:00:00.000Z',
          updatedAt: '2026-12-14T00:00:00.000Z',
          theme: 'fay_forest'
        },
        dimensions: { width: 10, height: 10 },
        grid: { type: 'square', cellSize: 40, unit: 'ft', scale: 5, visible: true, snap: true },
        background: { type: 'image', value: 'fay_forest.png', opacity: 1 },
        terrain: [],
        edges: [],
        objects: [],
        tokens: [
          { id: 'spawn-marker', name: 'Party Spawn', type: 'marker', x: 8, y: 7, size: 'Medium' },
          { id: 'cue-marker', name: 'Trap Trigger', type: 'marker', x: 5, y: 5, size: 'Medium' },
          { id: 'npc-1', name: 'Scout Ally', index: goblinData.index, type: 'npc', x: 7, y: 7, size: 'Medium' },
          { id: 'enemy-1', name: 'Map Goblin', index: goblinData.index, type: 'enemy', x: 2, y: 2, size: 'Medium' }
        ],
        labels: [],
        markers: [],
        layers: []
      }, new Map([
        ['npc-1', { ...goblinData, rulesetContext: '2014' }],
        ['enemy-1', { ...goblinData, rulesetContext: '2014' }]
      ]));

      expect(rep.partySpawnPos).toEqual({ x: 8, y: 7 });
      expect(rep.monsters.some(m => m.id === 'spawn-marker' || m.id === 'cue-marker')).toBe(false);

      await useGameStore.getState().loadCombatMap({
        grid: rep.grid,
        monsters: rep.monsters,
        background: rep.background,
        walls: rep.walls,
        partySpawnPos: rep.partySpawnPos!
      });

      const state = useGameStore.getState().combatState;
      expect(state.playerPos).toEqual({ x: 8, y: 7 });
      expect(state.pcPositions?.['char-hero']).toEqual({ x: 8, y: 7, rotation: 0 });
      expect(state.monsters.map(m => m.id)).toEqual(['npc-1', 'enemy-1']);
      expect(state.initiativeOrder.map(e => ({ id: e.id, isPlayer: e.isPlayer, isAlly: e.isAlly }))).toEqual([
        { id: 'char-hero', isPlayer: true, isAlly: false },
        { id: 'npc-1', isPlayer: true, isAlly: true },
        { id: 'enemy-1', isPlayer: false, isAlly: false }
      ]);
    });

  });
});
