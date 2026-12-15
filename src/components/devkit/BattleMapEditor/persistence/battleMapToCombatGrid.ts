import { BattleMap, MapEdge, WallSegment, MapPortal } from '../types/battleMap';
import { TacticalCell, CombatMonster } from '../../../../store/useGameStore';
import {
  fetchMonsterData,
  fetchMonsterList,
  getActiveRulesetContext
} from '../../../../services/storageService';

type Ruleset = '2014' | '2024';
type AtlasMonsterIndexEntry = Awaited<ReturnType<typeof fetchMonsterList>>[number];

export interface CombatGridRepresentation {
  grid: TacticalCell[][];
  monsters: CombatMonster[];
  background: string | null;
  walls: (WallSegment | MapEdge)[];
  partySpawnPos: { x: number; y: number } | null;
  portals?: MapPortal[];
}

export interface BattleMapMonsterAtlasLoaders {
  loadMonsterList?: (ruleset: Ruleset) => Promise<AtlasMonsterIndexEntry[]>;
  loadMonsterData?: (index: string, ruleset: Ruleset, jsonPath?: string) => Promise<any | null>;
}

const normalizeAtlasName = (value: string): string => value
  .normalize('NFKC')
  .trim()
  .toLowerCase()
  .replace(/[_-]+/g, ' ')
  .replace(/\s+/g, ' ');

const readFiniteNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const readArmorClass = (value: any): number | null => {
  const candidate = Array.isArray(value)
    ? value[0]?.value
    : (value && typeof value === 'object' ? value.value : value);
  return readFiniteNumber(candidate);
};

const readWalkSpeedInCells = (speed: any): number => {
  const walk = speed?.walk;
  if (typeof walk === 'number' && Number.isFinite(walk)) {
    return Math.max(0, Math.round(walk / 5));
  }
  if (typeof walk === 'string') {
    const match = walk.match(/(-?\d+(?:\.\d+)?)\s*ft\b/i);
    if (match) return Math.max(0, Math.round(Number(match[1]) / 5));
  }
  // No walk speed is not the same as a fabricated default movement speed.
  return 0;
};

const getTokenDescription = (token: any): string =>
  '"' + (token.name || 'Unnamed token') + '" (' + token.id + ')';

const getAtlasEntryPath = (entry: AtlasMonsterIndexEntry): string =>
  entry.path || (entry as any).json_path || '';

