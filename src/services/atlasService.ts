
import { REPO, BRANCH } from './storageService';

export interface StartingEquipmentOption {
  desc: string;
  choose: number;
  type: string;
  from: {
    option_set_type: string;
    options?: any[];
    equipment_category?: { index: string; name: string };
  };
}

export interface AtlasProficiency {
  index: string;
  name: string;
  type: string;
  ability_score?: {
    index: string;
    name: string;
  };
}

export interface AtlasClass {
  index: string;
  name: string;
  hit_die: number;
  proficiencies: Array<{ index: string; name: string; url: string }>;
  saving_throws: Array<{ index: string; name: string; url: string }>;
  proficiency_choices?: any[];
  starting_equipment?: Array<{ 
    equipment: { index: string; name: string; url: string }; 
    quantity: number;
    slot?: string;
  }>;
  starting_equipment_options?: StartingEquipmentOption[];
  spellcasting?: any;
}

export interface AtlasSpecies {
  index: string;
  name: string;
  speed: number;
  ability_bonuses: any[];
  languages: any[];
  traits: any[];
  proficiencies?: any[];
}

export interface AtlasBackground {
  index: string;
  name: string;
  description?: string;
  rulesetContext?: '2014' | '2024';
  allowed_ability_scores?: string[];
  ability_scores?: Array<{ index: string; name: string; url: string }>;
  feat?: { index: string; name: string; url: string };
  starting_proficiencies: any[];
  languages?: any[];
  language_options?: any;
  feature?: any;
  starting_equipment?: Array<{
    equipment: { index: string; name: string; url: string };
    quantity: number;
    slot?: string;
  }>;
  starting_equipment_options?: StartingEquipmentOption[];
  suggested_characteristics?: {
    traits?: string[];
    ideals?: string[];
    bonds?: string[];
    flaws?: string[];
  };
}

export interface AtlasTrait {
  index: string;
  name: string;
  desc: string[];
  race?: { index: string; name: string; url: string };
  proficiencies?: any[];
  trait_specific?: any;
}

export interface AtlasTransport {
  index: string;
  name: string;
  equipment_category: { index: string; name: string };
  vehicle_category: string;
  cost: { quantity: number; unit: string };
  speed?: {
    land?: { quantity: number; unit: string };
    water?: { quantity: number; unit: string };
    air?: { quantity: number; unit: string };
  };
  capacity?: {
    cargo?: string;
  };
  desc?: string[];
  image?: string;
  sprite_index?: number;
  sprite_sheet?: string;
  transport_type: 'mount' | 'vehicle';
  transport_specific?: {
    stat_block?: { index: string; name: string; url: string };
    feed?: { index: string; name: string; url: string };
  };
  weight?: number;
  [key: string]: any;
}

class AtlasService {
  private classCache: Record<string, AtlasClass> = {};
  private speciesCache: Record<string, AtlasSpecies> = {};
  private backgroundCache: Record<string, AtlasBackground> = {};
  private traitCache: Record<string, AtlasTrait> = {};
  private shopArchetypes: any = null;
  private transportCache: Record<string, AtlasTransport> = {};
  private get repo() { return REPO; }
  private get branch() { return BRANCH; }

