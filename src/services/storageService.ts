/**
 * Service to handle GitHub commits using a Personal Access Token.
 */

import { soundService } from './soundService';
import { useGameStore } from '../store/useGameStore';
import { migrateCharacterV1ToV2 } from '../lib/migrationUtils';
import { resolveEnemyArtworkUrl } from '../lib/enemyArtworkResolver';

export const REPO = process.env.GITHUB_REPO || "japiohopman/artificer";
export const BRANCH = process.env.GITHUB_BRANCH || "main";

// Schema caches to prevent redundant local / proxy network waterfalls
const monsterCache: Record<string, any> = {};
const materialCache: Record<string, any> = {};
const equipmentCache: Record<string, any> = {};
const magicItemCache: Record<string, any> = {};
const spellCache: Record<string, any> = {};
const backgroundCache: Record<string, any> = {};
const classLevelCache: Record<string, any[]> = {};
let monsterCategoriesCache: Partial<Record<'2014' | '2024', any[]>> = {};
let monsterMappingCache: Partial<Record<'2014' | '2024', Record<string, string>>> = {};
let materialCategoriesCache: any[] | null = null;
let materialMappingCache: Record<string, string> | null = null;
let equipmentCategoriesCache: any[] | null = null;
let equipmentMappingCache: Record<string, string> | null = null;
let materialsListCache: any[] | null = null;
let equipmentListCache: any[] | null = null;
let magicItemListCache: any[] | null = null;
let spellListCache: any[] | null = null;

async function safeJson(res: Response): Promise<any> {
  if (!res.ok) return null;
  try {
    const text = await res.text();
    if (!text || text.trim() === '') return null;
    
    const trimmed = text.trim();
    if (!((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']')))) {
      return null;
    }

    try {
      // Attempt standard parse first to avoid unnecessary (and potentially corruptive) regex cleaning
      return JSON.parse(text);
    } catch (e) {
      try {
        // Fallback cleaning for common JSON issues like trailing dots or missing leading zeros
        const cleaned = text.trim()
          .replace(/(\d+)\.(?!\d)/g, '$1.0')  // 15. -> 15.0
          .replace(/(?<!\d)\.(\d+)/g, '0.$1') // .5 -> 0.5
          .replace(/,\s*([}\]])/g, '$1');     // Trailing commas
        return JSON.parse(cleaned);
      } catch (e2) {
        console.warn("safeJson: Malformed JSON detected, returning null.", e2);
        return null;
      }
    }
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') {
      // Silently ignore abort errors as they are expected during navigation or rapid updates
      return null;
    }
    console.error("Failed to parse JSON response:", e);
    return null;
  }
}

const subclassCache: Record<string, any> = {};

export async function fetchSubclassesList(ruleset?: '2014' | '2024', classFilter?: string): Promise<{ name: string; index: string; classIndex?: string }[]> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  const versionFolder = activeRuleset === '2024' ? '24' : '14';
  const cleanClassFilter = classFilter ? classFilter.toLowerCase().trim() : undefined;

  let list: { name: string; index: string; classIndex?: string }[] = [];

  // Node CLI local filesystem fallback for unit test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      const dirPath = pathModule.resolve(process.cwd(), `public/assets/atlas/subclasses/json/${versionFolder}`);
      let files: string[] = [];
      if (fs.existsSync(dirPath)) {
        files = fs.readdirSync(dirPath).filter((f: string) => f.endsWith('.json'));
      } else if (activeRuleset === '2014') {
        const rootDir = pathModule.resolve(process.cwd(), 'public/assets/atlas/subclasses/json');
        if (fs.existsSync(rootDir)) {
          files = fs.readdirSync(rootDir).filter((f: string) => f.endsWith('.json') && f !== 'index.json');
        }
      }

      list = files.map((f: string) => {
        const filePath = activeRuleset === '2024'
          ? pathModule.resolve(process.cwd(), `public/assets/atlas/subclasses/json/${versionFolder}/${f}`)
          : pathModule.resolve(process.cwd(), `public/assets/atlas/subclasses/json/${f}`);
        let classIndex: string | undefined = undefined;
        let name: string = f.replace('.json', '').replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase());
        try {
          if (fs.existsSync(filePath)) {
            const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            classIndex = content.class?.index;
            if (content.name) name = content.name;
          }
        } catch (e) {}
        return { name, index: f.replace('.json', ''), classIndex };
      });

      if (cleanClassFilter) {
        list = list.filter(item => item.classIndex?.toLowerCase() === cleanClassFilter);
      }
      return list;
    } catch (e) {}
  }

  // Browser / Network resolution
  if (activeRuleset === '2024') {
    try {
      const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/subclasses/json/24?ref=${BRANCH}&t=${Date.now()}`;
      const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
      const res = await fetch(url);
      const files = await safeJson(res);
      if (Array.isArray(files)) {
        const indices = files
          .filter((f: any) => f.name && f.name.endsWith('.json'))
          .map((f: any) => f.name.replace('.json', ''));

        const subclassRecords: ({ name: string; index: string; classIndex?: string } | null)[] = await Promise.all(
          indices.map(async (idx: string) => {
            const data = await fetchSubclassData(idx, '2024');
            if (!data) return null;
            return {
              index: String(data.index || idx),
              name: String(data.name || idx.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase())),
              classIndex: data.class?.index ? String(data.class.index) : undefined
            };
          })
        );

        list = subclassRecords.filter((s): s is { name: string; index: string; classIndex?: string } => s !== null);
      }
    } catch (e) {}
  } else {
    try {
      const localRes = await fetch('/assets/atlas/subclasses/index.json');
      if (localRes.ok) {
        const data = await localRes.json();
        if (Array.isArray(data)) {
          list = data.map((s: any) => ({
            name: s.name || s.index.replace(/_/g, ' '),
            index: s.index,
            classIndex: s.class?.index
          }));
        }
      }
    } catch (e) {}
  }

  if (cleanClassFilter) {
    list = list.filter(item => item.classIndex?.toLowerCase() === cleanClassFilter);
  }

  return list;
}

export async function fetchSubclassData(index: string, ruleset?: '2014' | '2024'): Promise<any> {
  if (!index) return null;

  const activeRuleset = getActiveRulesetContext(ruleset);
  const cacheKey = `${activeRuleset}:${index}`;
  if (subclassCache[cacheKey]) return subclassCache[cacheKey];

  const versionFolder = activeRuleset === '2024' ? '24' : '14';
  const cleanIndex = index.toLowerCase().trim();
  const underscoreIndex = cleanIndex.replace(/[:-]/g, '_');
  const hyphenatedIndex = cleanIndex.replace(/[:_]/g, '-');

  const candidatePaths: string[] = [
    `/assets/atlas/subclasses/json/${versionFolder}/${underscoreIndex}.json`,
    `/assets/atlas/subclasses/json/${versionFolder}/${hyphenatedIndex}.json`,
  ];

  if (versionFolder === '14') {
    candidatePaths.push(`/assets/atlas/subclasses/json/${underscoreIndex}.json`);
    candidatePaths.push(`/assets/atlas/subclasses/json/${hyphenatedIndex}.json`);
  }

  let data: any = null;
  let resolvedPath: string | null = null;

  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      for (const candidate of candidatePaths) {
        const fullFsPath = pathModule.resolve(process.cwd(), `public${candidate}`);
        if (fs.existsSync(fullFsPath)) {
          const fileContent = fs.readFileSync(fullFsPath, 'utf8');
          data = JSON.parse(fileContent);
          resolvedPath = candidate;
          break;
        }
      }
    } catch (e) {}
  }

  if (!data) {
    for (const path of candidatePaths) {
      try {
        const res = await fetch(path);
        if (res.ok) {
          const parsed = await safeJson(res);
          if (parsed) {
            data = parsed;
            resolvedPath = path;
            break;
          }
        }
      } catch (e) {}
    }
  }

  if (!data) {
    const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/subclasses/json/${versionFolder}/${underscoreIndex}.json?t=${Date.now()}`;
    try {
      const res = await fetch(`/api/raw?url=${encodeURIComponent(githubUrl)}`);
      data = await safeJson(res);
      if (data) resolvedPath = githubUrl;
    } catch (e) {
      data = null;
    }
  }

  if (!data) return null;

  const actualPath = resolvedPath || data.url || '';
  const actualRuleset: '2014' | '2024' = (actualPath.includes('/24/') || actualPath.includes('/2024/')) ? '2024' : '2014';

  if (activeRuleset === '2024' && actualRuleset !== '2024') {
    return null;
  }

  const result = {
    ...data,
    rulesetContext: actualRuleset,
    imageUrl: normalizeImageUrl(data.image || data.imageUrl, 'subclasses', cleanIndex)
  };

  subclassCache[cacheKey] = result;
  return result;
}

export async function fetchRecruitNPCList(): Promise<{ name: string; path: string; index: string }[]> {
  try {
    const localRes = await fetch('/assets/atlas/characters/recruit_npc/index.json');
    if (localRes.ok) {
      const data = await localRes.json();
      if (Array.isArray(data)) {
        return data.map((f: any) => ({
          name: f.name || f.index.replace(/_/g, ' '),
          path: f.path || `/assets/atlas/characters/recruit_npc/${f.index}.json`,
          index: f.index
        }));
      }
    }
  } catch (e) {}

  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/characters/recruit_npc?ref=${BRANCH}&t=${Date.now()}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;

  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    return files
      .filter((f: any) => f.name.endsWith('.json'))
      .map((f: any) => ({
        name: f.name.replace('.json', '').replace(/_/g, ' '),
        path: f.path,
        index: f.name.replace('.json', '')
      }));
  } catch (e) {
    console.error("Error fetching Recruit NPC list:", e);
    return [];
  }
}

export async function fetchRecruitNPCData(index: string): Promise<any> {
  let data: any = null;
  // Try local first
  try {
    const res = await fetch(`/assets/atlas/characters/recruit_npc/${index}.json`);
    if (res.ok) {
      data = await res.json();
    }
  } catch (e) {}

  if (!data) {
    const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/characters/recruit_npc/${index}.json?t=${Date.now()}`;
    const url = `/api/raw?url=${encodeURIComponent(githubUrl)}`;
    try {
      const res = await fetch(url);
      data = await safeJson(res);
    } catch (e) {
      return null;
    }
  }

  return data ? migrateCharacterV1ToV2(data) : null;
}

export async function fetchMonsterCategories(ruleset?: '2014' | '2024'): Promise<{ name: string; index: string; monsters: any[] }[]> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  const versionFolder = getRulesetVersionFolder(activeRuleset);
  if (monsterCategoriesCache[activeRuleset]) return monsterCategoriesCache[activeRuleset]!;

  let result: any[] = [];
  const categoryIndexName = 'index_' + versionFolder + '.json';

  // Node CLI local filesystem path used by unit tests. Only read the active ruleset tree.
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      const catIndexPath = pathModule.resolve(
        process.cwd(),
        'public/assets/atlas/enemies_categories/' + categoryIndexName
      );
      if (fs.existsSync(catIndexPath)) {
        const categoryList = JSON.parse(fs.readFileSync(catIndexPath, 'utf8'));
        if (Array.isArray(categoryList)) {
          result = categoryList.map((entry: any) => {
            const categoryPath = pathModule.resolve(
              process.cwd(),
              'public/assets/atlas/enemies_categories/json/' + versionFolder + '/' + entry.index + '.json'
            );
            return fs.existsSync(categoryPath)
              ? JSON.parse(fs.readFileSync(categoryPath, 'utf8'))
              : null;
          }).filter((category: any) => category !== null);
        }
      }
    } catch (error) {
      console.warn('Failed to load ' + activeRuleset + ' monster categories from local Atlas files.', error);
    }
    if (result.length > 0) {
      monsterCategoriesCache[activeRuleset] = result;
      return result;
    }
  }

  // Browser/local asset resolution remains inside the requested ruleset directory.
  try {
    const indexResponse = await fetch('/assets/atlas/enemies_categories/' + categoryIndexName);
    if (indexResponse.ok) {
      const categoryList = await indexResponse.json();
      if (Array.isArray(categoryList)) {
        const categories = await Promise.all(categoryList.map(async (entry: any) => {
          const response = await fetch(
            '/assets/atlas/enemies_categories/json/' + versionFolder + '/' + entry.index + '.json'
          );
          return response.ok ? response.json() : null;
        }));
        result = categories.filter(category => category !== null);
      }
    }
  } catch (error) {
    console.warn('Failed to load ' + activeRuleset + ' monster categories from local assets.', error);
  }
  if (result.length > 0) {
    monsterCategoriesCache[activeRuleset] = result;
    return result;
  }

  // GitHub fallback is also versioned; never read the unversioned category directory.
  if (typeof window !== 'undefined') {
    const githubUrl = 'https://api.github.com/repos/' + REPO + '/contents/public/assets/atlas/enemies_categories/json/' + versionFolder + '?ref=' + BRANCH;
    try {
      const response = await fetch('/api/fetch?url=' + encodeURIComponent(githubUrl));
      const files = await safeJson(response);
      if (Array.isArray(files)) {
        const categories = await Promise.all(files
          .filter((file: any) => typeof file.name === 'string' && file.name.endsWith('.json'))
          .map(async (file: any) => {
            const rawUrl = 'https://raw.githubusercontent.com/' + REPO + '/' + BRANCH + '/' + file.path;
            const rawResponse = await fetch('/api/raw?url=' + encodeURIComponent(rawUrl));
            return await safeJson(rawResponse);
          }));
        result = categories.filter(category => category !== null);
      }
    } catch (error) {
      console.error('Error fetching ' + activeRuleset + ' monster categories:', error);
    }
  }

  if (result.length > 0) monsterCategoriesCache[activeRuleset] = result;
  return result;
}

export async function fetchMonsterCategoryMapping(ruleset?: '2014' | '2024'): Promise<Record<string, string>> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  if (monsterMappingCache[activeRuleset]) return monsterMappingCache[activeRuleset]!;

  const categories = await fetchMonsterCategories(activeRuleset);
  const mapping: Record<string, string> = {};
  categories.forEach(category => {
    if (category && Array.isArray(category.monsters) && category.name) {
      category.monsters.forEach((monster: any) => {
        if (monster?.index) mapping[monster.index] = category.name;
      });
    }
  });

  if (Object.keys(mapping).length > 0) monsterMappingCache[activeRuleset] = mapping;
  return mapping;
}

export function getActiveRulesetContext(explicitRuleset?: '2014' | '2024'): '2014' | '2024' {
  if (explicitRuleset === '2014' || explicitRuleset === '2024') {
    return explicitRuleset;
  }
  try {
    const gameRuleset = useGameStore.getState()?.ruleset;
    if (gameRuleset === '2014' || gameRuleset === '2024') {
      return gameRuleset;
    }
  } catch (e) {}
  return '2014';
}

export function getRulesetVersionFolder(ruleset?: '2014' | '2024'): '14' | '24' {
  const active = getActiveRulesetContext(ruleset);
  return active === '2024' ? '24' : '14';
}

export async function fetchMonsterList(ruleset?: '2014' | '2024'): Promise<{ name: string; path: string; index: string; ruleset: string }[]> {
  const versionFolder = getRulesetVersionFolder(ruleset);
  const indexFileName = `index_${versionFolder}.json`;

  // Node CLI local filesystem fallback for unit test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      const indexPath = pathModule.resolve(process.cwd(), `public/assets/atlas/enemies/${indexFileName}`);
      if (fs.existsSync(indexPath)) {
        const data = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
        if (Array.isArray(data)) {
          return data.map((item: any) => ({
            ...item,
            name: item.name || item.index.replace(/_/g, ' '),
            path: item.json_path || `/assets/atlas/enemies/json/${versionFolder}/${item.category || ''}/${item.index}.json`,
            index: item.index
          }));
        }
      }
    } catch (e) {}
  }

  try {
    const localRes = await fetch(`/assets/atlas/enemies/${indexFileName}`);
    if (localRes.ok) {
      const data = await localRes.json();
      if (Array.isArray(data)) {
        return data.map((item: any) => ({
          ...item,
          name: item.name || item.index.replace(/_/g, ' '),
          path: item.json_path || `/assets/atlas/enemies/json/${versionFolder}/${item.category || ''}/${item.index}.json`,
          index: item.index
        }));
      }
    }
  } catch (e) {
    console.warn(`Local monster index ${indexFileName} not found, trying GitHub fallback...`);
  }

  if (typeof window !== 'undefined') {
    const githubIndexUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/enemies/${indexFileName}?t=${Date.now()}`;
    try {
      const res = await fetch(`/api/raw?url=${encodeURIComponent(githubIndexUrl)}`);
      const data = await safeJson(res);
      if (data && Array.isArray(data)) {
        return data.map((item: any) => ({
          ...item,
          name: item.name || item.index.replace(/_/g, ' '),
          path: item.json_path || `/assets/atlas/enemies/json/${versionFolder}/${item.category || ''}/${item.index}.json`,
          index: item.index
        }));
      }
    } catch (e) {}
  }

  return [];
}