const resolveAtlasEntryForToken = async (
  token: any,
  activeRuleset: Ruleset,
  entries: AtlasMonsterIndexEntry[],
  getCachedMonsterData: (index: string, ruleset: Ruleset, jsonPath?: string) => Promise<any | null>
): Promise<{ entry: AtlasMonsterIndexEntry }> => {
  const tokenDescription = getTokenDescription(token);

  if (!token.index) {
    const legacyMatches = entries.filter(entry =>
      normalizeAtlasName(entry.name) === normalizeAtlasName(token.name || '')
    );
    if (legacyMatches.length === 1) return { entry: legacyMatches[0] };
    if (legacyMatches.length > 1) {
      throw new Error(
        'Legacy map token ' + tokenDescription + ' has no Atlas index and its exact name matches ' +
        legacyMatches.length + ' records in the ' + activeRuleset + ' Atlas. Assign a canonical Atlas index before deployment.'
      );
    }
    throw new Error(
      'Legacy map token ' + tokenDescription + ' has no Atlas index and does not match exactly one canonical ' +
      activeRuleset + ' Atlas monster name. Assign a canonical Atlas index before deployment.'
    );
  }

  // An exact canonical ID always wins, even when another creature shares its display name.
  const exactMatch = entries.find(entry => entry.index === token.index);
  if (exactMatch) return { entry: exactMatch };

  // Human-readable legacy aliases must resolve to exactly one active-ruleset entry.
  const aliasMatches = entries.filter(entry =>
    normalizeAtlasName(entry.name) === normalizeAtlasName(token.index)
  );
  if (aliasMatches.length === 1) return { entry: aliasMatches[0] };
  if (aliasMatches.length > 1) {
    throw new Error(
      'Map token ' + tokenDescription + ' uses legacy Atlas alias "' + token.index +
      '", which matches ' + aliasMatches.length + ' records in the active ' + activeRuleset +
      ' Atlas. Assign one of the canonical Atlas indexes before deployment.'
    );
  }

  // Foundry uses different IDs for many creatures between 2014 and 2024. Resolve only
  // a true ID from the other ruleset, then map its canonical name to one active record.
  const otherRuleset: Ruleset = activeRuleset === '2014' ? '2024' : '2014';
  const previousRecord = await getCachedMonsterData(token.index, otherRuleset);
  if (previousRecord?.index === token.index && previousRecord?.name) {
    const crossRulesetMatches = entries.filter(entry =>
      normalizeAtlasName(entry.name) === normalizeAtlasName(previousRecord.name)
    );
    if (crossRulesetMatches.length === 1) {
      return { entry: crossRulesetMatches[0] };
    }
    if (crossRulesetMatches.length > 1) {
      throw new Error(
        'Map token ' + tokenDescription + ' references ' + otherRuleset + ' Atlas index "' + token.index +
        '", but its canonical name "' + previousRecord.name + '" matches multiple records in the ' +
        activeRuleset + ' Atlas. Resolve the map token to a unique canonical creature.'
      );
    }
  }

  throw new Error(
    'Map token ' + tokenDescription + ' has unresolved Atlas index "' + token.index +
    '" for the active ' + activeRuleset + ' ruleset. Select a valid Atlas creature or repair the saved token index.'
  );
};
const toCombatMonster = (token: any, data: any, ruleset: Ruleset): CombatMonster => {
  const tokenDescription = getTokenDescription(token);
  if (data.ruleset && data.rulesetContext && data.ruleset !== data.rulesetContext) {
    throw new Error(
      'Atlas record "' + data.name + '" (' + data.index + ') has conflicting ruleset metadata: ruleset "' +
      data.ruleset + '" does not match rulesetContext "' + data.rulesetContext + '".'
    );
  }
  const dataRuleset = data.rulesetContext || data.ruleset;
  if (dataRuleset !== ruleset) {
    throw new Error(
      'Atlas record "' + data.name + '" (' + data.index + ') belongs to ' +
      String(dataRuleset || 'an unknown ruleset') + ', not the active ' + ruleset + ' ruleset.'
    );
  }
  if (typeof data.index !== 'string' || !data.index.trim()) {
    throw new Error('Atlas hydration for map token ' + tokenDescription + ' returned a record without a canonical index.');
  }

  const hitPoints = readFiniteNumber(data.hit_points);
  if (hitPoints === null || hitPoints < 0) {
    throw new Error(
      'Atlas monster "' + data.name + '" (' + data.index + ') has no valid hit_points value required by combat.'
    );
  }

  const armorClass = readArmorClass(data.armor_class);
  if (armorClass === null) {
    throw new Error(
      'Atlas monster "' + data.name + '" (' + data.index + ') has no valid armor_class value required by combat.'
    );
  }

  const sourceStats = data.stats || {};
  const stats = {
    str: readFiniteNumber(sourceStats.str ?? data.strength),
    dex: readFiniteNumber(sourceStats.dex ?? data.dexterity),
    con: readFiniteNumber(sourceStats.con ?? data.constitution),
    int: readFiniteNumber(sourceStats.int ?? data.intelligence),
    wis: readFiniteNumber(sourceStats.wis ?? data.wisdom),
    cha: readFiniteNumber(sourceStats.cha ?? data.charisma)
  };
  const missingAbilities = Object.entries(stats).filter(([, value]) => value === null).map(([key]) => key);
  if (missingAbilities.length > 0) {
    throw new Error(
      'Atlas monster "' + data.name + '" (' + data.index + ') is missing canonical ability scores: ' +
      missingAbilities.join(', ') + '. Repair the Atlas record before deploying this map.'
    );
  }

  const actions = Array.isArray(data.actions) ? data.actions : [];
  const hasAttackDefinition = actions.some((action: any) =>
    Array.isArray(action?.damage) &&
    typeof action.damage[0]?.damage_dice === 'string' &&
    action.damage[0].damage_dice.trim().length > 0
  );
  if (token.type !== 'npc' && !hasAttackDefinition) {
    throw new Error(
      'Atlas monster "' + data.name + '" (' + data.index + ') has no canonical attack action with damage_dice. ' +
      'It cannot be deployed as a hostile/neutral combatant until its Atlas action data is repaired.'
    );
  }

  return {
    id: token.id,
    index: data.index,
    name: token.name,
    type: token.type === 'enemy' ? 'enemy' : (token.type === 'npc' ? 'npc' : 'neutral'),
    hp: hitPoints,
    maxHp: hitPoints,
    x: token.x,
    y: token.y,
    // Keep imageUrl compatible with the existing CombatGrid renderer while preserving
    // canonical token and portrait art separately for the later #422 presentation migration.
    imageUrl: (typeof token.imageUrl === 'string' && token.imageUrl) || (typeof data.imageUrl === 'string' ? data.imageUrl : undefined),
    tokenUrl: (typeof token.imageUrl === 'string' && token.imageUrl) || (typeof data.image === 'string' ? data.image : undefined),
    portraitUrl: typeof data.imageUrl === 'string' ? data.imageUrl : undefined,
    awareness: 'idle',
    viewDirection: 3,
    perception: readFiniteNumber(data.senses?.passive_perception) ?? 0,
    senses: data.senses && typeof data.senses === 'object' ? data.senses : undefined,
    speed: readWalkSpeedInCells(data.speed),
    speedData: data.speed && typeof data.speed === 'object' ? data.speed : undefined,
    size: token.size,
    creatureSize: typeof data.size === 'string' ? data.size : undefined,
    isAlly: token.type === 'npc',
    stats: stats as CombatMonster['stats'],
    armor_class: armorClass,
    xp: readFiniteNumber(data.xp) ?? undefined,
    actions,
    special_abilities: Array.isArray(data.special_abilities) ? data.special_abilities : undefined
  };
};

