import { afterEach, describe, expect, it } from 'bun:test';
import { useGameStore } from '../src/store/useGameStore';
import { useCharacterStore } from '../src/store/useCharacterStore';
import { useUIStore } from '../src/store/useUIStore';

describe('Combat completion and XP rewards', () => {
  const originalCombatState = useGameStore.getState().combatState;
  const originalLogs = useGameStore.getState().logs;
  const originalRolls = useGameStore.getState().recentRolls;
  const originalNotification = useGameStore.getState().activeNotification;
  const originalCharacters = useCharacterStore.getState().characters;
  const originalGameMode = useUIStore.getState().gameMode;

  afterEach(() => {
    useGameStore.setState({
      combatState: originalCombatState,
      logs: originalLogs,
      recentRolls: originalRolls,
      activeNotification: originalNotification
    });
    useCharacterStore.setState({ characters: originalCharacters });
    useUIStore.setState({ gameMode: originalGameMode });
  });

  it('awards each defeated hostile once and completes when the final living hostile is removed', async () => {
    const hero = { id: 'combat-xp-hero', name: 'XP Hero', isNpc: false, xp: 100 } as any;
    const hostile = {
      id: 'combat-xp-hostile',
      name: 'XP Goblin',
      type: 'enemy',
      hp: 8,
      maxHp: 8,
      xp: 50,
      isAlly: false,
      x: 4,
      y: 2
    };
    const ally = {
      id: 'combat-xp-ally',
      name: 'Ally',
      type: 'npc',
      hp: 6,
      maxHp: 6,
      xp: 999,
      isAlly: true,
      x: 3,
      y: 2
    };

    useCharacterStore.setState({ characters: [hero] });
    useUIStore.setState({ gameMode: 'combat' });
    useGameStore.setState(state => ({
      logs: [],
      recentRolls: [],
      activeNotification: null,
      combatState: {
        ...state.combatState,
        monsters: [hostile, ally] as any,
        initiativeOrder: [
          { id: hostile.id, name: hostile.name, value: 15, isPlayer: false, isAlly: false },
          { id: ally.id, name: ally.name, value: 10, isPlayer: false, isAlly: true }
        ],
        activeTurnIndex: 0,
        victoryXp: 0
      }
    }));

    useGameStore.getState().updateMonsterHp(hostile.id, 0);
    useGameStore.getState().updateMonsterHp(hostile.id, 0);
    expect(useGameStore.getState().combatState.victoryXp).toBe(50);

    useGameStore.getState().removeMonsterFromCombat(hostile.id);

    expect(useUIStore.getState().gameMode).toBe('exploration');
    expect(useGameStore.getState().combatState.initiativeOrder).toEqual([]);
    expect(useGameStore.getState().activeNotification?.title).toBe('Victory!');

    for (let attempt = 0; attempt < 20 && useCharacterStore.getState().characters[0].xp !== 150; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 5));
    }

    expect(useCharacterStore.getState().characters[0].xp).toBe(150);
    expect(useGameStore.getState().logs.some(entry => entry.message.includes('Victory!'))).toBe(true);
    expect(useGameStore.getState().logs.some(entry => entry.message.includes('50 XP'))).toBe(true);
    expect(useGameStore.getState().combatState.monsters).toEqual([]);
    expect(useGameStore.getState().combatState.victoryXp).toBe(0);
  });

  it('does not finish combat while another hostile is still alive', () => {
    const hostileA = { id: 'xp-a', name: 'Goblin A', hp: 4, maxHp: 4, xp: 20, isAlly: false, x: 2, y: 2 };
    const hostileB = { id: 'xp-b', name: 'Goblin B', hp: 4, maxHp: 4, xp: 30, isAlly: false, x: 3, y: 2 };

    useUIStore.setState({ gameMode: 'combat' });
    useGameStore.setState(state => ({
      combatState: {
        ...state.combatState,
        monsters: [hostileA, hostileB] as any,
        initiativeOrder: [
          { id: hostileA.id, name: hostileA.name, value: 15, isPlayer: false, isAlly: false },
          { id: hostileB.id, name: hostileB.name, value: 10, isPlayer: false, isAlly: false }
        ],
        activeTurnIndex: 1,
        victoryXp: 0
      }
    }));

    useGameStore.getState().updateMonsterHp(hostileA.id, 0);
    useGameStore.getState().removeMonsterFromCombat(hostileA.id);

    expect(useUIStore.getState().gameMode).toBe('combat');
    expect(useGameStore.getState().combatState.victoryXp).toBe(20);
    expect(useGameStore.getState().combatState.monsters).toHaveLength(1);
  });
});