export async function fetchMonsterData(index: string, ruleset?: '2014' | '2024', resolvedJsonPath?: string): Promise<any> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  let normalizedProvidedPath = resolvedJsonPath || '';
  if (normalizedProvidedPath.startsWith('public/')) {
    normalizedProvidedPath = normalizedProvidedPath.slice('public/'.length);
  } else if (normalizedProvidedPath.startsWith('/public/')) {
    normalizedProvidedPath = normalizedProvidedPath.slice('/public/'.length);
  }
  while (normalizedProvidedPath.startsWith('/')) {
    normalizedProvidedPath = normalizedProvidedPath.slice(1);
  }
  const providedPath = normalizedProvidedPath ? '/' + normalizedProvidedPath : null;
  const versionFolder = getRulesetVersionFolder(activeRuleset);
  const expectedVersionPrefix = `/assets/atlas/enemies/json/${versionFolder}/`;
  const normalizeIndexedPath = (value: string): string => {
    let normalized = value;
    if (normalized.startsWith('public/')) normalized = normalized.slice('public/'.length);
    while (normalized.startsWith('/')) normalized = normalized.slice(1);
    return '/' + normalized;
  };
  if (providedPath && !providedPath.startsWith(expectedVersionPrefix)) return null;

  const cacheKey = `${activeRuleset}:${index}:${providedPath || ''}`;
  if (monsterCache[cacheKey]) return monsterCache[cacheKey];

  let data: any = null;
  let resolvedPath: string | null = providedPath;

  // Node CLI local filesystem fallback for unit test environments.
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');

      if (!resolvedPath) {
        const indexFileName = `index_${versionFolder}.json`;
        const versionIndexPath = pathModule.resolve(process.cwd(), `public/assets/atlas/enemies/${indexFileName}`);
        let enemyIndex: any[] = [];
        if (fs.existsSync(versionIndexPath)) {
          enemyIndex = JSON.parse(fs.readFileSync(versionIndexPath, 'utf8'));
        }

        const exactEntry = enemyIndex.find((entry: any) => entry.index?.toLowerCase() === index.toLowerCase());
        const normalizedSearch = index.toLowerCase().replace(/[_-]/g, ' ').trim();
        const aliasMatches = enemyIndex.filter((entry: any) =>
          entry.name && entry.name.toLowerCase().replace(/[_-]/g, ' ').trim() === normalizedSearch
        );
        const entry = exactEntry || (aliasMatches.length === 1 ? aliasMatches[0] : null);
        if (entry?.json_path) {
          const indexedPath = normalizeIndexedPath(entry.json_path);
          if (indexedPath.startsWith(expectedVersionPrefix)) resolvedPath = indexedPath;
        }
      }

      if (!resolvedPath) {
        const subDir = pathModule.resolve(process.cwd(), `public/assets/atlas/enemies/json/${versionFolder}`);
        if (fs.existsSync(subDir)) {
          for (const category of fs.readdirSync(subDir)) {
            const candidate = pathModule.resolve(process.cwd(), 'public/assets/atlas/enemies/json', versionFolder, category, `${index}.json`);
            if (fs.existsSync(candidate)) {
              resolvedPath = `/assets/atlas/enemies/json/${versionFolder}/${category}/${index}.json`;
              break;
            }
          }
        }
      }

      if (resolvedPath) {
        const localRelativePath = resolvedPath.startsWith('/') ? resolvedPath.slice(1) : resolvedPath;
        const fullFsPath = pathModule.resolve(process.cwd(), 'public', localRelativePath);
        if (fs.existsSync(fullFsPath)) {
          data = JSON.parse(fs.readFileSync(fullFsPath, 'utf8'));
        }
      }
    } catch (e) {
      // Keep the browser/network fallback below available when local resolution fails.
    }
  }

  // Browser/network resolution remains strictly inside the active ruleset folder.
  if (!data) {
    if (!resolvedPath) {
      try {
        const indexFileName = `index_${versionFolder}.json`;
        const indexRes = await fetch(`/assets/atlas/enemies/${indexFileName}`);
        if (indexRes.ok) {
          const enemyIndex = await indexRes.json();
          if (Array.isArray(enemyIndex)) {
            const exactEntry = enemyIndex.find((entry: any) => entry.index?.toLowerCase() === index.toLowerCase());
            const normalizedSearch = index.toLowerCase().replace(/[_-]/g, ' ').trim();
            const aliasMatches = enemyIndex.filter((entry: any) =>
              entry.name && entry.name.toLowerCase().replace(/[_-]/g, ' ').trim() === normalizedSearch
            );
            const entry = exactEntry || (aliasMatches.length === 1 ? aliasMatches[0] : null);
            if (entry?.json_path) {
              const indexedPath = normalizeIndexedPath(entry.json_path);
              if (indexedPath.startsWith(expectedVersionPrefix)) resolvedPath = indexedPath;
            }
          }
        }
      } catch (e) {}
    }

    if (!resolvedPath) {
      try {
        const checkRes = await fetch(`/assets/atlas/enemies/json/${versionFolder}/${index}.json`, { method: 'HEAD' });
        if (checkRes.ok) {
          resolvedPath = `/assets/atlas/enemies/json/${versionFolder}/${index}.json`;
        }
      } catch (e) {}
    }

    if (!resolvedPath) {
      resolvedPath = `/assets/atlas/enemies/json/${versionFolder}/${index}.json`;
    }

    try {
      const res = await fetch(resolvedPath);
      if (res.ok) {
        data = await res.json();
      }
    } catch (e) {}
  }

  if (!data && resolvedPath && typeof window !== 'undefined') {
    const assetJsonPrefix = '/assets/atlas/enemies/json/';
    if (!resolvedPath.startsWith(assetJsonPrefix)) return null;
    const cleanSubpath = resolvedPath.slice(assetJsonPrefix.length);
    const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/enemies/json/${cleanSubpath}?t=${Date.now()}`;
    try {
      const res = await fetch(`/api/raw?url=${encodeURIComponent(githubUrl)}`);
      data = await safeJson(res);
    } catch (e) {
      console.error("Error fetching monster data from GitHub:", e);
    }
  }

  if (!data) return null;

  const actualPath = resolvedPath || data.url || '';
  const actualRuleset: '2014' | '2024' =
    (actualPath.includes('/24/') || actualPath.includes('/2024/')) ? '2024' : '2014';

  if (actualRuleset !== activeRuleset) return null;
  if (data.ruleset && data.rulesetContext && data.ruleset !== data.rulesetContext) return null;
  if (
    (data.ruleset && data.ruleset !== actualRuleset) ||
    (data.rulesetContext && data.rulesetContext !== actualRuleset)
  ) return null;

  const normalized = { ...data };

  // Normalize ability scores only when all six canonical values exist.
  const abilityKeys = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
  const abilitySources: Record<typeof abilityKeys[number], any> = {
    str: normalized.stats?.str ?? normalized.strength ?? normalized.STR,
    dex: normalized.stats?.dex ?? normalized.dexterity ?? normalized.DEX,
    con: normalized.stats?.con ?? normalized.constitution ?? normalized.CON,
    int: normalized.stats?.int ?? normalized.intelligence ?? normalized.INT,
    wis: normalized.stats?.wis ?? normalized.wisdom ?? normalized.WIS,
    cha: normalized.stats?.cha ?? normalized.charisma ?? normalized.CHA,
  };
  if (abilityKeys.every(key => typeof abilitySources[key] === 'number' && Number.isFinite(abilitySources[key]))) {
    normalized.stats = abilitySources;
  } else {
    delete normalized.stats;
  }

  // Normalize Armor Class without inventing a default value.
  const armorClassValue = Array.isArray(normalized.armor_class)
    ? normalized.armor_class[0]?.value
    : (typeof normalized.armor_class === 'object' && normalized.armor_class !== null
      ? normalized.armor_class.value
      : normalized.armor_class);
  if (typeof armorClassValue === 'number' && Number.isFinite(armorClassValue)) {
    normalized.armor_class = armorClassValue;
  } else {
    delete normalized.armor_class;
  }

  if (typeof normalized.challenge_rating !== 'undefined') {
    normalized.challenge_rating = String(normalized.challenge_rating);
  }

  if (normalized.index && normalized.index.includes('/')) {
    normalized.index = index;
  }

  if (!normalized.lore || normalized.lore.length < 10) {
    try {
      const fallbackRes = await fetch(`/assets/atlas/enemies/enemies_wiki/${index}.json`);
      if (fallbackRes.ok) {
        const wikiData = await fallbackRes.json();
        normalized.lore = wikiData.lore || wikiData.mainLore || normalized.lore;
        normalized.wikiData = wikiData.wikiData || wikiData.sections || wikiData;
      }
    } catch (e) {}
  }

  const finalResult = {
    ...normalized,
    rulesetContext: actualRuleset,
    imageUrl: normalizeImageUrl(normalized.imageUrl || normalized.image_url, 'enemies', index, normalized.name)
  };
  monsterCache[cacheKey] = finalResult;
  return finalResult;
}
export async function fetchMaterialData(index: string): Promise<any> {
  if (materialCache[index]) return materialCache[index];
  // Local first
  try {
    const res = await fetch(`/assets/atlas/materials/json/${index}.json`);
    if (res.ok) {
      const data = await res.json();
      const finalResult = { ...data, imageUrl: normalizeImageUrl(data.imageUrl, 'materials', index, data.name) };
      materialCache[index] = finalResult;
      return finalResult;
    }
  } catch (e) {}

  const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/materials/json/${index}.json?t=${Date.now()}`;
  const url = `/api/raw?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    const data = await safeJson(res);
    if (!data) return null;
    return {
      ...data,
      imageUrl: normalizeImageUrl(data.imageUrl, 'materials', index, data.name)
    };
  } catch (e) {
    console.error("Error fetching material data:", e);
    return null;
  }
}

export function getCachedEquipment(index: string, ruleset?: '2014' | '2024'): any | null {
  const activeRuleset = getActiveRulesetContext(ruleset);
  const cached = equipmentCache[`${activeRuleset}:${index}`];
  if (cached && cached.rulesetContext === activeRuleset) {
    return cached;
  }
  return null;
}

export async function fetchEquipmentData(index: string, ruleset?: '2014' | '2024'): Promise<any> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  const cacheKey = `${activeRuleset}:${index}`;
  if (equipmentCache[cacheKey]) return equipmentCache[cacheKey];

  const versionFolder = getRulesetVersionFolder(ruleset);
  const cleanIndex = index.toLowerCase().replace(/_/g, '-');
  const packNames = ['burglars-pack', 'explorers-pack', 'dungeoneers-pack', 'priests-pack', 'entertainers-pack', 'scholars-pack', 'diplomats-pack'];

  // Node CLI local filesystem fallback for unit test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const path = await import('path');
      let nodePath: string | null = null;

      if (packNames.includes(cleanIndex)) {
        nodePath = `public/assets/atlas/equipment/json/${versionFolder}/equipment-packs/${cleanIndex}/_container.json`;
      } else {
        const indexPath = path.resolve(process.cwd(), 'public/assets/atlas/equipment/index.json');
        if (fs.existsSync(indexPath)) {
          const indexData = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
          const cleanSearch = index.toLowerCase().replace(/_/g, ' ').replace(/-/g, ' ').trim();
          const hyphenSearch = index.toLowerCase().replace(/_/g, '-');
          const matching = indexData.filter((e: any) =>
            e.index.toLowerCase() === index.toLowerCase() ||
            e.index.toLowerCase() === cleanIndex ||
            e.index.toLowerCase() === hyphenSearch ||
            (e.name && e.name.toLowerCase().replace(/_/g, ' ').replace(/-/g, ' ').trim() === cleanSearch)
          );
          const versioned = matching.find((e: any) => e.json_path && e.json_path.includes(`/${versionFolder}/`));
          const entry = versioned || (activeRuleset === '2014' ? matching.find((e: any) => e.json_path && e.json_path.includes('/14/')) || matching[0] : undefined);
          if (entry && entry.json_path) {
            nodePath = entry.json_path.replace(/^\/?assets\/atlas\//, 'public/assets/atlas/').replace(/^\/?public\/assets\/atlas\//, 'public/assets/atlas/');
          }
        }
      }

      if (nodePath) {
        const fullPath = path.resolve(process.cwd(), nodePath);
        if (fs.existsSync(fullPath)) {
          const fileContent = fs.readFileSync(fullPath, 'utf8');
          const data = JSON.parse(fileContent);
          if (packNames.includes(cleanIndex)) {
            data.index = index;
            const underscoreName = cleanIndex.replace(/-/g, '_');
            data.imageUrl = `/assets/atlas/equipment/images/${underscoreName}.webp`;
            data.image = `/assets/atlas/equipment/images/${underscoreName}.webp`;
          }
          const actualPath = nodePath || data.url || '';
          const actualRuleset: '2014' | '2024' = (actualPath.includes('/24/') || actualPath.includes('/2024/')) ? '2024' : '2014';
          if (activeRuleset === '2024' && actualRuleset !== '2024') return null;
          if (activeRuleset === '2014' && actualRuleset !== '2014') return null;

          const finalResult = { ...data, rulesetContext: actualRuleset, imageUrl: normalizeImageUrl(data.imageUrl || data.image, 'equipment', index, data.name) };
          equipmentCache[cacheKey] = finalResult;
          return finalResult;
        }
      }
    } catch (e) {}
    return null;
  }

  let resolvedPath: string | null = null;
  if (packNames.includes(cleanIndex)) {
    resolvedPath = `/assets/atlas/equipment/json/${versionFolder}/equipment-packs/${cleanIndex}/_container.json`;
  }

  try {
    if (!resolvedPath) {
      const indexRes = await fetch('/assets/atlas/equipment/index.json');
      if (indexRes.ok) {
        const equipmentIndex = await indexRes.json();
        const cleanSearch = index.toLowerCase().replace(/_/g, ' ').replace(/-/g, ' ').trim();
        const matchingEntries = equipmentIndex.filter((e: any) =>
          e.index.toLowerCase() === index.toLowerCase() ||
          (e.name && e.name.toLowerCase().replace(/_/g, ' ').replace(/-/g, ' ').trim() === cleanSearch)
        );
        const versionedEntry = matchingEntries.find((e: any) => e.json_path && e.json_path.includes(`/${versionFolder}/`));
        const entry = versionedEntry || (activeRuleset === '2014' ? matchingEntries.find((e: any) => e.json_path && e.json_path.includes('/14/')) || matchingEntries[0] : undefined);
        if (entry && entry.json_path) {
          resolvedPath = entry.json_path;
        }
      }
    }
  } catch (e) {
    console.warn("Error loading equipment index:", e);
  }

  if (!resolvedPath) {
    resolvedPath = `/assets/atlas/equipment/json/${versionFolder}/${index}.json`;
  }

  // Node CLI local filesystem fallback for resolvedPath in test environments
  if (typeof window === 'undefined' && resolvedPath) {
    try {
      const fs = require('fs');
      const path = require('path');
      const cleanSubpath = resolvedPath.replace(/^\/?assets\/atlas\//, 'public/assets/atlas/').replace(/^\/?public\/assets\/atlas\//, 'public/assets/atlas/');
      const fullFsPath = path.resolve(process.cwd(), cleanSubpath);
      if (fs.existsSync(fullFsPath)) {
        const fileContent = fs.readFileSync(fullFsPath, 'utf8');
        const data = JSON.parse(fileContent);
        if (packNames.includes(cleanIndex)) {
          data.index = index;
          const underscoreName = cleanIndex.replace(/-/g, '_');
          data.imageUrl = `/assets/atlas/equipment/images/${underscoreName}.webp`;
          data.image = `/assets/atlas/equipment/images/${underscoreName}.webp`;
        }
        const actualPath = resolvedPath || data.url || '';
        const actualRuleset: '2014' | '2024' = (actualPath.includes('/24/') || actualPath.includes('/2024/')) ? '2024' : '2014';
        if (activeRuleset === '2024' && actualRuleset !== '2024') return null;
        if (activeRuleset === '2014' && actualRuleset !== '2014') return null;

        const finalResult = { ...data, rulesetContext: actualRuleset, imageUrl: normalizeImageUrl(data.imageUrl || data.image, 'equipment', index, data.name) };
        equipmentCache[cacheKey] = finalResult;
        return finalResult;
      }
    } catch (e) {}
  }

  // Local first
  try {
    const res = await fetch(resolvedPath);
    if (res.ok) {
      const data = await res.json();
      // If it's an intercepted pack container, override index and imageUrl to match the pack
      if (packNames.includes(cleanIndex)) {
        data.index = index; // Keep original index format (e.g. burglars_pack)
        const underscoreName = cleanIndex.replace(/-/g, '_');
        data.imageUrl = `/assets/atlas/equipment/images/${underscoreName}.webp`;
        data.image = `/assets/atlas/equipment/images/${underscoreName}.webp`;
      }
      const actualPath = resolvedPath || data.url || '';
      const actualRuleset: '2014' | '2024' = (actualPath.includes('/24/') || actualPath.includes('/2024/')) ? '2024' : '2014';
      if (activeRuleset === '2024' && actualRuleset !== '2024') return null;
      if (activeRuleset === '2014' && actualRuleset !== '2014') return null;

      const finalResult = { ...data, rulesetContext: actualRuleset, imageUrl: normalizeImageUrl(data.imageUrl || data.image, 'equipment', index, data.name) };
      equipmentCache[cacheKey] = finalResult;
      return finalResult;
    }
  } catch (e) {}

  // Fallback to GitHub raw
  const cleanSubpath = resolvedPath.replace(/^\/?assets\/atlas\/equipment\/json\//, '').replace(/^\/?public\/assets\/atlas\/equipment\/json\//, '');
  const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/equipment/json/${cleanSubpath}?t=${Date.now()}`;
  const url = `/api/raw?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    const data = await safeJson(res);
    if (!data) return null;
    if (packNames.includes(cleanIndex)) {
      data.index = index;
      const underscoreName = cleanIndex.replace(/-/g, '_');
      data.imageUrl = `/assets/atlas/equipment/images/${underscoreName}.webp`;
      data.image = `/assets/atlas/equipment/images/${underscoreName}.webp`;
    }
    const actualPath = resolvedPath || data.url || '';
    const actualRuleset: '2014' | '2024' = (actualPath.includes('/24/') || actualPath.includes('/2024/')) ? '2024' : '2014';
    if (activeRuleset === '2024' && actualRuleset !== '2024') return null;
    if (activeRuleset === '2014' && actualRuleset !== '2014') return null;

    return {
      ...data,
      rulesetContext: actualRuleset,
      imageUrl: normalizeImageUrl(data.imageUrl || data.image, 'equipment', index, data.name)
    };
  } catch (e) {
    console.error("Error fetching equipment data from GitHub:", e);
    return null;
  }
}


export async function fetchMagicItemData(index: string): Promise<any> {
  if (magicItemCache[index]) return magicItemCache[index];
  // Local first
  try {
    const res = await fetch(`/assets/atlas/magic_items/json/${index}.json`);
    if (res.ok) {
      const data = await res.json();
      const finalResult = { ...data, imageUrl: normalizeImageUrl(data.imageUrl || data.image, 'magic_items', index, data.name) };
      magicItemCache[index] = finalResult;
      return finalResult;
    }
  } catch (e) {}

  const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/magic_items/json/${index}.json?t=${Date.now()}`;
  const url = `/api/raw?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    const data = await safeJson(res);
    if (!data) return null;
    return {
      ...data,
      imageUrl: normalizeImageUrl(data.imageUrl || data.image, 'magic_items', index, data.name)
    };
  } catch (e) {
    console.error("Error fetching magic item data:", e);
    return null;
  }
}

export function normalizeImageUrl(url: string | undefined, category: string, index: string, name?: string): string {
  const timestamp = Date.now();
  let finalUrl = "";

  const isLocalhost = typeof window === 'undefined' || (
    window.location.hostname === 'localhost' || 
    window.location.hostname === '127.0.0.1' || 
    window.location.hostname.startsWith('192.168.') ||
    window.location.hostname.startsWith('10.') ||
    window.location.hostname.endsWith('.gitpod.io')
  );

  // Support 2024 class assets and official illustrations by mapping from /assets/atlas/ui/official/classes/ to /assets/ui/official/classes/
  if (url && typeof url === 'string') {
    url = url.replace(/\/assets\/atlas\/ui\/official\/classes\//gi, '/assets/ui/official/classes/');
    url = url.replace(/assets\/atlas\/ui\/official\/classes\//gi, 'assets/ui/official/classes/');
    // Replace dragons with dragon for token paths (case-insensitive and robustly)
    url = url.replace(/tokens\/dragons\//gi, 'tokens/dragon/');
  }

  // Normalize category names to folder names
  const categoryToFolder: Record<string, string> = {
    'enemy': 'enemies',
    'enemies': 'enemies',
    'monster': 'enemies',
    'monsters': 'enemies',
    'material': 'materials',
    'materials': 'materials',
    'magic_item': 'magic_items',
    'magic_items': 'magic_items',
    'equipment': 'equipment',
    'spell': 'spell',
    'spells': 'spell',
    'npc_profile': 'npc_profiles',
    'npc_profiles': 'npc_profiles',
    'npc_character_profile': 'npc_character_profiles',
    'npc_character_profiles': 'npc_character_profiles',
    'crafting': 'materials',
    'class': 'class',
    'species': 'species',
    'subrace': 'subraces',
    'subraces': 'subraces',
    'background': 'backgrounds',
    'backgrounds': 'backgrounds',
    'transport': 'transport'
  };

  const folder = categoryToFolder[category.toLowerCase()] || category.toLowerCase();
  
  // Use name instead of index if index is a 16-character alphanumeric Foundry ID
  const isFoundryId = /^[a-z0-9]{16}$/i.test(index);
  const baseIdentifier = (isFoundryId && name) ? name : (index || "");
  const cleanIndex = baseIdentifier.toLowerCase();
  
  const underscoreIndex = cleanIndex.replace(/\s+/g, '_');
  const ddbIndex = cleanIndex.replace(/_/g, '-').replace(/\s+/g, '-');

  // Handle and replace generic underscore prefixes with the actual item names dynamically (Option B / Task Board optimization)
  if (url && typeof url === 'string') {
    const genericPlaceholders = ['_container.webp', '_weapon.webp', '_armor.webp', '_shield.webp', '_potion.webp', '_ring.webp', '_scroll.webp', '_tool.webp', '_loot.webp', '_food.webp', '_ammunition.webp'];
    if (genericPlaceholders.some(p => url!.endsWith(p))) {
      const dirPath = url!.substring(0, url!.lastIndexOf('/'));
      url = `${dirPath}/${underscoreIndex}.webp`;
    }
  }

  if (url && (url.startsWith('/api/raw') || url.startsWith('/api/fetch'))) {
    return url;
  }

  if (url && url.startsWith('data:image/')) {
    return url;
  }
  
  // Support local character saves
  let isSavePath = false;
  let savePathRelative = "";
  if (url && typeof url === 'string') {
    const cleanUrlForSave = url.startsWith('/') ? url.substring(1) : url;
    if (cleanUrlForSave.startsWith('data/character_save/')) {
      isSavePath = true;
      savePathRelative = cleanUrlForSave;
    } else if (cleanUrlForSave.startsWith('public/data/character_save/')) {
      isSavePath = true;
      savePathRelative = cleanUrlForSave.substring(7); // strip public/
    }
  }

  if (isSavePath) {
    const localUrl = `/${savePathRelative}`;
    if (isLocalhost) {
      return localUrl;
    }
    return `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/${savePathRelative}?t=${timestamp}`;
  }

  if (!url) {
    // Standard directory structure for atlas assets
    const categoriesWithImagesFolder = ['magic_items', 'equipment', 'enemies', 'materials', 'npc_character_profiles', 'npc_profiles', 'spell', 'transport'];
    const wikiImageCategories = ['class', 'species', 'subraces', 'backgrounds'];
    
    // We try both underscore and hyphen versions if guessing
    if (folder === 'npc_character_profiles' || folder === 'npc_profiles') {
      const actualCategory = 'character/npc_character_profiles';
      if (isLocalhost) {
        finalUrl = `/assets/atlas/${actualCategory}/images/${underscoreIndex}/${underscoreIndex}_portrait.webp`;
      } else {
        finalUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/${actualCategory}/images/${underscoreIndex}/${underscoreIndex}_portrait.webp`;
      }
    } else if (wikiImageCategories.includes(folder)) {
      if (isLocalhost) {
        finalUrl = `/assets/atlas/${folder}/wiki_image/${ddbIndex}.webp`;
      } else {
        finalUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/${folder}/wiki_image/${ddbIndex}.webp`;
      }
    } else if (categoriesWithImagesFolder.includes(folder)) {
      // Prefer underscore for equipment/materials as they often match filenames
      const filename = (folder === 'equipment' || folder === 'materials' || folder === 'transport') ? underscoreIndex : ddbIndex;
      if (isLocalhost) {
        finalUrl = `/assets/atlas/${folder}/images/${filename}.webp`;
      } else {
        finalUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/${folder}/images/${filename}.webp`;
      }
    } else {
      if (isLocalhost) {
        finalUrl = `/assets/atlas/${folder}/${ddbIndex}.webp`;
      } else {
        finalUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/${folder}/${ddbIndex}.webp`;
      }
    }
  } else if (url && url.startsWith('data:image/')) {
    return url;
  } else if (url && (url.startsWith('assets/') || url.startsWith('/assets/') || url.startsWith('public/assets/'))) {
    // If it's a local-looking path, resolve it to GitHub to ensure it's found
    let cleanUrl = url.startsWith('public/') ? url.substring(6) : url;
    if (!cleanUrl.startsWith('/')) cleanUrl = '/' + cleanUrl;
    
    // Inject images/ or wiki_image/ if missing in the path
    const categoriesWithImages = ['equipment', 'enemies', 'magic_items', 'spell', 'npc_character_profiles', 'npc_profiles', 'materials', 'transport'];
    const wikiImageCategories = ['class', 'species', 'subraces', 'backgrounds'];
    
    // Determine path category from URL
    const pathParts = cleanUrl.split('/');
    const atlasIndex = pathParts.indexOf('atlas');
    const pathCategory = atlasIndex !== -1 ? pathParts[atlasIndex + 1] : folder;
    
    if (categoriesWithImages.includes(pathCategory) && cleanUrl.includes(`/atlas/${pathCategory}/`) && !cleanUrl.includes(`/atlas/${pathCategory}/images/`) && !cleanUrl.includes(`/atlas/${pathCategory}/tokens/`)) {
      cleanUrl = cleanUrl.replace(`/atlas/${pathCategory}/`, `/atlas/${pathCategory}/images/`);
    } else if (wikiImageCategories.includes(pathCategory) && cleanUrl.includes(`/atlas/${pathCategory}/`) && !cleanUrl.includes(`/atlas/${pathCategory}/wiki_image/`)) {
      cleanUrl = cleanUrl.replace(`/atlas/${pathCategory}/`, `/atlas/${pathCategory}/wiki_image/`);
    }
    
    if (isLocalhost) {
      finalUrl = cleanUrl;
    } else {
      finalUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public${cleanUrl}`;
    }
  } else if (url && url.includes('github.com') && (url.includes('/blob/') || url.includes('/tree/'))) {
    finalUrl = url.replace('github.com', 'raw.githubusercontent.com')
                  .replace('/blob/', '/')
                  .replace('/tree/', '/')
                  .split('?')[0];
  } else if (url && !url.startsWith('http')) {
    // Simple filename or relative path from JSON
    const cleanPath = url.startsWith('/') ? url : '/' + url;
    if (cleanPath.includes('/atlas/')) {
      if (isLocalhost) {
        finalUrl = `/assets${cleanPath.substring(cleanPath.indexOf('/atlas/'))}`;
      } else {
        finalUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets${cleanPath.substring(cleanPath.indexOf('/atlas/'))}`;
      }
    } else {
      const wikiImageCategories = ['class', 'species', 'subraces', 'backgrounds'];
      const isWiki = wikiImageCategories.includes(folder);
      const subfolder = isWiki ? 'wiki_image' : 'images';
      
      const filename = url.includes('.') ? url : url + '.webp';
      if (isLocalhost) {
        finalUrl = `/assets/atlas/${folder}/${subfolder}/${filename}`;
      } else {
        finalUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/${folder}/${subfolder}/${filename}`;
      }
    }
  } else {
    finalUrl = url || "";
  }

  // FORCE ENEMIES image resolution logic to separate portraits (images/) from grid tokens (tokens/)
  if (folder === 'enemies') {
    const resolvedEnemyArtwork = resolveEnemyArtworkUrl(url, index, name, isLocalhost, REPO, BRANCH);
    // Explicitly set finalUrl to resolvedEnemyArtwork (which is empty string for token-only/unmapped inputs)
    finalUrl = resolvedEnemyArtwork;
  }

  // Ensure equipment, materials, and transport image filenames use underscores instead of hyphens
  if (finalUrl.includes('/assets/atlas/equipment/images/') || finalUrl.includes('/assets/atlas/materials/images/') || finalUrl.includes('/assets/atlas/transport/images/')) {
    const parts = finalUrl.split('/');
    const filename = parts[parts.length - 1];
    if (filename.includes('-')) {
      parts[parts.length - 1] = filename.replace(/-/g, '_');
      finalUrl = parts.join('/');
    }
  }

  // Use the proxy for all external atlas images to handle CORS and auth
  if (finalUrl.startsWith('http')) {
    // Add timestamp for cache busting inside the encoded URL
    const sep = finalUrl.includes('?') ? '&' : '?';
    const urlWithTimestamp = `${finalUrl}${sep}t=${timestamp}`;
    return `/api/raw?url=${encodeURIComponent(urlWithTimestamp)}`;
  }
  
  return finalUrl;
}