  private isJson(text: string): boolean {
    if (!text) return false;
    const trimmed = text.trim();
    return (trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'));
  }

  private cleanJsonText(text: string): string {
    if (!text) return "";
    let cleaned = text.trim();
    // Fix common malformed number issues like "bonus": 15. or "damage": .5
    // 1. Trailing dots: 15. -> 15.0
    cleaned = cleaned.replace(/(\d+)\.(?=[^\d])/g, '$1.0');
    // 2. Leading dots: .5 -> 0.5
    cleaned = cleaned.replace(/(?<=[^\d])\.(\d+)/g, '0.$1');
    return cleaned;
  }

  private async fetchAtlasData(path: string, remotePath?: string): Promise<any> {
    const isDev = typeof window !== 'undefined' && window.location.hostname === 'localhost';
    
    // 1. Try local fetch first (for speed/offline)
    try {
      // Ensure leading slash for local fetch
      const localPath = path.startsWith('/') ? path : `/${path}`;
      const localRes = await fetch(localPath);
      
      if (localRes.ok) {
        const text = await localRes.text();
        if (this.isJson(text)) {
          try {
            const cleaned = this.cleanJsonText(text);
            return JSON.parse(cleaned);
          } catch (parseError) {
            console.error(`[AtlasService] Failed to parse local JSON for ${path}:`, parseError);
          }
        } else if (text.trim().startsWith('<!DOCTYPE') || text.includes('<html')) {
          // This is an SPA fallback page, not the JSON we wanted.
          if (isDev && !path.includes('classes')) {
             console.log(`[AtlasService] Local fetch for ${path} returned HTML (likely SPA fallback).`);
          }
        }
      } else {
        if (isDev && localRes.status !== 404) {
           console.log(`[AtlasService] Local fetch for ${path} failed with status ${localRes.status}`);
        }
      }
    } catch (e) {
      // Local fail is expected sometimes
    }

    // 2. Fallback to GitHub Proxy
    try {
      const gPath = remotePath || path;
      const normalizedPath = gPath.startsWith('/') ? gPath : `/${gPath}`;
      const githubUrl = `https://raw.githubusercontent.com/${this.repo}/${this.branch}/public${normalizedPath}`;
      const proxyUrl = `/api/raw?url=${encodeURIComponent(githubUrl)}`;
      
      if (isDev) console.log(`[AtlasService] Attempting proxy fallback for ${path}...`);

      const response = await fetch(proxyUrl);
      if (!response.ok) {
        if (response.status !== 404) {
          console.warn(`[AtlasService] Proxy fetch failed for ${path}: ${response.status} ${response.statusText}`);
        }
        return null;
      }
      
      const text = await response.text();
      if (!text || !this.isJson(text)) {
        if (isDev) console.log(`[AtlasService] Proxy response for ${path} is not JSON.`);
        return null;
      }
      
      try {
        const cleaned = this.cleanJsonText(text);
        const data = JSON.parse(cleaned);
        if (data && !data.error) {
          if (isDev) console.log(`[AtlasService] Successfully loaded ${path} via proxy.`);
          return data;
        }
        return null;
      } catch (e) {
        console.error(`[AtlasService] Failed to parse remote JSON for ${path}:`, e);
        return null;
      }
    } catch (err) {
      return null;
    }
  }

  async loadClass(className: string, ruleset?: '2014' | '2024'): Promise<AtlasClass | null> {
    const { fetchClassData, getActiveRulesetContext } = await import('./storageService');
    const activeRuleset = getActiveRulesetContext(ruleset);
    const slug = className.toLowerCase().replace(/\s+/g, '_');
    const cacheKey = `${activeRuleset}:${slug}`;

    if (this.classCache[cacheKey]) return this.classCache[cacheKey];

    const data = await fetchClassData(className, ruleset);
    if (data) {
      this.classCache[cacheKey] = data;
      return data;
    }
    return null;
  }

  async loadSpecies(speciesName: string, ruleset?: '2014' | '2024'): Promise<AtlasSpecies | null> {
    const { fetchSpeciesData, getActiveRulesetContext } = await import('./storageService');
    const activeRuleset = getActiveRulesetContext(ruleset);
    const slug = speciesName.toLowerCase().replace(/\s+/g, '_');
    const cacheKey = `${activeRuleset}:${slug}`;

    if (this.speciesCache[cacheKey]) return this.speciesCache[cacheKey];

    const data = await fetchSpeciesData(speciesName, ruleset);
    if (data) {
      this.speciesCache[cacheKey] = data;
      return data;
    }
    return null;
  }

  async loadBackground(backgroundName: string, ruleset?: '2014' | '2024'): Promise<AtlasBackground | null> {
    const { fetchBackgroundData, getActiveRulesetContext } = await import('./storageService');
    const activeRuleset = getActiveRulesetContext(ruleset);
    const slug = backgroundName.toLowerCase().replace(/\s+/g, '_');
    const cacheKey = `${activeRuleset}:${slug}`;

    if (this.backgroundCache[cacheKey]) return this.backgroundCache[cacheKey];

    const data = await fetchBackgroundData(backgroundName, ruleset);
    if (data) {
      this.backgroundCache[cacheKey] = data;
      return data;
    }
    return null;
  }

  async loadEquipmentCategory(index: string): Promise<any | null> {
    const slug = index.toLowerCase().replace(/[\s-]/g, '_');
    return this.fetchAtlasData(
      `/assets/atlas/equipment_categories/json/${slug}.json`
    );
  }

  async loadEquipmentByCategory(categoryIndex: string): Promise<any[]> {
    const data = await this.loadEquipmentCategory(categoryIndex);
    return data?.equipment || [];
  }

  async loadEquipment(index: string, ruleset?: '2014' | '2024'): Promise<any | null> {
    const { fetchEquipmentData, getActiveRulesetContext } = await import('./storageService');
    const activeRuleset = getActiveRulesetContext(ruleset);
    const data = await fetchEquipmentData(index, ruleset);
    if (data) return data;

    if (activeRuleset === '2024') {
      return null;
    }

    let resolvedPath: string | null = null;
    try {
      const equipmentIndex = await this.fetchAtlasData('/assets/atlas/equipment/index.json');
      if (Array.isArray(equipmentIndex)) {
        const cleanSearch = index.toLowerCase().replace(/_/g, ' ').replace(/-/g, ' ').trim();
        const entry = equipmentIndex.find((e: any) =>
          e.json_path?.includes('/14/') &&
          (e.index.toLowerCase() === index.toLowerCase() ||
          (e.name && e.name.toLowerCase().replace(/_/g, ' ').replace(/-/g, ' ').trim() === cleanSearch))
        );
        if (entry && entry.json_path) {
          resolvedPath = entry.json_path;
        }
      }
    } catch (e) {}

    if (resolvedPath) {
      const data = await this.fetchAtlasData(resolvedPath);
      if (data) return { ...data, rulesetContext: '2014' };
    }

    const slug = index.toLowerCase().replace(/[\s-]/g, '_').replace(/'/g, '');
    const hyphenSlug = index.toLowerCase().replace(/[\s_]/g, '-').replace(/'/g, '');
    
    const paths = [
      `/assets/atlas/equipment/json/${slug}.json`,
      `/assets/atlas/equipment/json/${hyphenSlug}.json`
    ];

    for (const p of paths) {
      const data = await this.fetchAtlasData(p);
      if (data) return { ...data, rulesetContext: '2014' };
    }
    return null;
  }

  async loadRule(index: string, ruleset?: '2014' | '2024'): Promise<any | null> {
    const { fetchRuleData } = await import('./storageService');
    return fetchRuleData(index, ruleset);
  }

  async loadTable(index: string, ruleset?: '2014' | '2024'): Promise<any | null> {
    const { fetchTableData } = await import('./storageService');
    return fetchTableData(index, ruleset);
  }

  async loadEquipmentPack(packName: string): Promise<any | null> {
    return this.loadEquipment(packName);
  }
  
  async loadTrait(traitIndex: string): Promise<AtlasTrait | null> {
    const slug = traitIndex.toLowerCase().replace(/[\s-]/g, '_');
    const hyphenSlug = traitIndex.toLowerCase().replace(/[\s_]/g, '-');
    
    if (this.traitCache[slug]) return this.traitCache[slug];
    
    const paths = [
      `/assets/atlas/traits/json/${slug}.json`,
      `/assets/atlas/traits/json/${hyphenSlug}.json`
    ];

    for (const p of paths) {
      const data = await this.fetchAtlasData(p);
      if (data) {
        this.traitCache[slug] = data;
        return data;
      }
    }
    return null;
  }

  async loadProficiency(index: string): Promise<AtlasProficiency | null> {
    const slug = index.toLowerCase().replace(/[\s-]/g, '_');
    const hyphenSlug = index.toLowerCase().replace(/[\s_]/g, '-');
    
    const paths = [
      `/assets/atlas/proficiencies/json/${slug}.json`,
      `/assets/atlas/proficiencies/json/${hyphenSlug}.json`
    ];

    for (const p of paths) {
      const data = await this.fetchAtlasData(p);
      if (data) return data;
    }
    return null;
  }

  async loadSkill(index: string): Promise<any | null> {
    return this.fetchAtlasData(
      `/assets/atlas/skills/json/${index.toLowerCase().replace(/[\s-]/g, '_')}.json`
    );
  }

  async loadLanguage(index: string): Promise<any | null> {
    return this.fetchAtlasData(
      `/assets/atlas/languages/json/${index.toLowerCase().replace(/[\s-]/g, '_')}.json`
    );
  }

  async loadSpell(index: string, ruleset?: '2014' | '2024'): Promise<any | null> {
    const { fetchSpellData } = await import('./storageService');
    return fetchSpellData(index, ruleset);
  }

  async loadEnemy(index: string, ruleset?: '2014' | '2024'): Promise<any | null> {
    const { fetchMonsterData } = await import('./storageService');
    return fetchMonsterData(index, ruleset);
  }

  async loadLevelData(className: string, level: number, ruleset?: '2014' | '2024'): Promise<any | null> {
    const { fetchClassLevels, getActiveRulesetContext } = await import('./storageService');
    const activeRuleset = getActiveRulesetContext(ruleset);
    const levels = await fetchClassLevels(className, ruleset);
    if (Array.isArray(levels) && levels.length > 0) {
      const match = levels.find(lvl => lvl.level === level);
      if (match) return match;
    }

    if (activeRuleset === '2024') {
      return null;
    }

    const slug = className.toLowerCase().replace(/\s+/g, '_');
    const hyphenSlug = className.toLowerCase().replace(/\s+/g, '-');
    
    const paths = [
      `/assets/atlas/class/levels/14/${slug}.json`,
      `/assets/atlas/class/levels/${level}/${slug}_level_${level}.json`,
      `/assets/atlas/levels/json/${slug}_${level}.json`,
      `/assets/atlas/levels/json/${hyphenSlug}_${level}.json`,
      `/assets/atlas/class/levels/${slug}_${level}.json`,
      `/assets/atlas/class/levels/${slug}.json`
    ];

    for (const p of paths) {
      const data = await this.fetchAtlasData(p);
      if (data) {
        if (Array.isArray(data)) {
          return data.find(lvl => lvl.level === level) || null;
        }
        return data;
      }
    }
    return null;
  }

  async loadFeat(index: string, ruleset?: '2014' | '2024'): Promise<any | null> {
    const { fetchFeatData } = await import('./storageService');
    return fetchFeatData(index, ruleset);
  }

  async loadFeatsList(ruleset?: '2014' | '2024', category?: string): Promise<{ name: string; index: string; category?: string; ruleset: '2014' | '2024' }[]> {
    const { fetchFeatsList } = await import('./storageService');
    return fetchFeatsList(ruleset, category);
  }

  async loadFeature(index: string, ruleset?: '2014' | '2024'): Promise<any | null> {
    const { fetchFeatureData } = await import('./storageService');
    const data = await fetchFeatureData(index, ruleset);
    if (data) return data;

    const activeRuleset = ruleset === '2024' ? '2024' : ruleset === '2014' ? '2014' : undefined;
    const versionFolder = activeRuleset === '2024' ? '24' : activeRuleset === '2014' ? '14' : null;
    const slug = index.toLowerCase().replace(/[\s-]/g, '_').replace(/_2024$/, '');

    if (versionFolder) {
      const versioned = await this.fetchAtlasData(
        `/assets/atlas/features/json/${versionFolder}/${slug}.json`
      );
      if (versioned) return versioned;
    }

    // Legacy flat fallbacks
    const flat = await this.fetchAtlasData(`/assets/atlas/features/json/${slug}.json`);
    if (flat) return flat;
    if (activeRuleset === '2024' || !activeRuleset) {
      const withSuffix = await this.fetchAtlasData(`/assets/atlas/features/json/${slug}_2024.json`);
      if (withSuffix) return withSuffix;
    }
    return null;
  }


  async loadSubclass(index: string, ruleset?: '2014' | '2024'): Promise<any | null> {
    const { fetchSubclassData } = await import('./storageService');
    return fetchSubclassData(index, ruleset);
  }

  async loadShopArchetypes(): Promise<any> {
    if (this.shopArchetypes) return this.shopArchetypes;
    const data = await this.fetchAtlasData('/assets/atlas/world/shop_archetypes.json');
    if (data && data.archetypes) {
      this.shopArchetypes = data.archetypes;
    }
    return this.shopArchetypes;
  }

  async loadTransport(index: string): Promise<AtlasTransport | null> {
    const slug = index.toLowerCase().replace(/[\s-]/g, '_');
    const hyphenSlug = index.toLowerCase().replace(/[\s_]/g, '-');
    
    if (this.transportCache[slug]) return this.transportCache[slug];

    const paths = [
      `/assets/atlas/transport/json/${slug}.json`,
      `/assets/atlas/transport/json/${hyphenSlug}.json`
    ];

    for (const p of paths) {
      const data = await this.fetchAtlasData(p);
      if (data) {
        this.transportCache[slug] = data;
        return data;
      }
    }
    return null;
  }

  async fetchCollectionIndices(collectionName: string): Promise<string[]> {
    const githubUrl = `https://api.github.com/repos/${this.repo}/contents/public/assets/atlas/${collectionName}/json?ref=${this.branch}`;
    const url = `/api/fetch?url=${encodeURIComponent(githubUrl)}`;
    
    try {
      const res = await fetch(url);
      if (!res.ok) return [];
      const files = await res.json();
      if (!Array.isArray(files)) return [];
      return files
        .filter(f => f.name.endsWith('.json'))
        .map(f => f.name.replace('.json', ''));
    } catch (e) {
      console.error(`Error fetching collection indices for ${collectionName}:`, e);
      return [];
    }
  }
}

export const atlasService = new AtlasService();