/**
 * Pure authoring-to-runtime adapter. Every creature token must already have a fully
 * hydrated active-ruleset Atlas record keyed by its MapToken ID.
 */
export function battleMapToCombatGrid(
  map: BattleMap,
  monsterDataByTokenId: ReadonlyMap<string, any> = new Map()
): CombatGridRepresentation {
  const { width, height } = map.dimensions;
  const grid: TacticalCell[][] = [];

  for (let y = 0; y < height; y++) {
    const row: TacticalCell[] = [];
    for (let x = 0; x < width; x++) row.push({ x, y, type: 'floor', explored: true });
    grid.push(row);
  }

  if (map.terrain && Array.isArray(map.terrain)) {
    for (const terrain of map.terrain) {
      if (terrain.x >= 0 && terrain.x < width && terrain.y >= 0 && terrain.y < height) {
        grid[terrain.y][terrain.x].type = (terrain.type || 'floor') as any;
        if (terrain.elevation !== undefined) grid[terrain.y][terrain.x].elevation = terrain.elevation;
        if (terrain.movementCost !== undefined) grid[terrain.y][terrain.x].movementCost = terrain.movementCost;
        if (terrain.hazards && terrain.hazards.length > 0) grid[terrain.y][terrain.x].hazards = terrain.hazards;
      }
    }
  }

  const walls: (WallSegment | MapEdge)[] = [];
  if (map.edges && Array.isArray(map.edges) && map.edges.length > 0) {
    for (const edge of map.edges) {
      walls.push({
        id: edge.id,
        orientation: edge.orientation,
        x: edge.x,
        y: edge.y,
        type: edge.type,
        doorState: edge.doorState
      });
    }
  } else if (map.walls && Array.isArray(map.walls)) {
    for (const wall of map.walls) {
      walls.push({
        id: wall.id,
        orientation: wall.orientation,
        x: wall.x,
        y: wall.y,
        type: wall.type,
        doorState: wall.doorState
      });
    }
  }

  let partySpawnPos: { x: number; y: number } | null = null;
  const monsters: CombatMonster[] = [];
  for (const token of map.tokens || []) {
    if (token.type === 'player' || (token.type === 'marker' && token.name.toLowerCase().includes('spawn'))) {
      if (!partySpawnPos) partySpawnPos = { x: token.x, y: token.y };
    }
    if (token.type === 'player' || token.type === 'marker') continue;

    const atlasRecord = monsterDataByTokenId.get(token.id);
    if (!atlasRecord) {
      throw new Error(
        'Map token ' + getTokenDescription(token) + ' reached the runtime adapter without hydrated Atlas data.'
      );
    }
    const recordRuleset = atlasRecord.rulesetContext || atlasRecord.ruleset;
    if (recordRuleset !== '2014' && recordRuleset !== '2024') {
      throw new Error('Hydrated Atlas record for map token ' + getTokenDescription(token) + ' has no ruleset identity.');
    }
    monsters.push(toCombatMonster(token, atlasRecord, recordRuleset));
  }

  if (!partySpawnPos && map.portals && Array.isArray(map.portals)) {
    const entrancePortal = map.portals.find(portal => portal.type === 'entrance');
    if (entrancePortal) partySpawnPos = { x: entrancePortal.x, y: entrancePortal.y };
  }
  if (!partySpawnPos && map.markers && Array.isArray(map.markers)) {
    const entranceMarker = map.markers.find(marker =>
      marker.type === 'entrance' ||
      marker.name.toLowerCase().includes('entrance') ||
      marker.name.toLowerCase().includes('spawn')
    );
    if (entranceMarker) partySpawnPos = { x: entranceMarker.x, y: entranceMarker.y };
  }

  const background = map.metadata?.theme ? map.metadata.theme + '.png' : 'fay_forest.png';
  return { grid, monsters, background, walls, partySpawnPos, portals: map.portals || [] };
}