export function getEnemyArtworkUrl(enemy: any): string {
  if (!enemy) return "";
  const index = enemy.index || enemy.id || enemy.name || "";
  const imageUrl = enemy.imageUrl || enemy.image || enemy.avatarUrl || "";
  return normalizeImageUrl(imageUrl, 'enemies', index, enemy.name);
}

export async function deleteFile(path: string, message?: string): Promise<boolean> {
  try {
    const res = await fetch('/api/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, message }) })

    if (!res.ok) {
      const error = await res.json();
      console.error("Delete failed via server proxy:", error);
      return false;
    }

    return true;
  } catch (error) {
    console.error("Error calling server proxy delete:", error);
    return false;
  }
}

export async function commitFile(path: string, content: string, isBase64: boolean = false): Promise<boolean> {
  try {
    const res = await fetch('/api/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, content, isBase64 })
    });

    if (!res.ok) {
      const error = await res.json();
      console.error("Bake failed via server proxy:", error);
      return false;
    }

    return true;
  } catch (error) {
    console.error("Error calling server proxy:", error);
    return false;
  }
}

export async function bakeWikiEntry(category: string, index: string, name: string, data: any): Promise<boolean> {
  const jsonPath = `public/assets/atlas/${category}/json/${index}.json`;
  return await commitFile(jsonPath, JSON.stringify(data, null, 2));
}

