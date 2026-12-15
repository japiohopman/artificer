import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  battleMapToCombatGrid,
  hydrateBattleMapToCombatGrid
} from '../src/components/devkit/BattleMapEditor/persistence/battleMapToCombatGrid';
import { fetchMonsterData } from '../src/services/storageService';
import { useAtlasStore } from '../src/store/useAtlasStore';
import { useGameStore } from '../src/store/useGameStore';
import { useEditorStore } from '../src/components/devkit/BattleMapEditor/state/editorStore';
import { placeSelectedTokenAt } from '../src/components/devkit/BattleMapEditor/tools/toolHandlers';

type Ruleset = '2014' | '2024';

const goblinIndex = 'tjwqogi3a4ual7lc';
const oldAdultBlackDragonIndex = 'm4ex4mu5ihcr3tmf';
const adultBlackDragon2024Index = 'mmadultblackdrag';

const readRecord = (ruleset: Ruleset, index: string) => {
  const relativePath = ruleset === '2014'
    ? (index === oldAdultBlackDragonIndex
      ? 'public/assets/atlas/enemies/json/14/dragon/m4ex4mu5ihcr3tmf.json'
      : 'public/assets/atlas/enemies/json/14/humanoid/tjwqogi3a4ual7lc.json')
    : 'public/assets/atlas/enemies/json/24/dragon/mmadultblackdrag.json';
  return JSON.parse(readFileSync(join(process.cwd(), relativePath), 'utf8'));
};

const createRecord = (ruleset: Ruleset, index = goblinIndex, overrides: Record<string, any> = {}) => ({
  ...readRecord(ruleset, index),
  index,
  ruleset,
  rulesetContext: ruleset,
  ...overrides
});

const createEntry = (ruleset: Ruleset, index: string, name: string) => ({
  index,
  name,
  ruleset,
  path: ruleset === '2014'
    ? '/assets/atlas/enemies/json/14/' + (index === oldAdultBlackDragonIndex ? 'dragon' : 'humanoid') + '/' + index + '.json'
    : '/assets/atlas/enemies/json/24/dragon/' + index + '.json'
});

const createMap = (tokens: Array<Record<string, any>>) => ({
  version: 2,
  id: 'atlas-hydration-test',
  name: 'Atlas Hydration Test',
  metadata: {
    createdAt: '2026-12-15T00:00:00.000Z',
    updatedAt: '2026-12-15T00:00:00.000Z',
    theme: 'fay_forest'
  },
  dimensions: { width: 10, height: 10 },
  grid: { type: 'square', cellSize: 40, unit: 'ft', scale: 5, visible: true, snap: true },
  background: { type: 'image', value: 'fay_forest.png', opacity: 1 },
  terrain: [],
  edges: [],
  walls: [],
  objects: [],
  tokens: [
    { id: 'party-spawn', name: 'Party Spawn', type: 'player', x: 1, y: 1, size: 'Medium' },
    ...tokens
  ],
  labels: [],
  markers: [],
  portals: [],
  layers: []
} as any);

const loaders = (
  entries: ReturnType<typeof createEntry>[],
  records: Record<string, any>,
  onLoad?: (index: string, ruleset: Ruleset, jsonPath?: string) => void
) => ({
  loadMonsterList: async (_ruleset: Ruleset) => entries,
  loadMonsterData: async (index: string, ruleset: Ruleset, jsonPath?: string) => {
    onLoad?.(index, ruleset, jsonPath);
    return records[ruleset + ':' + index] ?? null;
  }
});

