// @ts-nocheck
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';

describe('BattleMap Editor deployment lifecycle (#435)', () => {
  it('uses the canonical encounter loader with normalized geometry and authored spawn coordinates', () => {
    const source = readFileSync(
      join(process.cwd(), 'src/components/devkit/BattleMapEditor/BattleMapEditor.tsx'),
      'utf8'
    );
    const handlerStart = source.indexOf('const handleBakeToRuntime');
    const handlerEnd = source.indexOf('\n  };', handlerStart);
    const handler = source.slice(handlerStart, handlerEnd);

    expect(handlerStart).toBeGreaterThan(-1);
    expect(handler).toContain('if (!runtimeRep.partySpawnPos)');
    expect(handler).toContain('await useGameStore.getState().loadCombatMap({');
    expect(handler).toContain('walls: runtimeRep.walls');
    expect(handler).toContain('partySpawnPos: runtimeRep.partySpawnPos');
    expect(handler).not.toContain('useGameStore.setState(');
  });

  it('does not transition into combat until the canonical map load succeeds', () => {
    const source = readFileSync(
      join(process.cwd(), 'src/components/devkit/BattleMapEditor/BattleMapEditor.tsx'),
      'utf8'
    );
    const handlerStart = source.indexOf('const handleBakeToRuntime');
    const handlerEnd = source.indexOf('\n  };', handlerStart);
    const handler = source.slice(handlerStart, handlerEnd);
    const loadIndex = handler.indexOf('await useGameStore.getState().loadCombatMap({');
    const transitionIndex = handler.indexOf("setGameMode('combat')");

    expect(loadIndex).toBeGreaterThan(-1);
    expect(transitionIndex).toBeGreaterThan(loadIndex);
  });
});