export async function updateMonsterCategory(categoryIndex: string, monsterIndex: string, monsterName: string): Promise<boolean> {
  const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/enemies_categories/json/${categoryIndex}.json?t=${Date.now()}`;
  const url = `/api/raw?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    let data: any;
    if (res.ok) {
      data = await res.json();
    } else {
      // Create new category if it doesn't exist
      data = {
        name: categoryIndex.charAt(0).toUpperCase() + categoryIndex.slice(1),
        index: categoryIndex,
        monsters: []
      };
    }

    if (!data.monsters) data.monsters = [];
    
    // Check if already exists
    const exists = data.monsters.some((m: any) => m.index === monsterIndex);
    if (!exists) {
      data.monsters.push({
        name: monsterName,
        index: monsterIndex
      });
      
      const jsonPath = `public/assets/atlas/enemies_categories/json/${categoryIndex}.json`;
      return await commitFile(jsonPath, JSON.stringify(data, null, 2));
    }
    
    return true;
  } catch (e) {
    console.error("Error updating monster category:", e);
    return false;
  }
}

export function playClickSound() {
  soundService.playEffect('UI_CLICK_LIGHT');
}

export function playSuccessSound() {
  soundService.playEffect('TRANSACTION_SUCCESS');
}

export function playFailSound() {
  soundService.playEffect('UI_ERROR');
}

export function playSlotSound() {
  soundService.playEffect('ITEM_SLOT');
}

export function playGrabSound() {
  soundService.playEffect('ITEM_GRAB');
}

export function playEquipSound() {
  soundService.playEffect('ITEM_EQUIP');
}

export function playPlaceSound() {
  soundService.playEffect('ITEM_SLOT');
}

export function playModalOpenSound() {
  soundService.playEffect('UI_MODAL_OPEN');
}

export function playModalCloseSound() {
  soundService.playEffect('UI_BACK_EXIT');
}

export async function fetchNPCList(): Promise<{ name: string; path: string; index: string }[]> {
  try {
    const localRes = await fetch('/assets/atlas/characters/npc/index.json');
    if (localRes.ok) {
      const data = await localRes.json();
      if (Array.isArray(data)) {
        return data.map((f: any) => ({
          name: f.name || f.index.replace(/_/g, ' '),
          path: f.path || `/assets/atlas/characters/npc/${f.index}.json`,
          index: f.index
        }));
      }
    }
  } catch (e) {}

  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/characters/npc?ref=${BRANCH}&t=${Date.now()}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    return files
      .filter((f: any) => f.name.endsWith('.json'))
      .map((f: any) => ({
        name: f.name.replace('.json', '').replace(/_/g, ' '),
        path: f.path,
        index: f.name.replace('.json', '')
      }));
  } catch (e) {
    console.error("Error fetching NPC list:", e);
    return [];
  }
}