describe('BattleMap canonical Atlas hydration (#436)', () => {
  it('hydrates a map with an empty Atlas Zustand list from the active ruleset index and full JSON', async () => {
    const previousAtlasState = useAtlasStore.getState();
    try {
      useAtlasStore.setState({ monstersList: [], monstersListRuleset: null });

      const map = createMap([
        { id: 'enemy-goblin', name: 'Goblin Scout', index: 'goblin', type: 'enemy', x: 6, y: 7, size: 'Small' }
      ]);
      const result = await hydrateBattleMapToCombatGrid(map, '2014');

      expect(result.monsters).toHaveLength(1);
      expect(result.monsters[0].index).toBe(goblinIndex);
      expect(result.monsters[0].hp).toBe(7);
      expect(result.monsters[0].maxHp).toBe(7);
      expect(result.monsters[0].stats).toEqual({ str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 });
      expect(result.monsters[0].armor_class).toBe(12);
      expect(result.monsters[0].speed).toBe(6);
      expect(result.monsters[0].perception).toBe(9);
      expect(result.monsters[0].actions?.some(action => action.name === 'scimitar')).toBe(true);
      expect(useAtlasStore.getState().monstersList).toEqual([]);
    } finally {
      useAtlasStore.setState(previousAtlasState);
    }
  });

  it('rejects a category/list summary that is not a full monster JSON record', async () => {
    const summary = {
      index: goblinIndex,
      name: 'goblin',
      ruleset: '2014',
      hit_points: 7,
      armor_class: 12,
      speed: { walk: '30 ft.' }
    };
    const map = createMap([
      { id: 'summary-token', name: 'Goblin', index: goblinIndex, type: 'enemy', x: 3, y: 3, size: 'Small' }
    ]);

    await expect(hydrateBattleMapToCombatGrid(
      map,
      '2014',
      loaders([createEntry('2014', goblinIndex, 'goblin')], { ['2014:' + goblinIndex]: summary })
    )).rejects.toThrow(/missing canonical ability scores|only a list summary/i);
  });

  it('preserves canonical Atlas mechanics and distinct portrait/token artwork plus token overrides', async () => {
    const canonical = createRecord('2014', goblinIndex);
    const map = createMap([
      {
        id: 'enemy-token',
        name: 'Goblin Scout',
        index: goblinIndex,
        type: 'enemy',
        x: 4,
        y: 6,
        size: 'Large',
        imageUrl: '/assets/custom/goblin-token-override.webp'
      }
    ]);
    const result = await hydrateBattleMapToCombatGrid(
      map,
      '2014',
      loaders([createEntry('2014', goblinIndex, 'goblin')], { ['2014:' + goblinIndex]: canonical })
    );
    const monster = result.monsters[0];

    expect(monster.id).toBe('enemy-token');
    expect(monster.x).toBe(4);
    expect(monster.y).toBe(6);
    expect(monster.size).toBe('Large');
    expect(monster.hp).toBe(canonical.hit_points);
    expect(monster.maxHp).toBe(canonical.hit_points);
    expect(monster.stats).toEqual(canonical.stats);
    expect(monster.armor_class).toBe(12);
    expect(monster.speed).toBe(6);
    expect(monster.senses).toEqual(canonical.senses);
    expect(monster.actions).toEqual(canonical.actions);
    expect(monster.special_abilities).toEqual(canonical.special_abilities);
    expect(monster.tokenUrl).toBe('/assets/custom/goblin-token-override.webp');
    expect(monster.imageUrl).toBe('/assets/custom/goblin-token-override.webp');
    expect(monster.portraitUrl).toBe('/assets/atlas/enemies/images/goblin.webp');
  });

  it('fails explicitly when an Atlas index or full JSON file cannot be resolved', async () => {
    const map = createMap([
      { id: 'missing-token', name: 'Missing Creature', index: 'not-a-real-atlas-index', type: 'enemy', x: 5, y: 5, size: 'Medium' }
    ]);

    await expect(hydrateBattleMapToCombatGrid(
      map,
      '2014',
      loaders([createEntry('2014', goblinIndex, 'goblin')], {})
    )).rejects.toThrow(/unresolved Atlas index/i);

    await expect(hydrateBattleMapToCombatGrid(
      createMap([{ id: 'missing-file-token', name: 'Goblin', index: goblinIndex, type: 'enemy', x: 5, y: 5, size: 'Medium' }]),
      '2014',
      loaders([createEntry('2014', goblinIndex, 'goblin')], {})
    )).rejects.toThrow(/could not be loaded/i);
  });

  it('fails explicitly for hostile records without an actionable Atlas attack definition', async () => {
    const incomplete = createRecord('2014', goblinIndex, { actions: [] });
    const map = createMap([
      { id: 'no-attack-token', name: 'Unarmed Monster', index: goblinIndex, type: 'enemy', x: 5, y: 5, size: 'Medium' }
    ]);

    await expect(hydrateBattleMapToCombatGrid(
      map,
      '2014',
      loaders([createEntry('2014', goblinIndex, 'goblin')], { ['2014:' + goblinIndex]: incomplete })
    )).rejects.toThrow(/no canonical attack action/i);
  });

  it('resolves a legacy token without an index only when its exact Atlas name match is unique', async () => {
    const map = createMap([
      { id: 'legacy-token', name: 'Goblin', type: 'enemy', x: 5, y: 5, size: 'Medium' }
    ]);
    const record = createRecord('2014', goblinIndex);

    const result = await hydrateBattleMapToCombatGrid(
      map,
      '2014',
      loaders([createEntry('2014', goblinIndex, 'Goblin')], { ['2014:' + goblinIndex]: record })
    );
    expect(result.monsters[0].index).toBe(goblinIndex);

    await expect(hydrateBattleMapToCombatGrid(
      map,
      '2014',
      loaders([
        createEntry('2014', goblinIndex, 'Goblin'),
        createEntry('2014', 'second-goblin-id', 'goblin')
      ], {})
    )).rejects.toThrow(/matches 2 records/i);
  });

  it('hydrates same-named creatures independently from their canonical 2014 and 2024 Atlas records', async () => {
    const calls: string[] = [];
    const map14 = createMap([
      { id: 'adult-dragon-14', name: 'Adult Black Dragon', index: oldAdultBlackDragonIndex, type: 'enemy', x: 2, y: 3, size: 'Huge' }
    ]);
    const map24 = createMap([
      { id: 'adult-dragon-24', name: 'Adult Black Dragon', index: adultBlackDragon2024Index, type: 'enemy', x: 7, y: 6, size: 'Huge' }
    ]);

    const record14 = createRecord('2014', oldAdultBlackDragonIndex);
    const record24 = createRecord('2024', adultBlackDragon2024Index);
    const result14 = await hydrateBattleMapToCombatGrid(
      map14,
      '2014',
      loaders([createEntry('2014', oldAdultBlackDragonIndex, 'adult black dragon')], {
        ['2014:' + oldAdultBlackDragonIndex]: record14
      }, (index, ruleset) => calls.push(ruleset + ':' + index))
    );
    const result24 = await hydrateBattleMapToCombatGrid(
      map24,
      '2024',
      loaders([createEntry('2024', adultBlackDragon2024Index, 'adult black dragon')], {
        ['2024:' + adultBlackDragon2024Index]: record24
      }, (index, ruleset) => calls.push(ruleset + ':' + index))
    );

    expect(calls).toEqual([
      '2014:' + oldAdultBlackDragonIndex,
      '2024:' + adultBlackDragon2024Index
    ]);
    expect(result14.monsters[0].index).toBe(oldAdultBlackDragonIndex);
    expect(result14.monsters[0].hp).toBe(195);
    expect(result24.monsters[0].index).toBe(adultBlackDragon2024Index);
    expect(result24.monsters[0].hp).toBe(195);
  });

  it('translates a legacy 2014 Foundry ID to a unique 2024 Atlas record without rewriting the map token', async () => {
    const map = createMap([
      { id: 'legacy-dragon-token', name: 'Adult Black Dragon', index: oldAdultBlackDragonIndex, type: 'enemy', x: 8, y: 8, size: 'Huge' }
    ]);
    const oldRecord = {
      ...createRecord('2014', oldAdultBlackDragonIndex, { name: 'adult black dragon' }),
      index: oldAdultBlackDragonIndex,
      ruleset: '2014',
      rulesetContext: '2014'
    };
    const currentRecord = {
      ...readRecord('2024', adultBlackDragon2024Index),
      index: adultBlackDragon2024Index,
      ruleset: '2024',
      rulesetContext: '2024'
    };
    const calls: string[] = [];
    const result = await hydrateBattleMapToCombatGrid(
      map,
      '2024',
      loaders(
        [createEntry('2024', adultBlackDragon2024Index, 'adult black dragon')],
        {
          ['2014:' + oldAdultBlackDragonIndex]: oldRecord,
          ['2024:' + adultBlackDragon2024Index]: currentRecord
        },
        (index, ruleset) => calls.push(ruleset + ':' + index)
      )
    );

    expect(calls).toContain('2014:' + oldAdultBlackDragonIndex);
    expect(calls).toContain('2024:' + adultBlackDragon2024Index);
    expect(result.monsters[0].index).toBe(adultBlackDragon2024Index);
    expect(map.tokens[1].index).toBe(oldAdultBlackDragonIndex);
    expect(result.monsters[0].hp).toBe(currentRecord.hit_points);
    expect(result.monsters[0].actions).toEqual(currentRecord.actions);
  });

  it('rejects a full record whose ruleset identity differs from the active ruleset', async () => {
    const wrongRuleset = createRecord('2014', goblinIndex);
    const map = createMap([
      { id: 'cross-contamination-token', name: 'Goblin', index: goblinIndex, type: 'enemy', x: 5, y: 5, size: 'Medium' }
    ]);

    await expect(hydrateBattleMapToCombatGrid(
      map,
      '2024',
      loaders([createEntry('2024', goblinIndex, 'Goblin')], { ['2024:' + goblinIndex]: wrongRuleset })
    )).rejects.toThrow(/belongs to 2014, not the active 2024 ruleset/i);
  });

  it('loads one full Atlas record for repeated indexes but preserves each token as a separate combatant', async () => {
    let calls = 0;
    const record = createRecord('2014', goblinIndex);
    const map = createMap([
      { id: 'goblin-a', name: 'Goblin A', index: goblinIndex, type: 'enemy', x: 2, y: 3, size: 'Small' },
      { id: 'goblin-b', name: 'Goblin B', index: goblinIndex, type: 'enemy', x: 7, y: 6, size: 'Small' }
    ]);

    const result = await hydrateBattleMapToCombatGrid(
      map,
      '2014',
      loaders([createEntry('2014', goblinIndex, 'goblin')], { ['2014:' + goblinIndex]: record }, () => { calls += 1; })
    );

    expect(calls).toBe(1);
    expect(result.monsters.map(monster => monster.id)).toEqual(['goblin-a', 'goblin-b']);
    expect(result.monsters.map(monster => [monster.x, monster.y])).toEqual([[2, 3], [7, 6]]);
  });

  it('persists the selected canonical Atlas index and token artwork when placing a new map token', () => {
    const previousAtlasState = useAtlasStore.getState();
    const previousEditorState = useEditorStore.getState();
    const previousGameState = useGameStore.getState();

    try {
      useGameStore.setState({ ruleset: '2014' });
      useAtlasStore.setState({
        monstersList: [{
          name: 'goblin',
          index: goblinIndex,
          type: 'humanoid',
          size: 'Small',
          image: '/assets/atlas/enemies/tokens/humanoid/Goblin.webp',
          imageUrl: '/assets/atlas/enemies/images/goblin.webp'
        }],
        monstersListRuleset: '2014'
      });
      useEditorStore.setState({
        map: { ...previousEditorState.map, tokens: [] },
        selectedStampIndex: goblinIndex,
        selectedStampCategory: 'Tokens'
      });

      placeSelectedTokenAt(4, 5);
      const token = useEditorStore.getState().map.tokens[0];

      expect(token.index).toBe(goblinIndex);
      expect(token.name).toBe('goblin');
      expect(token.type).toBe('enemy');
      expect(token.x).toBe(4);
      expect(token.y).toBe(5);
      expect(token.imageUrl).toBe('/assets/atlas/enemies/tokens/humanoid/Goblin.webp');
    } finally {
      useAtlasStore.setState(previousAtlasState);
      useEditorStore.setState(previousEditorState);
      useGameStore.setState(previousGameState);
    }
  });

  it('requires supplied hydrated records at the pure adapter boundary', () => {
    const map = createMap([
      { id: 'unhydrated-token', name: 'Goblin', index: goblinIndex, type: 'enemy', x: 2, y: 3, size: 'Small' }
    ]);
    expect(() => battleMapToCombatGrid(map)).toThrow(/without hydrated Atlas data/i);
  });

  it('rejects Atlas data with missing canonical ability scores rather than manufacturing defaults', async () => {
    const invalid = createRecord('2014', goblinIndex, {
      stats: { str: 8 },
      strength: undefined,
      dexterity: undefined,
      constitution: undefined,
      intelligence: undefined,
      wisdom: undefined,
      charisma: undefined
    });
    const map = createMap([
      { id: 'invalid-stats-token', name: 'Goblin', index: goblinIndex, type: 'enemy', x: 2, y: 3, size: 'Small' }
    ]);

    await expect(hydrateBattleMapToCombatGrid(
      map,
      '2014',
      loaders([createEntry('2014', goblinIndex, 'goblin')], { ['2014:' + goblinIndex]: invalid })
    )).rejects.toThrow(/missing canonical ability scores/i);
  });

  it('keeps token art out of the normalized portrait URL when only one Atlas art role is present', async () => {
    const record = await fetchMonsterData(goblinIndex, '2014');
    expect(record).not.toBeNull();
    expect(record.imageUrl).toBe('/assets/atlas/enemies/images/goblin.webp');
    expect(record.image).toBe('/assets/atlas/enemies/tokens/humanoid/Goblin.webp');
  });
  it('rejects ambiguous human-readable Atlas aliases but keeps exact canonical IDs selectable', async () => {
    const entries = [
      createEntry('2024', 'dmgillusorycreat', 'Illusory Creature'),
      createEntry('2024', 'phbilucreature00', 'Illusory Creature')
    ];
    const aliasMap = createMap([
      { id: 'legacy-alias', name: 'Illusory Creature', index: 'illusory-creature', type: 'enemy', x: 4, y: 4, size: 'Medium' }
    ]);
    let aliasRecordLoads = 0;
    await expect(hydrateBattleMapToCombatGrid(
      aliasMap,
      '2024',
      loaders(entries, {}, () => { aliasRecordLoads += 1; })
    )).rejects.toThrow(/matches 2 records/i);
    expect(aliasRecordLoads).toBe(0);

    const exactMap = createMap([
      { id: 'exact-id', name: 'Illusory Creature', index: 'dmgillusorycreat', type: 'enemy', x: 4, y: 4, size: 'Medium' }
    ]);
    const exactRecord = createRecord('2024', 'dmgillusorycreat');
    const exactResult = await hydrateBattleMapToCombatGrid(
      exactMap,
      '2024',
      loaders(entries, { ['2024:dmgillusorycreat']: exactRecord })
    );
    expect(exactResult.monsters[0].index).toBe('dmgillusorycreat');
  });

  it('passes the canonical JSON path from the resolved ruleset index to the record loader', async () => {
    const entry = createEntry('2014', goblinIndex, 'goblin');
    let loadedPath: string | undefined;
    const result = await hydrateBattleMapToCombatGrid(
      createMap([{ id: 'path-token', name: 'Goblin', index: goblinIndex, type: 'enemy', x: 3, y: 3, size: 'Small' }]),
      '2014',
      loaders([entry], { ['2014:' + goblinIndex]: createRecord('2014', goblinIndex) },
        (_index, _ruleset, jsonPath) => { loadedPath = jsonPath; })
    );
    expect(result.monsters).toHaveLength(1);
    expect(loadedPath).toBe(entry.path);
  });

  it('rejects records whose ruleset and rulesetContext metadata conflict', async () => {
    const conflict = createRecord('2014', goblinIndex, {
      ruleset: '2014',
      rulesetContext: '2024'
    });
    await expect(hydrateBattleMapToCombatGrid(
      createMap([{ id: 'conflict-token', name: 'Goblin', index: goblinIndex, type: 'enemy', x: 3, y: 3, size: 'Small' }]),
      '2014',
      loaders([createEntry('2014', goblinIndex, 'goblin')], { ['2014:' + goblinIndex]: conflict })
    )).rejects.toThrow(/conflicting ruleset metadata/i);
  });

  it('rejects an attack whose only damage dice is after the first damage entry', async () => {
    const malformedAttack = createRecord('2014', goblinIndex, {
      actions: [{ name: 'Malformed attack', damage: [{}, { damage_dice: '1d6' }] }]
    });
    await expect(hydrateBattleMapToCombatGrid(
      createMap([{ id: 'bad-damage-token', name: 'Goblin', index: goblinIndex, type: 'enemy', x: 3, y: 3, size: 'Small' }]),
      '2014',
      loaders([createEntry('2014', goblinIndex, 'goblin')], { ['2014:' + goblinIndex]: malformedAttack })
    )).rejects.toThrow(/no canonical attack action/i);
  });

  it('rejects duplicate creature token IDs before loading any Atlas record', async () => {
    let recordLoads = 0;
    const map = createMap([
      { id: 'duplicate-creature', name: 'Goblin', index: goblinIndex, type: 'enemy', x: 2, y: 2, size: 'Small' },
      { id: 'duplicate-creature', name: 'Hobgoblin', index: goblinIndex, type: 'enemy', x: 3, y: 3, size: 'Medium' }
    ]);
    await expect(hydrateBattleMapToCombatGrid(
      map,
      '2014',
      loaders([createEntry('2014', goblinIndex, 'goblin')], { ['2014:' + goblinIndex]: createRecord('2014', goblinIndex) },
        () => { recordLoads += 1; })
    )).rejects.toThrow(/duplicate creature token ID/i);
    expect(recordLoads).toBe(0);
  });

  it('uses canonical Tiny size for a dragon and falls back to type only when size is absent', () => {
    const previousAtlasState = useAtlasStore.getState();
    const previousEditorState = useEditorStore.getState();
    const previousGameState = useGameStore.getState();
    try {
      useGameStore.setState({ ruleset: '2014' });
      useAtlasStore.setState({
        monstersList: [{ name: 'Pseudodragon', index: 'tiny-dragon', type: 'dragon', size: 'Tiny' }],
        monstersListRuleset: '2014'
      });
      useEditorStore.setState({
        map: { ...previousEditorState.map, tokens: [] },
        selectedStampIndex: 'tiny-dragon',
        selectedStampCategory: 'Tokens'
      });
      placeSelectedTokenAt(2, 2);
      expect(useEditorStore.getState().map.tokens[0].size).toBe('Medium');

      useAtlasStore.setState({
        monstersList: [{ name: 'Dragon Without Size', index: 'unknown-size-dragon', type: 'dragon' }],
        monstersListRuleset: '2014'
      });
      useEditorStore.setState({
        map: { ...useEditorStore.getState().map, tokens: [] },
        selectedStampIndex: 'unknown-size-dragon',
        selectedStampCategory: 'Tokens'
      });
      placeSelectedTokenAt(4, 4);
      expect(useEditorStore.getState().map.tokens[0].size).toBe('Large');
    } finally {
      useAtlasStore.setState(previousAtlasState);
      useEditorStore.setState(previousEditorState);
      useGameStore.setState(previousGameState);
    }
  });

  it('keeps failed Atlas list loads retryable and guards async editor/tester requests', () => {
    const atlasSource = readFileSync(join(process.cwd(), 'src/store/useAtlasStore.ts'), 'utf8');
    const paletteSource = readFileSync(join(process.cwd(), 'src/components/devkit/BattleMapEditor/components/ToolPalette.tsx'), 'utf8');
    const editorSource = readFileSync(join(process.cwd(), 'src/components/devkit/BattleMapEditor/BattleMapEditor.tsx'), 'utf8');
    const testerSource = readFileSync(join(process.cwd(), 'src/components/devkit/CombatTester.tsx'), 'utf8');

    expect(atlasSource).toContain('monstersListRuleset: richList.length > 0 ? activeRuleset : null');
    expect(atlasSource).toContain('monstersListRuleset: richMonsters.length > 0 ? activeRuleset : null');
    expect(paletteSource).toContain('previousRulesetRef.current !== ruleset');
    expect(paletteSource).toContain('if (monstersListRuleset !== ruleset)');
    expect(editorSource).toContain('deploymentRequestId.current');
    expect(editorSource).toContain('isCurrentDeployment()');
    expect(testerSource).toContain('customMapRequestId.current');
    expect(testerSource).toContain('spellListRequestId.current');
    expect(testerSource).toContain('isCurrentRequest()');
  });

});