/**
 * Resolve every creature token against the active ruleset's canonical enemy index and
 * full JSON record before constructing runtime combatants. Multiple tokens referencing
 * one Atlas index share one fetch but remain distinct positioned combatants.
 */
export async function hydrateBattleMapToCombatGrid(
  map: BattleMap,
  requestedRuleset?: Ruleset,
  loaders: BattleMapMonsterAtlasLoaders = {}
): Promise<CombatGridRepresentation> {
  const activeRuleset = getActiveRulesetContext(requestedRuleset);
  const folder = activeRuleset === '2024' ? '24' : '14';
  const loadList = loaders.loadMonsterList || fetchMonsterList;
  const loadRecord = loaders.loadMonsterData || fetchMonsterData;
  const creatureTokens = (map.tokens || []).filter(token => token.type !== 'player' && token.type !== 'marker');
  const seenTokenIds = new Set<string>();
  for (const token of creatureTokens) {
    if (typeof token.id !== 'string' || !token.id.trim()) {
      throw new Error('BattleMap contains a creature token without a valid ID. Assign unique IDs before deployment.');
    }
    if (seenTokenIds.has(token.id)) {
      throw new Error('BattleMap contains duplicate creature token ID "' + token.id + '". Give every creature token a unique ID before deployment.');
    }
    seenTokenIds.add(token.id);
  }

  if (creatureTokens.length === 0) return battleMapToCombatGrid(map, new Map());

  const indexedMonsters = await loadList(activeRuleset);
  const entries = (Array.isArray(indexedMonsters) ? indexedMonsters : []).filter(entry => {
    const jsonPath = entry.path || (entry as any).json_path || '';
    return Boolean(entry.index && entry.name && jsonPath.includes('/' + folder + '/'));
  });
  if (entries.length === 0) {
    throw new Error(
      'The ' + activeRuleset + ' Atlas enemy index could not be loaded. Map combatant tokens were not deployed.'
    );
  }

  const requestCache = new Map<string, Promise<any | null>>();
  const getCachedMonsterData = (index: string, ruleset: Ruleset, jsonPath?: string): Promise<any | null> => {
    const cacheKey = ruleset + ':' + index + ':' + (jsonPath || '');
    if (!requestCache.has(cacheKey)) requestCache.set(cacheKey, loadRecord(index, ruleset, jsonPath));
    return requestCache.get(cacheKey)!;
  };

  const hydratedByTokenId = new Map<string, any>();
  await Promise.all(creatureTokens.map(async token => {
    const resolved = await resolveAtlasEntryForToken(
      token,
      activeRuleset,
      entries,
      getCachedMonsterData
    );
    const data = await getCachedMonsterData(resolved.entry.index, activeRuleset, getAtlasEntryPath(resolved.entry));
    if (!data) {
      throw new Error(
        'Full Atlas JSON for map token ' + getTokenDescription(token) + ' (' + resolved.entry.index +
        ') could not be loaded from the ' + activeRuleset + ' ruleset. Check that the indexed JSON file exists and is valid.'
      );
    }
    if (data.index !== resolved.entry.index) {
      throw new Error(
        'Atlas index mismatch for map token ' + getTokenDescription(token) + ': index entry "' +
        resolved.entry.index + '" returned record "' + String(data.index || 'missing index') + '".'
      );
    }
    // Detailed validation happens before anything is converted to a CombatMonster.
    toCombatMonster(token, data, activeRuleset);
    hydratedByTokenId.set(token.id, data);
  }));

  return battleMapToCombatGrid(map, hydratedByTokenId);
}
