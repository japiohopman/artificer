import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { useGameStore } from '../src/store/useGameStore';

const elkTokenUrl = '/assets/atlas/enemies/tokens/beast/Elk.webp';
const elkPortraitUrl = '/assets/atlas/enemies/images/elk.webp';

const addToEmptyEncounter = async (monster: Record<string, any>) => {
  const previousCombatState = useGameStore.getState().combatState;
  try {
    useGameStore.setState({
      combatState: {
        ...previousCombatState,
        monsters: [],
        initiativeOrder: []
      }
    });
    await useGameStore.getState().addMonsterToCombat(monster);
    return useGameStore.getState().combatState.monsters[0];
  } finally {
    useGameStore.setState({ combatState: previousCombatState });
  }
};

describe('Combat enemy artwork roles (#422)', () => {
  it('preserves the Atlas Elk token and portrait as separate runtime URLs', async () => {
    const elk = await addToEmptyEncounter({
      name: 'Elk',
      index: 'elk',
      type: 'beast',
      hit_points: 13,
      image: elkTokenUrl,
      imageUrl: elkPortraitUrl
    });

    expect(elk.tokenUrl).toBe(elkTokenUrl);
    expect(elk.portraitUrl).toBe(elkPortraitUrl);
    expect(elk.imageUrl).toBe(elkPortraitUrl);
  });

  it('keeps a BattleMap token-art override on the board without replacing its portrait', async () => {
    const tokenOverride = '/assets/custom/elk-token-override.webp';
    const elk = await addToEmptyEncounter({
      name: 'Elk',
      index: 'elk',
      type: 'beast',
      hit_points: 13,
      tokenUrl: tokenOverride,
      imageUrl: tokenOverride,
      portraitUrl: elkPortraitUrl
    });

    expect(elk.tokenUrl).toBe(tokenOverride);
    expect(elk.imageUrl).toBe(elkPortraitUrl);
    expect(elk.portraitUrl).toBe(elkPortraitUrl);
  });

  it('recognizes token-only legacy records without mislabelling token art as a portrait', async () => {
    const elk = await addToEmptyEncounter({
      name: 'Elk',
      type: 'beast',
      hit_points: 13,
      imageUrl: elkTokenUrl
    });

    expect(elk.tokenUrl).toBe(elkTokenUrl);
    expect(elk.imageUrl).toBeUndefined();
    expect(elk.portraitUrl).toBeUndefined();
  });

  it('keeps portrait-only legacy records renderable when no token artwork exists', async () => {
    const elk = await addToEmptyEncounter({
      name: 'Elk',
      type: 'beast',
      hit_points: 13,
      imageUrl: elkPortraitUrl
    });

    expect(elk.tokenUrl).toBeUndefined();
    expect(elk.imageUrl).toBe(elkPortraitUrl);
    expect(elk.portraitUrl).toBe(elkPortraitUrl);
  });

  it('uses token artwork on the board and portrait artwork in roster/profile surfaces', () => {
    const grid = readFileSync(join(process.cwd(), 'src/components/combat/CombatGrid.tsx'), 'utf8');
    const encounter = readFileSync(join(process.cwd(), 'src/components/hud/world/CombatEncounterPanel.tsx'), 'utf8');
    const context = readFileSync(join(process.cwd(), 'src/components/hud/world/ActiveContextPanel.tsx'), 'utf8');
    const initiative = readFileSync(join(process.cwd(), 'src/components/hud/world/CombatInitiativeBar.tsx'), 'utf8');

    expect(grid).toContain('imageUrl={monster.tokenUrl || monster.imageUrl || monster.portraitUrl}');
    expect(encounter).toContain('const portraitUrl = monster.portraitUrl || monster.imageUrl || monster.tokenUrl');
    expect(encounter).toContain('<img src={portraitUrl}');
    expect(encounter).toContain('const canonicalIndex = monster.index');
    expect(encounter).toContain('fetchMonsterData(canonicalIndex)');
    expect(context).toContain('fetchMonsterData(monster.index, ruleset)');
    expect(context).not.toContain('fetchMonsterData(baseName)');
    expect(initiative).toContain('monster?.imageUrl || monster?.tokenUrl');
  });
});