export async function fetchNPCData(index: string): Promise<any> {
  // Try local first
  try {
    const res = await fetch(`/assets/atlas/characters/npc/${index}.json`);
    if (res.ok) {
      return await res.json();
    }
  } catch (e) {}

  const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/characters/npc/${index}.json?t=${Date.now()}`;
  const url = `/api/raw?url=${encodeURIComponent(githubUrl)}`;
  try {
    const res = await fetch(url);
    return await safeJson(res);
  } catch (e) {
    return null;
  }
}

export async function fetchMaterialsList(): Promise<{ name: string; index: string }[]> {
  if (materialsListCache) return materialsListCache;
  try {
    // Try local index first (if it exists, though materials index might be different)
    const localRes = await fetch('/assets/atlas/materials/index.json');
    if (localRes.ok) {
       const data = await localRes.json();
       if (Array.isArray(data)) {
         const list = data.map((item: any) => ({
           name: item.name || item.index.replace(/_/g, ' '),
           index: item.index
         }));
         materialsListCache = list;
         return list;
       }
    }
  } catch(e) {}

  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/materials/json?ref=${BRANCH}&t=${Date.now()}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    return files
      .filter((f: any) => f.name.endsWith('.json'))
      .map((f: any) => ({
        name: f.name.replace('.json', '').replace(/_/g, ' '),
        index: f.name.replace('.json', '')
      }));
  } catch (e) {
    console.error("Error fetching materials list:", e);
    return [];
  }
}

export async function fetchEquipmentList(ruleset?: '2014' | '2024'): Promise<{ name: string; index: string }[]> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  const versionFolder = getRulesetVersionFolder(ruleset);

  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      const indexPath = pathModule.resolve(process.cwd(), 'public/assets/atlas/equipment/index.json');
      if (fs.existsSync(indexPath)) {
        const data = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
        if (Array.isArray(data)) {
          return data
            .filter((item: any) => !item.json_path || item.json_path.includes(`/${versionFolder}/`))
            .map((item: any) => ({
              name: item.name || item.index.replace(/_/g, ' '),
              index: item.index
            }));
        }
      }
    } catch (e) {}
  }

  try {
    const localRes = await fetch('/assets/atlas/equipment/index.json');
    if (localRes.ok) {
      const data = await localRes.json();
      if (Array.isArray(data)) {
        const list = data
          .filter((item: any) => !item.json_path || item.json_path.includes(`/${versionFolder}/`))
          .map((item: any) => ({
            name: item.name || item.index.replace(/_/g, ' '),
            index: item.index
          }));
        return list;
      }
    }
  } catch (e) {}

  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/equipment/json/${versionFolder}?ref=${BRANCH}&t=${Date.now()}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    return files
      .filter((f: any) => f.name.endsWith('.json'))
      .map((f: any) => ({
        name: f.name.replace('.json', '').replace(/_/g, ' '),
        index: f.name.replace('.json', '')
      }));
  } catch (e) {
    console.error("Error fetching equipment list:", e);
    return [];
  }
}

export async function fetchRuleData(index: string, ruleset?: '2014' | '2024'): Promise<any> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  const versionFolder = activeRuleset === '2024' ? '24' : '14';
  const cleanIndex = index.toLowerCase().trim().replace(/^\//, '');

  const candidates = [
    `/assets/atlas/rules/${versionFolder}/json/${cleanIndex}.json`,
    `/assets/atlas/rules/${versionFolder}/json/${cleanIndex}`
  ];

  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      for (const cand of candidates) {
        const fullPath = pathModule.resolve(process.cwd(), `public${cand.endsWith('.json') ? cand : cand + '.json'}`);
        if (fs.existsSync(fullPath)) {
          const content = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
          return { ...content, rulesetContext: activeRuleset };
        }
      }
    } catch (e) {}
  }

  for (const cand of candidates) {
    try {
      const fullUrl = cand.endsWith('.json') ? cand : cand + '.json';
      const res = await fetch(fullUrl);
      if (res.ok) {
        const parsed = await safeJson(res);
        if (parsed) return { ...parsed, rulesetContext: activeRuleset };
      }
    } catch (e) {}
  }

  return null;
}

export async function fetchTableData(index: string, ruleset?: '2014' | '2024'): Promise<any> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  const versionFolder = activeRuleset === '2024' ? '24' : '14';
  const cleanIndex = index.toLowerCase().trim().replace(/^\//, '');

  const candidates = [
    `/assets/atlas/tables/json/${versionFolder}/${cleanIndex}.json`,
    `/assets/atlas/tables/json/${versionFolder}/${cleanIndex}`
  ];

  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      for (const cand of candidates) {
        const fullPath = pathModule.resolve(process.cwd(), `public${cand.endsWith('.json') ? cand : cand + '.json'}`);
        if (fs.existsSync(fullPath)) {
          const content = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
          return { ...content, rulesetContext: activeRuleset };
        }
      }
    } catch (e) {}
  }

  for (const cand of candidates) {
    try {
      const fullUrl = cand.endsWith('.json') ? cand : cand + '.json';
      const res = await fetch(fullUrl);
      if (res.ok) {
        const parsed = await safeJson(res);
        if (parsed) return { ...parsed, rulesetContext: activeRuleset };
      }
    } catch (e) {}
  }

  return null;
}

export async function fetchMagicItemList(): Promise<{ name: string; index: string }[]> {
  if (magicItemListCache) return magicItemListCache;
  try {
    const localRes = await fetch('/assets/atlas/magic_items/index.json');
    if (localRes.ok) {
      const data = await localRes.json();
      if (Array.isArray(data)) {
        const list = data.map((item: any) => ({
          name: item.name || item.index.replace(/_/g, ' '),
          index: item.index
        }));
        magicItemListCache = list;
        return list;
      }
    }
  } catch (e) {}

  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/magic_items/json?ref=${BRANCH}&t=${Date.now()}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    return files
      .filter((f: any) => f.name.endsWith('.json'))
      .map((f: any) => ({
        name: f.name.replace('.json', '').replace(/_/g, ' '),
        index: f.name.replace('.json', '')
      }));
  } catch (e) {
    console.error("Error fetching magic item list:", e);
    return [];
  }
}

export async function fetchEquipmentCategories(): Promise<{ name: string; index: string; equipment: any[] }[]> {
  if (equipmentCategoriesCache) return equipmentCategoriesCache;
  try {
    const localRes = await fetch('/assets/atlas/equipment_categories/index.json');
    if (localRes.ok) {
      const fileList = await localRes.json();
      if (Array.isArray(fileList)) {
        const categories = await Promise.all(
          fileList.map(async (f: any) => {
            const res = await fetch(`/assets/atlas/equipment_categories/json/${f.index}.json`);
            return res.ok ? await res.json() : null;
          })
        );
        const filtered = categories.filter(c => c !== null);
        equipmentCategoriesCache = filtered;
        return filtered;
      }
    }
  } catch (e) {
    console.warn("Failed to load local equipment categories, trying fallback:", e);
  }

  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/equipment_categories/json?ref=${BRANCH}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    
    const categories = await Promise.all(
      files
        .filter((f: any) => f.name.endsWith('.json'))
        .map(async (f: any) => {
          const rawUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${f.path}`;
          const rawRes = await fetch(`/api/raw?url=${encodeURIComponent(rawUrl)}`);
          return await safeJson(rawRes);
        })
    );
    
    const filtered = categories.filter(c => c !== null);
    equipmentCategoriesCache = filtered;
    return filtered;
  } catch (e) {
    console.error("Error fetching equipment categories from GitHub:", e);
    return [];
  }
}

export async function fetchEquipmentCategoryMapping(): Promise<Record<string, string>> {
  if (equipmentMappingCache) return equipmentMappingCache;
  try {
    const categories = await fetchEquipmentCategories();
    const mapping: Record<string, string> = {};
    categories.forEach(cat => {
      if (cat && cat.equipment && cat.name) {
        cat.equipment.forEach((item: any) => {
          const itemIndex = typeof item === 'object' ? (item.index || item.name) : item;
          if (itemIndex) {
            mapping[itemIndex] = cat.name;
          }
        });
      }
    });
    equipmentMappingCache = mapping;
    return mapping;
  } catch (e) {
    console.error("Error fetching equipment category mapping:", e);
    return {};
  }
}

export async function fetchMaterialCategories(): Promise<{ name: string; index: string; materials: any[] }[]> {
  if (materialCategoriesCache) return materialCategoriesCache;
  try {
    const localRes = await fetch('/assets/atlas/materials_categories/index.json');
    if (localRes.ok) {
      const fileList = await localRes.json();
      if (Array.isArray(fileList)) {
        const categories = await Promise.all(
          fileList.map(async (f: any) => {
            const res = await fetch(`/assets/atlas/materials_categories/json/${f.index}.json`);
            return res.ok ? await res.json() : null;
          })
        );
        const filtered = categories.filter(c => c !== null);
        materialCategoriesCache = filtered;
        return filtered;
      }
    }
  } catch (e) {}

  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/materials_categories/json?ref=${BRANCH}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    
    const categories = await Promise.all(
      files
        .filter((f: any) => f.name.endsWith('.json'))
        .map(async (f: any) => {
          const rawUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${f.path}`;
          const rawRes = await fetch(`/api/raw?url=${encodeURIComponent(rawUrl)}`);
          return await safeJson(rawRes);
        })
    );
    
    return categories.filter(c => c !== null);
  } catch (e) {
    console.error("Error fetching material categories:", e);
    return [];
  }
}

export async function fetchMaterialCategoryMapping(): Promise<Record<string, string>> {
  if (materialMappingCache) return materialMappingCache;
  const categories = await fetchMaterialCategories();
  const mapping: Record<string, string> = {};
  categories.forEach(cat => {
    if (cat.materials && cat.name) {
      cat.materials.forEach((item: any) => {
        mapping[item.index] = cat.name;
      });
    }
  });
  materialMappingCache = mapping;
  return mapping;
}

export async function fetchDamageTypeList(): Promise<{ name: string; index: string }[]> {
  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/damage_types/json?ref=${BRANCH}&t=${Date.now()}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    return files
      .filter((f: any) => f.name.endsWith('.json'))
      .map((f: any) => ({
        name: f.name.replace('.json', '').replace(/_/g, ' '),
        index: f.name.replace('.json', '')
      }));
  } catch (e) {
    console.error("Error fetching damage types list:", e);
    return [];
  }
}

export async function fetchDamageTypeData(index: string): Promise<any> {
  const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/damage_types/json/${index}.json?t=${Date.now()}`;
  const url = `/api/raw?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    return await safeJson(res);
  } catch (e) {
    console.error("Error fetching damage type data:", e);
    return null;
  }
}

export async function fetchSpellData(index: string, ruleset?: '2014' | '2024'): Promise<any> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  const cacheKey = `${activeRuleset}:${index}`;
  if (spellCache[cacheKey]) return spellCache[cacheKey];

  const versionFolder = activeRuleset === '2024' ? '24' : '14';
  const cleanIndex = index.toLowerCase().replace(/[\s-]/g, '_');

  let data: any = null;
  let resolvedPath: string | null = null;

  // Node CLI local filesystem fallback for test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      
      const primaryPath = pathModule.resolve(process.cwd(), `public/assets/atlas/spell/json/${versionFolder}/${cleanIndex}.json`);
      if (fs.existsSync(primaryPath)) {
        data = JSON.parse(fs.readFileSync(primaryPath, 'utf8'));
        resolvedPath = primaryPath;
      }
    } catch (e) {}
  }

  // Browser / Network resolution
  if (!data) {
    const primaryUrl = `/assets/atlas/spell/json/${versionFolder}/${cleanIndex}.json`;
    try {
      const res = await fetch(primaryUrl);
      if (res.ok) {
        data = await res.json();
        resolvedPath = primaryUrl;
      }
    } catch (e) {}
  }

  // Construct GitHub raw path fallback
  if (!data) {
    const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/spell/json/${versionFolder}/${cleanIndex}.json?t=${Date.now()}`;
    const rawApiUrl = `/api/raw?url=${encodeURIComponent(githubUrl)}`;

    try {
      const res = await fetch(rawApiUrl);
      data = await safeJson(res);
      if (data) resolvedPath = githubUrl;
    } catch (e) {
      console.error("Error fetching spell data:", e);
    }
  }

  if (!data) return null;

  const actualPath = resolvedPath || data.url || '';
  const actualRuleset: '2014' | '2024' = (actualPath.includes('/24/') || actualPath.includes('/2024/')) ? '2024' : '2014';

  if (activeRuleset === '2024' && actualRuleset !== '2024') {
    return null;
  }
  if (activeRuleset === '2014' && actualRuleset !== '2014') {
    return null;
  }

  const finalResult = {
    ...data,
    rulesetContext: actualRuleset,
    imageUrl: normalizeImageUrl(data.imageUrl || data.image, 'spell', index)
  };
  spellCache[cacheKey] = finalResult;
  return finalResult;
}

export async function fetchSpellList(ruleset?: '2014' | '2024'): Promise<any[]> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  const versionFolder = activeRuleset === '2024' ? '24' : '14';
  const indexFileName = activeRuleset === '2024' ? 'index_24.json' : 'index_14.json';

  // Node CLI local filesystem fallback for unit test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      const indexPath = pathModule.resolve(process.cwd(), `public/assets/atlas/spell/${indexFileName}`);
      if (fs.existsSync(indexPath)) {
        const data = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
        if (Array.isArray(data)) {
          return data.map((s: any) => ({
            ...s,
            rulesetContext: activeRuleset,
            imageUrl: normalizeImageUrl(s.image || s.imageUrl, 'spell', s.index)
          }));
        }
      }
    } catch (e) {}
  }

  try {
    // Try local index first
    const localRes = await fetch(`/assets/atlas/spell/${indexFileName}`);
    if (localRes.ok) {
      const data = await localRes.json();
      if (Array.isArray(data)) {
        return data.map((s: any) => ({
          ...s,
          rulesetContext: activeRuleset,
          imageUrl: normalizeImageUrl(s.image || s.imageUrl, 'spell', s.index)
        }));
      }
    }
  } catch (e) {}

  // Try loading index from GitHub raw
  const githubIndexUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/spell/${indexFileName}?t=${Date.now()}`;
  try {
    const res = await fetch(`/api/raw?url=${encodeURIComponent(githubIndexUrl)}`);
    const data = await safeJson(res);
    if (data && Array.isArray(data)) {
      return data.map((s: any) => ({
        ...s,
        rulesetContext: activeRuleset,
        imageUrl: normalizeImageUrl(s.image || s.imageUrl, 'spell', s.index)
      }));
    }
  } catch (e) {}

  return [];
}

export async function fetchCharacterList(): Promise<{ name: string; index: string }[]> {
  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/character/npc_character_profiles/json?ref=${BRANCH}&t=${Date.now()}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    
    return files
      .filter((f: any) => f.name.endsWith('.json'))
      .map((f: any) => ({
        name: f.name.replace('.json', '').replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()),
        index: f.name.replace('.json', '')
      }));
  } catch (e) {
    console.error("Error fetching character list:", e);
    return [];
  }
}

export async function fetchCharacterData(index: string): Promise<any> {
  const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/character/npc_character_profiles/json/${index}.json?t=${Date.now()}`;
  const url = `/api/raw?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    return await safeJson(res);
  } catch (e) {
    console.error("Error fetching character data:", e);
    return null;
  }
}

export async function saveCharacterData(index: string, data: any): Promise<boolean> {
  const path = `public/assets/atlas/character/npc_character_profiles/json/${index}.json`;
  const content = JSON.stringify(data, null, 2);
  return await commitFile(path, content);
}

export async function fetchMagicSchools(): Promise<{ name: string; index: string; spells?: string[] }[]> {
  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/magic_schools/json?ref=${BRANCH}&t=${Date.now()}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    
    const schools = await Promise.all(
      files
        .filter((f: any) => f.name.endsWith('.json'))
        .map(async (f: any) => {
          const rawUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${f.path}`;
          const rawRes = await fetch(`/api/raw?url=${encodeURIComponent(rawUrl)}`);
          return await safeJson(rawRes);
        })
    );
    
    return schools.filter(s => s !== null);
  } catch (e) {
    console.error("Error fetching magic schools:", e);
    return [];
  }
}

export async function fetchSpeciesList(ruleset?: '2014' | '2024'): Promise<{ name: string; index: string }[]> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  const versionFolder = activeRuleset === '2024' ? '24' : '14';

  const TOP_LEVEL_2024_SPECIES = ['dragonborn', 'dwarf', 'elf', 'gnome', 'goliath', 'halfling', 'human', 'orc', 'tiefling'];

  // Node CLI local filesystem fallback for unit test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      const dirPath = pathModule.resolve(process.cwd(), `public/assets/atlas/species/json/${versionFolder}`);
      let files: string[] = [];
      if (fs.existsSync(dirPath)) {
        files = fs.readdirSync(dirPath).filter((f: string) => f.endsWith('.json'));
      } else if (activeRuleset === '2014') {
        const rootDir = pathModule.resolve(process.cwd(), 'public/assets/atlas/species/json');
        if (fs.existsSync(rootDir)) {
          files = fs.readdirSync(rootDir).filter((f: string) => f.endsWith('.json') && f !== 'index.json');
        }
      }

      let list = files.map((f: string) => ({
        name: f.replace('.json', '').replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()),
        index: f.replace('.json', '')
      }));

      if (activeRuleset === '2024') {
        list = list.filter(item => TOP_LEVEL_2024_SPECIES.includes(item.index));
      }
      return list;
    } catch (e) {}
  }

  const candidateSpeciesList = activeRuleset === '2024'
    ? TOP_LEVEL_2024_SPECIES
    : ['dragonborn', 'dwarf', 'elf', 'gnome', 'half_elf', 'half_orc', 'halfling', 'human', 'tiefling'];

  try {
    const localMatches = await Promise.all(
      candidateSpeciesList.map(async (spIndex) => {
        try {
          const localRes = await fetch(`/assets/atlas/species/json/${versionFolder}/${spIndex}.json`);
          if (localRes.ok) {
            const data = await safeJson(localRes);
            if (data) {
              return {
                name: data.name ? (data.name.charAt(0).toUpperCase() + data.name.slice(1).replace(/_/g, ' ')) : spIndex.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
                index: spIndex
              };
            }
          }
        } catch (e) {}
        return null;
      })
    );

    const validLocalList = localMatches.filter((item): item is { name: string; index: string } => item !== null);
    if (validLocalList.length > 0) {
      return validLocalList;
    }
  } catch (e) {}

  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/species/json/${versionFolder}?ref=${BRANCH}&t=${Date.now()}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    let list = files
      .filter((f: any) => f.name.endsWith('.json'))
      .map((f: any) => ({
        name: f.name.replace('.json', '').replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()),
        index: f.name.replace('.json', '')
      }));
    if (activeRuleset === '2024') {
      list = list.filter(item => TOP_LEVEL_2024_SPECIES.includes(item.index));
    }
    return list;
  } catch (e) {
    return [];
  }
}

export async function fetchSpeciesWikiData(index: string, ruleset?: '2014' | '2024'): Promise<any> {
  return fetchSpeciesData(index, ruleset);
}

export async function fetchSpeciesData(index: string, ruleset?: '2014' | '2024'): Promise<any> {
    if (!index) return null;

    const activeRuleset = getActiveRulesetContext(ruleset);
    const versionFolder = activeRuleset === '2024' ? '24' : '14';

    const parts = index.split(':');
    const racePart = parts[0].toLowerCase().trim();
    const subracePart = parts.length > 1 ? parts[1].toLowerCase().trim() : '';

    const cleanIndex = index.toLowerCase().trim();
    const underscoreIndex = cleanIndex.replace(/[:-]/g, '_');
    const hyphenatedIndex = cleanIndex.replace(/[:_]/g, '-');

    const localCandidates: string[] = [];
    if (subracePart) {
      const subraceUnderscore = subracePart.replace(/-/g, '_');
      localCandidates.push(`/assets/atlas/subraces/json/${versionFolder}/${subraceUnderscore}.json`);
      if (versionFolder === '14') {
        localCandidates.push(`/assets/atlas/subraces/json/${subraceUnderscore}.json`);
        localCandidates.push(`/assets/atlas/subraces/json/${subracePart}.json`);
      }
    }
    // Versioned species subfolders
    localCandidates.push(`/assets/atlas/species/json/${versionFolder}/${underscoreIndex}.json`);
    localCandidates.push(`/assets/atlas/species/json/${versionFolder}/${hyphenatedIndex}.json`);
    if (racePart) {
      localCandidates.push(`/assets/atlas/species/json/${versionFolder}/${racePart}.json`);
    }

    // Only for 2014 ruleset: fallback to unversioned root species folder
    if (versionFolder === '14') {
      localCandidates.push(`/assets/atlas/species/json/${underscoreIndex}.json`);
      localCandidates.push(`/assets/atlas/species/json/${hyphenatedIndex}.json`);
      localCandidates.push(`/assets/atlas/subraces/json/${underscoreIndex}.json`);
      if (racePart) {
        localCandidates.push(`/assets/atlas/species/json/${racePart}.json`);
      }
    }

    let data: any = null;
    let resolvedPath: string | null = null;

    // Node CLI local filesystem fallback for unit test environments
    if (typeof window === 'undefined') {
      try {
        const fs = await import('fs');
        const pathModule = await import('path');
        for (const candidate of localCandidates) {
          const fullFsPath = pathModule.resolve(process.cwd(), `public${candidate}`);
          if (fs.existsSync(fullFsPath)) {
            const fileContent = fs.readFileSync(fullFsPath, 'utf8');
            data = JSON.parse(fileContent);
            resolvedPath = candidate;
            break;
          }
        }
      } catch (e) {}
    }

    // Try local static files first if not resolved via Node CLI
    if (!data) {
      for (const path of localCandidates) {
        try {
          const res = await fetch(path);
          if (res.ok) {
            const parsed = await safeJson(res);
            if (parsed) {
              data = parsed;
              resolvedPath = path;
              break;
            }
          }
        } catch (e) {
          // continue to next candidate
        }
      }
    }

    // Fallback to GitHub raw ONLY within the requested version folder
    if (!data) {
      const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/species/json/${versionFolder}/${underscoreIndex}.json?t=${Date.now()}`;
      const wikiUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/species/spicies_wiki/${underscoreIndex}.json?t=${Date.now()}`;

      try {
        const [res, wRes] = await Promise.all([
          fetch(`/api/raw?url=${encodeURIComponent(githubUrl)}`),
          fetch(`/api/raw?url=${encodeURIComponent(wikiUrl)}`)
        ]);

        const mainData = await safeJson(res);
        const wiki = await safeJson(wRes);

        if (mainData || wiki) {
          data = { ...(mainData || {}), ...wiki, wiki_source: !!wiki };
          resolvedPath = mainData ? githubUrl : wikiUrl;
        }
      } catch (e) {}
    }

    if (!data) return null;

    const actualPath = resolvedPath || data.url || '';
    const actualRuleset: '2014' | '2024' = (actualPath.includes('/24/') || actualPath.includes('/2024/')) ? '2024' : '2014';

    // Strict safety check: if ruleset requested was 2024 but loaded record is not 2024, reject!
    if (activeRuleset === '2024' && actualRuleset !== '2024') {
      return null;
    }

    return {
      ...data,
      index: index,
      rulesetContext: actualRuleset,
      imageUrl: normalizeImageUrl(data.image || data.imageUrl, 'species', index)
    };
}

const SUPPORTED_2024_CLASSES = ['barbarian', 'bard', 'cleric', 'druid', 'fighter', 'monk', 'paladin', 'ranger', 'rogue', 'sorcerer', 'warlock', 'wizard'];

export async function fetchClassesList(ruleset?: '2014' | '2024'): Promise<{ name: string; index: string }[]> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  const versionFolder = activeRuleset === '2024' ? '24' : '14';

  // Node CLI local filesystem fallback for unit test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      const dirPath = pathModule.resolve(process.cwd(), `public/assets/atlas/class/json/${versionFolder}`);
      if (fs.existsSync(dirPath)) {
        const files = fs.readdirSync(dirPath);
        const list = files
          .filter((f: string) => f.endsWith('.json'))
          .map((f: string) => ({
            name: f.replace('.json', '').replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()),
            index: f.replace('.json', '')
          }));
        if (activeRuleset === '2024') {
          return list.filter(c => SUPPORTED_2024_CLASSES.includes(c.index));
        }
        return list;
      }
    } catch (e) {}
  }

  // Try local index first if available
  try {
    const indexRes = await fetch(`/assets/atlas/class/index.json`);
    if (indexRes.ok) {
      const indexData = await indexRes.json();
      if (Array.isArray(indexData)) {
        return indexData.map((c: any) => ({
          name: c.name || c.index.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()),
          index: c.index
        }));
      }
    }
  } catch (e) {}

  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/class/json/${versionFolder}?ref=${BRANCH}&t=${Date.now()}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    const list = files
      .filter((f: any) => f.name.endsWith('.json'))
      .map((f: any) => ({
        name: f.name.replace('.json', '').replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()),
        index: f.name.replace('.json', '')
      }));
    if (activeRuleset === '2024') {
      return list.filter(c => SUPPORTED_2024_CLASSES.includes(c.index));
    }
    return list;
  } catch (e) {
    return [];
  }
}

export async function fetchClassWikiData(index: string, ruleset?: '2014' | '2024'): Promise<any> {
  return fetchClassData(index, ruleset);
}

export async function fetchClassData(index: string, ruleset?: '2014' | '2024'): Promise<any> {
  if (!index) return null;

  const activeRuleset = getActiveRulesetContext(ruleset);
  const versionFolder = activeRuleset === '2024' ? '24' : '14';
  const cleanIndex = index.toLowerCase().trim();

  if (activeRuleset === '2024' && !SUPPORTED_2024_CLASSES.includes(cleanIndex)) {
    return null;
  }
  const underscoreIndex = cleanIndex.replace(/[:-]/g, '_');
  const hyphenatedIndex = cleanIndex.replace(/[:_]/g, '-');

  const localCandidates: string[] = [
    `/assets/atlas/class/json/${versionFolder}/${underscoreIndex}.json`,
    `/assets/atlas/class/json/${versionFolder}/${hyphenatedIndex}.json`,
  ];

  if (versionFolder === '14') {
    localCandidates.push(`/assets/atlas/class/json/${underscoreIndex}.json`);
    localCandidates.push(`/assets/atlas/class/json/${hyphenatedIndex}.json`);
  }

  let data: any = null;
  let resolvedPath: string | null = null;

  // Node CLI local filesystem fallback for unit test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      for (const candidate of localCandidates) {
        const fullFsPath = pathModule.resolve(process.cwd(), `public${candidate}`);
        if (fs.existsSync(fullFsPath)) {
          const fileContent = fs.readFileSync(fullFsPath, 'utf8');
          data = JSON.parse(fileContent);
          resolvedPath = candidate;
          break;
        }
      }
    } catch (e) {}
  }

  // Try local static files first if not resolved via Node CLI
  if (!data) {
    for (const path of localCandidates) {
      try {
        const res = await fetch(path);
        if (res.ok) {
          const parsed = await safeJson(res);
          if (parsed) {
            data = parsed;
            resolvedPath = path;
            break;
          }
        }
      } catch (e) {}
    }
  }

  // Fallback to GitHub raw ONLY within requested version folder
  if (!data) {
    const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/class/json/${versionFolder}/${underscoreIndex}.json?t=${Date.now()}`;
    try {
      const res = await fetch(`/api/raw?url=${encodeURIComponent(githubUrl)}`);
      data = await safeJson(res);
      if (data) resolvedPath = githubUrl;
    } catch (e) {
      data = null;
    }
  }

  if (!data) return null;

  const actualPath = resolvedPath || data.url || '';
  const actualRuleset: '2014' | '2024' = (actualPath.includes('/24/') || actualPath.includes('/2024/')) ? '2024' : '2014';

  // Strict safety check: if ruleset requested was 2024 but loaded record is not 2024, reject!
  if (activeRuleset === '2024' && actualRuleset !== '2024') {
    return null;
  }

  // Try fetching official markdown lore guide (e.g., /assets/ui/official/classes/rogue.md)
  let markdownGuide = '';
  try {
    const mdRes = await fetch(`/assets/ui/official/classes/${cleanIndex}.md`);
    if (mdRes.ok) {
      markdownGuide = await mdRes.text();
    }
  } catch (e) {}

  return {
    ...data,
    rulesetContext: actualRuleset,
    markdownGuide,
    imageUrl: normalizeImageUrl(data.image || data.imageUrl, 'class', cleanIndex)
  };
}

export async function fetchBackgroundsList(ruleset?: '2014' | '2024'): Promise<{ name: string; index: string }[]> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  const versionFolder = activeRuleset === '2024' ? '24' : '14';

  // Node CLI local filesystem fallback for unit test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      const dirPath = pathModule.resolve(process.cwd(), `public/assets/atlas/backgrounds/json/${versionFolder}`);
      let files: string[] = [];
      if (fs.existsSync(dirPath)) {
        files = fs.readdirSync(dirPath).filter((f: string) => f.endsWith('.json'));
      } else if (activeRuleset === '2014') {
        const rootDir = pathModule.resolve(process.cwd(), 'public/assets/atlas/backgrounds/json');
        if (fs.existsSync(rootDir)) {
          files = fs.readdirSync(rootDir).filter((f: string) => f.endsWith('.json') && f !== 'index.json');
        }
      }

      return files.map((f: string) => {
        const filePath = activeRuleset === '2024'
          ? pathModule.resolve(process.cwd(), `public/assets/atlas/backgrounds/json/${versionFolder}/${f}`)
          : pathModule.resolve(process.cwd(), `public/assets/atlas/backgrounds/json/${f}`);
        let name: string = f.replace('.json', '').replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase());
        try {
          if (fs.existsSync(filePath)) {
            const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            if (content.name) name = content.name;
          }
        } catch (e) {}
        return { name, index: f.replace('.json', '') };
      });
    } catch (e) {}
  }

  try {
    const localRes = await fetch(`/assets/atlas/backgrounds/index_${versionFolder}.json`);
    if (localRes.ok) {
      const data = await localRes.json();
      if (Array.isArray(data)) {
        return data.map((b: any) => ({
          name: b.name || b.index.replace(/_/g, ' '),
          index: b.index
        }));
      }
    }
  } catch (e) {}

  if (activeRuleset === '2014') {
    try {
      const localRes = await fetch('/assets/atlas/backgrounds/index.json');
      if (localRes.ok) {
        const data = await localRes.json();
        if (Array.isArray(data)) {
          return data.map((b: any) => ({
            name: b.name || b.index.replace(/_/g, ' '),
            index: b.index
          }));
        }
      }
    } catch (e) {}
  }

  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/backgrounds/json/${versionFolder}?ref=${BRANCH}&t=${Date.now()}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    return files
      .filter((f: any) => f.name.endsWith('.json'))
      .map((f: any) => ({
        name: f.name.replace('.json', '').replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()),
        index: f.name.replace('.json', '')
      }));
  } catch (e) {
    return [];
  }
}

export async function fetchBackgroundData(index: string, ruleset?: '2014' | '2024'): Promise<any> {
  if (!index) return null;

  const activeRuleset = getActiveRulesetContext(ruleset);
  const cacheKey = `${activeRuleset}:${index.toLowerCase().trim()}`;
  if (backgroundCache[cacheKey]) return backgroundCache[cacheKey];

  const versionFolder = activeRuleset === '2024' ? '24' : '14';
  const cleanIndex = index.toLowerCase().trim();
  const underscoreIndex = cleanIndex.replace(/[:-]/g, '_');
  const hyphenatedIndex = cleanIndex.replace(/[:_]/g, '-');

  const candidatePaths: string[] = [
    `/assets/atlas/backgrounds/json/${versionFolder}/${underscoreIndex}.json`,
    `/assets/atlas/backgrounds/json/${versionFolder}/${hyphenatedIndex}.json`,
  ];

  if (versionFolder === '14') {
    candidatePaths.push(`/assets/atlas/backgrounds/json/${underscoreIndex}.json`);
    candidatePaths.push(`/assets/atlas/backgrounds/json/${hyphenatedIndex}.json`);
  }

  let data: any = null;
  let resolvedPath: string | null = null;

  // Node CLI local filesystem fallback for unit test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      for (const candidate of candidatePaths) {
        const fullFsPath = pathModule.resolve(process.cwd(), `public${candidate}`);
        if (fs.existsSync(fullFsPath)) {
          const fileContent = fs.readFileSync(fullFsPath, 'utf8');
          data = JSON.parse(fileContent);
          resolvedPath = candidate;
          break;
        }
      }
    } catch (e) {}
  }

  if (!data) {
    for (const path of candidatePaths) {
      try {
        const res = await fetch(path);
        if (res.ok) {
          const parsed = await safeJson(res);
          if (parsed) {
            data = parsed;
            resolvedPath = path;
            break;
          }
        }
      } catch (e) {}
    }
  }

  if (!data) {
    const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/backgrounds/json/${versionFolder}/${underscoreIndex}.json?t=${Date.now()}`;
    try {
      const res = await fetch(`/api/raw?url=${encodeURIComponent(githubUrl)}`);
      data = await safeJson(res);
      if (data) resolvedPath = githubUrl;
    } catch (e) {
      data = null;
    }
  }

  if (!data) return null;

  const actualPath = resolvedPath || data.url || '';
  const actualRuleset: '2014' | '2024' = (actualPath.includes('/24/') || actualPath.includes('/2024/')) ? '2024' : '2014';

  // Strict safety check: if ruleset requested was 2024 but loaded record is not 2024, reject!
  if (activeRuleset === '2024' && actualRuleset !== '2024') {
    return null;
  }

  // Try fetching official markdown lore guide (e.g., /assets/ui/official/backgrounds/acolyte.md)
  let markdownGuide = '';
  try {
    const mdRes = await fetch(`/assets/ui/official/backgrounds/${cleanIndex}.md`);
    if (mdRes.ok) {
      markdownGuide = await mdRes.text();
    }
  } catch (e) {}

  if (typeof window === 'undefined' && !markdownGuide) {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      const mdPath = pathModule.resolve(process.cwd(), `public/assets/ui/official/backgrounds/${cleanIndex}.md`);
      if (fs.existsSync(mdPath)) {
        markdownGuide = fs.readFileSync(mdPath, 'utf8');
      }
    } catch (e) {}
  }

  const finalResult = {
    ...data,
    rulesetContext: actualRuleset,
    markdownGuide,
    imageUrl: normalizeImageUrl(data.image || data.imageUrl || data.image_url, 'backgrounds', index)
  };

  backgroundCache[cacheKey] = finalResult;
  return finalResult;
}

export async function fetchBackgroundJson(index: string, ruleset?: '2014' | '2024'): Promise<any> {
  return fetchBackgroundData(index, ruleset);
}

export async function fetchSubraceList(ruleset?: '2014' | '2024'): Promise<{ name: string; index: string }[]> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  if (activeRuleset === '2024') {
    // 2024 D&D ruleset does not utilize separate standalone subraces
    return [];
  }

  // Node CLI local filesystem fallback for unit test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      const dirPath = pathModule.resolve(process.cwd(), 'public/assets/atlas/subraces/json');
      if (fs.existsSync(dirPath)) {
        const files = fs.readdirSync(dirPath).filter((f: string) => f.endsWith('.json') && f !== 'index.json');
        return files.map((f: string) => ({
          name: f.replace('.json', '').replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()),
          index: f.replace('.json', '')
        }));
      }
    } catch (e) {}
  }

  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/subraces/json?ref=${BRANCH}&t=${Date.now()}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    return files
      .filter((f: any) => f.name.endsWith('.json'))
      .map((f: any) => ({
        name: f.name.replace('.json', '').replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()),
        index: f.name.replace('.json', '')
      }));
  } catch (e) {
    return [];
  }
}

export async function fetchSubraceData(index: string, ruleset?: '2014' | '2024'): Promise<any> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  if (activeRuleset === '2024') {
    return null;
  }

  const cleanIndex = index.toLowerCase().trim();
  const underscoreIndex = cleanIndex.replace(/[:-]/g, '_');

  // Node CLI local filesystem fallback for unit test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      const fullPath = pathModule.resolve(process.cwd(), `public/assets/atlas/subraces/json/${underscoreIndex}.json`);
      if (fs.existsSync(fullPath)) {
        const data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
        return {
          ...data,
          rulesetContext: '2014',
          imageUrl: normalizeImageUrl(data.image || data.imageUrl || data.image_url, 'subraces', index)
        };
      }
    } catch (e) {}
  }

  const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/subraces/json/${underscoreIndex}.json?t=${Date.now()}`;
  const url = `/api/raw?url=${encodeURIComponent(githubUrl)}`;
  try {
    const res = await fetch(url);
    const data = await safeJson(res);
    return data ? { ...data, rulesetContext: '2014', imageUrl: normalizeImageUrl(data.image || data.imageUrl || data.image_url, 'subraces', index) } : null;
  } catch (e) {
    return null;
  }
}

export async function fetchClassLevels(classIndex: string, ruleset?: '2014' | '2024'): Promise<any[]> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  const cleanClass = classIndex.toLowerCase().replace(/[\s-]/g, '_');
  const cacheKey = `${activeRuleset}:${cleanClass}`;

  if (activeRuleset === '2024' && !SUPPORTED_2024_CLASSES.includes(cleanClass)) {
    return [];
  }

  if (classLevelCache[cacheKey]) return classLevelCache[cacheKey];

  let levels: any[] = [];

  // Determine candidate paths based on ruleset context
  const candidatePaths: string[] = [];

  if (activeRuleset === '2024') {
    // Strictly 2024 paths — no fallback to 2014 or unversioned root
    candidatePaths.push(`/assets/atlas/class/levels/24/${cleanClass}.json`);
    for (let l = 1; l <= 20; l++) {
      candidatePaths.push(`/assets/atlas/class/levels/24/${l}/${cleanClass}_level_${l}.json`);
      candidatePaths.push(`/assets/atlas/class/levels/24/${cleanClass}_level_${l}.json`);
    }
  } else {
    // 2014 paths — versioned 14/ first, then unversioned root fallback
    candidatePaths.push(`/assets/atlas/class/levels/14/${cleanClass}.json`);
    candidatePaths.push(`/assets/atlas/class/levels/${cleanClass}.json`);
    for (let l = 1; l <= 20; l++) {
      candidatePaths.push(`/assets/atlas/class/levels/14/${l}/${cleanClass}_level_${l}.json`);
      candidatePaths.push(`/assets/atlas/class/levels/${l}/${cleanClass}_level_${l}.json`);
    }
  }

  // Node CLI local filesystem fallback for unit test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');

      for (const candidate of candidatePaths) {
        const fullFsPath = pathModule.resolve(process.cwd(), `public${candidate}`);
        if (fs.existsSync(fullFsPath)) {
          const fileContent = fs.readFileSync(fullFsPath, 'utf8');
          const parsed = JSON.parse(fileContent);
          if (Array.isArray(parsed)) {
            const actualRuleset: '2014' | '2024' = (candidate.includes('/24/') || candidate.includes('/2024/')) ? '2024' : '2014';
            if (activeRuleset === '2024' && actualRuleset !== '2024') continue;
            levels = parsed.map((lvl: any) => ({ ...lvl, rulesetContext: actualRuleset }));
            break;
          } else if (parsed && typeof parsed === 'object' && parsed.level) {
            const actualRuleset: '2014' | '2024' = (candidate.includes('/24/') || candidate.includes('/2024/')) ? '2024' : '2014';
            if (activeRuleset === '2024' && actualRuleset !== '2024') continue;
            levels.push({ ...parsed, rulesetContext: actualRuleset });
          }
        }
      }
    } catch (e) {}

    if (levels.length > 0) {
      classLevelCache[cacheKey] = levels;
      return levels;
    }

    if (activeRuleset === '2024') {
      classLevelCache[cacheKey] = [];
      return [];
    }
  }

  // Browser / Network resolution
  for (const p of candidatePaths) {
    try {
      const res = await fetch(p);
      if (res.ok) {
        const parsed = await safeJson(res);
        if (Array.isArray(parsed)) {
          const actualRuleset: '2014' | '2024' = (p.includes('/24/') || p.includes('/2024/')) ? '2024' : '2014';
          if (activeRuleset === '2024' && actualRuleset !== '2024') continue;
          levels = parsed.map((lvl: any) => ({ ...lvl, rulesetContext: actualRuleset }));
          break;
        } else if (parsed && typeof parsed === 'object' && parsed.level) {
          const actualRuleset: '2014' | '2024' = (p.includes('/24/') || p.includes('/2024/')) ? '2024' : '2014';
          if (activeRuleset === '2024' && actualRuleset !== '2024') continue;
          levels.push({ ...parsed, rulesetContext: actualRuleset });
        }
      }
    } catch (e) {}
  }

  // Remote GitHub raw fallback
  if (levels.length === 0) {
    const remotePaths = candidatePaths.map(c => `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public${c}?t=${Date.now()}`);
    for (const rawUrl of remotePaths) {
      try {
        const res = await fetch(`/api/raw?url=${encodeURIComponent(rawUrl)}`);
        if (res.ok) {
          const parsed = await safeJson(res);
          if (Array.isArray(parsed)) {
            const actualRuleset: '2014' | '2024' = (rawUrl.includes('/24/') || rawUrl.includes('/2024/')) ? '2024' : '2014';
            if (activeRuleset === '2024' && actualRuleset !== '2024') continue;
            levels = parsed.map((lvl: any) => ({ ...lvl, rulesetContext: actualRuleset }));
            break;
          } else if (parsed && typeof parsed === 'object' && parsed.level) {
            const actualRuleset: '2014' | '2024' = (rawUrl.includes('/24/') || rawUrl.includes('/2024/')) ? '2024' : '2014';
            if (activeRuleset === '2024' && actualRuleset !== '2024') continue;
            levels.push({ ...parsed, rulesetContext: actualRuleset });
          }
        }
      } catch (e) {}
    }
  }

  classLevelCache[cacheKey] = levels;
  return levels;
}

export async function fetchFeatsList(ruleset?: '2014' | '2024', category?: string): Promise<{ name: string; index: string; category?: string; ruleset: '2014' | '2024' }[]> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  const versionFolder = activeRuleset === '2024' ? '24' : '14';
  const indexFile = activeRuleset === '2024' ? 'index_24.json' : 'index_14.json';

  // Node CLI local filesystem fallback for test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      const fullFsPath = pathModule.resolve(process.cwd(), `public/assets/atlas/feats/json/${indexFile}`);
      if (fs.existsSync(fullFsPath)) {
        const fileContent = fs.readFileSync(fullFsPath, 'utf8');
        let data = JSON.parse(fileContent);
        if (category) {
          data = data.filter((item: any) => item.category === category);
        }
        return data;
      }
    } catch (e) {}
  }

  try {
    const res = await fetch(`/assets/atlas/feats/json/${indexFile}`);
    if (res.ok) {
      let data = await res.json();
      if (category) {
        data = data.filter((item: any) => item.category === category);
      }
      return data;
    }
  } catch (e) {}

  return [];
}

export async function fetchFeatData(index: string, ruleset?: '2014' | '2024'): Promise<any> {
  const activeRuleset = getActiveRulesetContext(ruleset);
  const versionFolder = activeRuleset === '2024' ? '24' : '14';
  const cleanIndex = index.toLowerCase().replace(/[\s-]/g, '_').replace(/'/g, '');
  const hyphenIndex = index.toLowerCase().replace(/[\s_]/g, '-').replace(/'/g, '');

  let candidatePaths: string[] = [];

  if (activeRuleset === '2024') {
    candidatePaths = [
      `/assets/atlas/feats/json/24/origin-feats/${cleanIndex}.json`,
      `/assets/atlas/feats/json/24/origin-feats/${hyphenIndex}.json`,
      `/assets/atlas/feats/json/24/general-feats/${cleanIndex}.json`,
      `/assets/atlas/feats/json/24/general-feats/${hyphenIndex}.json`,
      `/assets/atlas/feats/json/24/fighting-style-feats/${cleanIndex}.json`,
      `/assets/atlas/feats/json/24/fighting-style-feats/${hyphenIndex}.json`,
      `/assets/atlas/feats/json/24/epic-boon-feats/${cleanIndex}.json`,
      `/assets/atlas/feats/json/24/epic-boon-feats/${hyphenIndex}.json`,
      `/assets/atlas/feats/json/24/${cleanIndex}.json`,
      `/assets/atlas/feats/json/24/${hyphenIndex}.json`
    ];
  } else {
    candidatePaths = [
      `/assets/atlas/feats/json/14/${cleanIndex}.json`,
      `/assets/atlas/feats/json/14/${hyphenIndex}.json`,
      `/assets/atlas/feats/json/${cleanIndex}.json`,
      `/assets/atlas/feats/json/${hyphenIndex}.json`
    ];
  }

  // Node CLI local filesystem fallback for test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      for (const candidate of candidatePaths) {
        const fullFsPath = pathModule.resolve(process.cwd(), `public${candidate}`);
        if (fs.existsSync(fullFsPath)) {
          const fileContent = fs.readFileSync(fullFsPath, 'utf8');
          const data = JSON.parse(fileContent);
          const actualRuleset: '2014' | '2024' = (candidate.includes('/24/') || candidate.includes('/2024/')) ? '2024' : '2014';
          if (activeRuleset === '2024' && actualRuleset !== '2024') continue;
          return { ...data, rulesetContext: actualRuleset };
        }
      }
    } catch (e) {}
  }

  for (const path of candidatePaths) {
    try {
      const res = await fetch(path);
      if (res.ok) {
        const text = await res.text();
        if (text && (text.trim().startsWith('{') || text.trim().startsWith('['))) {
          const data = JSON.parse(text);
          const actualRuleset: '2014' | '2024' = (path.includes('/24/') || path.includes('/2024/')) ? '2024' : '2014';
          if (activeRuleset === '2024' && actualRuleset !== '2024') continue;
          return { ...data, rulesetContext: actualRuleset };
        }
      }
    } catch (e) {}
  }

  // Remote proxy fallbacks (strictly matching requested ruleset version folder)
  const remotePaths = candidatePaths.map(p => `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public${p}?t=${Date.now()}`);
  for (const rawUrl of remotePaths) {
    try {
      const res = await fetch(`/api/raw?url=${encodeURIComponent(rawUrl)}`);
      if (res.ok) {
        const data = await res.json();
        if (data && !data.error) {
          const actualRuleset: '2014' | '2024' = (rawUrl.includes('/24/') || rawUrl.includes('/2024/')) ? '2024' : '2014';
          if (activeRuleset === '2024' && actualRuleset !== '2024') continue;
          return { ...data, rulesetContext: actualRuleset };
        }
      }
    } catch (e) {}
  }

  return null;
}

export async function fetchFeatureData(index: string, ruleset?: '2014' | '2024'): Promise<any> {
  if (!index) return null;

  const activeRuleset = getActiveRulesetContext(ruleset);
  const versionFolder = activeRuleset === '2024' ? '24' : '14';
  const cleanIndex = index.toLowerCase().replace(/[\s-]/g, '_');
  // Level tables often reference second_wind_2024 while the file is json/24/second_wind.json
  const bareIndex = cleanIndex.replace(/_2024$/, '');
  const hyphenIndex = bareIndex.replace(/_/g, '-');

  // Prefer versioned paths; also try legacy flat + _2024 suffix paths.
  const candidatePaths: string[] = [
    `/assets/atlas/features/json/${versionFolder}/${bareIndex}.json`,
    `/assets/atlas/features/json/${versionFolder}/${hyphenIndex}.json`,
  ];
  if (bareIndex !== cleanIndex) {
    candidatePaths.push(`/assets/atlas/features/json/${versionFolder}/${cleanIndex}.json`);
  }

  if (activeRuleset === '2024') {
    candidatePaths.push(
      `/assets/atlas/features/json/${cleanIndex}_2024.json`,
      `/assets/atlas/features/json/${bareIndex}_2024.json`,
      `/assets/atlas/features/json/${hyphenIndex}_2024.json`,
    );
  }

  // Legacy flat layout (pre-migration)
  candidatePaths.push(
    `/assets/atlas/features/json/${cleanIndex}.json`,
    `/assets/atlas/features/json/${hyphenIndex}.json`,
    `/assets/atlas/features/${cleanIndex}.json`,
  );

  // Node CLI local filesystem fallback
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      for (const candidate of candidatePaths) {
        const fullFsPath = pathModule.resolve(process.cwd(), `public${candidate}`);
        if (fs.existsSync(fullFsPath)) {
          const data = JSON.parse(fs.readFileSync(fullFsPath, 'utf8'));
          const actualRuleset: '2014' | '2024' =
            candidate.includes('/24/') || candidate.includes('_2024') ? '2024' : '2014';
          if (activeRuleset === '2024' && actualRuleset !== '2024') continue;
          return { ...data, rulesetContext: actualRuleset };
        }
      }
    } catch (e) {}
  }

  // Browser: local asset fetch first
  for (const path of candidatePaths) {
    try {
      const res = await fetch(path);
      if (res.ok) {
        const data = await safeJson(res);
        if (data) {
          const actualRuleset: '2014' | '2024' =
            path.includes('/24/') || path.includes('_2024') ? '2024' : '2014';
          if (activeRuleset === '2024' && actualRuleset !== '2024') continue;
          return { ...data, rulesetContext: actualRuleset };
        }
      }
    } catch (e) {}
  }

  // GitHub proxy fallback (versioned first)
  const remoteCandidates = [
    `public/assets/atlas/features/json/${versionFolder}/${cleanIndex}.json`,
    `public/assets/atlas/features/json/${cleanIndex}.json`,
  ];
  for (const remote of remoteCandidates) {
    try {
      const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${remote}?t=${Date.now()}`;
      const res = await fetch(`/api/raw?url=${encodeURIComponent(githubUrl)}`);
      const data = await safeJson(res);
      if (data) {
        const actualRuleset: '2014' | '2024' =
          remote.includes('/24/') || remote.includes('_2024') ? '2024' : '2014';
        if (activeRuleset === '2024' && actualRuleset !== '2024') continue;
        return { ...data, rulesetContext: actualRuleset };
      }
    } catch (e) {}
  }

  return null;
}


export async function fetchAlignmentsList(): Promise<{ name: string; index: string }[]> {
  const candidateAlignments = [
    'lawful_good', 'neutral_good', 'chaotic_good',
    'lawful_neutral', 'true_neutral', 'chaotic_neutral',
    'lawful_evil', 'neutral_evil', 'chaotic_evil'
  ];

  try {
    const localMatches = await Promise.all(
      candidateAlignments.map(async (algIndex) => {
        try {
          const localRes = await fetch(`/assets/atlas/alignments/json/${algIndex}.json`);
          if (localRes.ok) {
            const data = await safeJson(localRes);
            if (data) {
              return {
                name: data.name ? (data.name.charAt(0).toUpperCase() + data.name.slice(1).replace(/_/g, ' ')) : algIndex.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
                index: algIndex
              };
            }
          }
        } catch (e) {}
        return null;
      })
    );

    const validLocalList = localMatches.filter((item): item is { name: string; index: string } => item !== null);
    if (validLocalList.length > 0) {
      return validLocalList;
    }
  } catch (e) {}

  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/alignments/json?ref=${BRANCH}&t=${Date.now()}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    return files
      .filter((f: any) => f.name.endsWith('.json'))
      .map((f: any) => ({
        name: f.name.replace('.json', '').replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()),
        index: f.name.replace('.json', '')
      }));
  } catch (e) {
    return [];
  }
}

export async function fetchAlignmentData(index: string): Promise<any> {
  const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/alignments/json/${index}.json?t=${Date.now()}`;
  const url = `/api/raw?url=${encodeURIComponent(githubUrl)}`;
  try {
    const res = await fetch(url);
    return await safeJson(res);
  } catch (e) {
    return null;
  }
}

export async function fetchTraitData(index: string): Promise<any> {
  const cleanIndex = index.toLowerCase().replace(/[\s-]/g, '_');

  // Node CLI local filesystem fallback for unit test environments
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      const traitPath = pathModule.resolve(process.cwd(), `public/assets/atlas/traits/json/${cleanIndex}.json`);
      if (fs.existsSync(traitPath)) {
        return JSON.parse(fs.readFileSync(traitPath, 'utf8'));
      }
      const profPath = pathModule.resolve(process.cwd(), `public/assets/atlas/proficiencies/json/${cleanIndex}.json`);
      if (fs.existsSync(profPath)) {
        return JSON.parse(fs.readFileSync(profPath, 'utf8'));
      }
    } catch (e) {}
  }

  // Try local traits
  try {
    const localTraits = await fetch(`/assets/atlas/traits/json/${cleanIndex}.json`);
    if (localTraits.ok) return await localTraits.json();
  } catch (e) {}

  // Try local proficiencies
  try {
    const localProf = await fetch(`/assets/atlas/proficiencies/json/${cleanIndex}.json`);
    if (localProf.ok) return await localProf.json();
  } catch (e) {}

  // GitHub traits
  const traitUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/traits/json/${cleanIndex}.json?t=${Date.now()}`;
  try {
    const res = await fetch(`/api/raw?url=${encodeURIComponent(traitUrl)}`);
    if (res.ok) {
      const data = await safeJson(res);
      if (data) return data;
    }
  } catch (e) {}

  // GitHub proficiencies
  const profUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/proficiencies/json/${cleanIndex}.json?t=${Date.now()}`;
  try {
    const res = await fetch(`/api/raw?url=${encodeURIComponent(profUrl)}`);
    if (res.ok) {
      const data = await safeJson(res);
      if (data) return data;
    }
  } catch (e) {}

  return null;
}

export async function fetchLanguagesList(): Promise<{ name: string; index: string }[]> {
  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/languages/json?ref=${BRANCH}&t=${Date.now()}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    return files
      .filter((f: any) => f.name.endsWith('.json'))
      .map((f: any) => ({
        name: f.name.replace('.json', '').replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()),
        index: f.name.replace('.json', '')
      }));
  } catch (e) {
    return [];
  }
}

export async function fetchLanguageData(index: string): Promise<any> {
    const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/languages/json/${index}.json?t=${Date.now()}`;
    const url = `/api/raw?url=${encodeURIComponent(githubUrl)}`;
    try {
      const res = await fetch(url);
      const data = await safeJson(res);
      return data;
    } catch (e) {
      return null;
    }
}

export async function fetchTransportList(): Promise<{ name: string; index: string }[]> {
  const githubUrl = `https://api.github.com/repos/${REPO}/contents/public/assets/atlas/transport/json?ref=${BRANCH}&t=${Date.now()}`;
  const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    const files = await safeJson(res);
    if (!files || !Array.isArray(files)) return [];
    return files
      .filter((f: any) => f.name.endsWith('.json'))
      .map((f: any) => ({
        name: f.name.replace('.json', '').replace(/_/g, ' '),
        index: f.name.replace('.json', '')
      }));
  } catch (e) {
    console.error("Error fetching transport list:", e);
    return [];
  }
}

export async function fetchTransportData(index: string): Promise<any> {
  const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/assets/atlas/transport/json/${index}.json?t=${Date.now()}`;
  const url = `/api/raw?url=${encodeURIComponent(githubUrl)}`;
  
  try {
    const res = await fetch(url);
    const data = await safeJson(res);
    if (!data) return null;
    return {
      ...data,
      imageUrl: normalizeImageUrl(data.imageUrl || data.image, 'transport', index)
    };
  } catch (e) {
    console.error("Error fetching transport data:", e);
    return null;
  }
}

export async function fetchWikiAsset(path: string): Promise<any> {
    const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${path.startsWith('/') ? path.substring(1) : path}${path.endsWith('.json') ? '' : '.json'}?t=${Date.now()}`;
    const url = `/api/raw?url=${encodeURIComponent(githubUrl)}`;
    try {
      const res = await fetch(url);
      return await safeJson(res);
    } catch (e) {
      return null;
    }
}

export function formatPathName(name: string): string {
  return name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
}

export async function fetchMissingAssets(category: 'enemy' | 'equipment' | 'magic_items' | 'materials' | 'spells'): Promise<string[]> {
  const categoryMap = {
    enemy: 'missing_enemy_list.md',
    equipment: 'missing_equipment_list.md',
    magic_items: 'missing_magic_items_list.md',
    materials: 'missing_materials_list.md',
    spells: 'missing_spells_list.md'
  };

  const filename = categoryMap[category];
  if (!filename) return [];

  const path = `docs/missing_assets/${filename}`;
  try {
    const res = await fetch(`/api/local-file?path=${encodeURIComponent(path)}`);
    if (res.ok) {
      const content = await res.text();
      return content
        .split('\n')
        .map(line => line.trim())
        .filter(line => line && !line.startsWith('#')); // Filter empty lines and comments
    }
  } catch (e) {
    console.error(`Failed to fetch missing assets for ${category}:`, e);
  }
  return [];
}
