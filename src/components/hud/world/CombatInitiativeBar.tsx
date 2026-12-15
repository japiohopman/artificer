import React from 'react';
import { useGameStore } from '../../../store/useGameStore';
import { useUIStore } from '../../../store/useUIStore';
import { useCharacterStore } from '../../../store/useCharacterStore';
import { GameIcon } from '../../../game_icons';
import { cn } from '../../../lib/utils';

export const CombatInitiativeBar: React.FC = () => {
  const { initiativeOrder, activeTurnIndex, monsters } = useGameStore(state => state.combatState);
  const startCombat = useGameStore(state => state.startCombat);
  const characters = useCharacterStore(state => state.characters);
  const isCombat = useUIStore(state => state.gameMode === 'combat');

  if (!isCombat || initiativeOrder.length === 0) return null;

  return (
    <div className="flex min-w-0 items-center gap-1.5 pt-1.5">
      <span className="hidden shrink-0 text-[8px] font-black uppercase tracking-[0.18em] text-dragon-gold/65 sm:inline">
        Init
      </span>
      <div className="flex min-w-0 items-center gap-1 overflow-x-auto custom-scrollbar">
        {initiativeOrder.map((entry, index) => {
          const active = index === activeTurnIndex;
          const isParty = entry.isPlayer || entry.isAlly;
          const character = isParty ? characters.find(candidate => candidate.id === entry.id) : undefined;
          const monster = !character ? monsters.find(candidate => candidate.id === entry.id) : undefined;
          const avatar = character?.avatarUrl || character?.tokenUrl || monster?.imageUrl || monster?.tokenUrl;

          return (
            <div
              key={entry.id}
              aria-current={active ? 'step' : undefined}
              title={`${entry.name} · ${isParty ? (entry.isPlayer ? 'PC' : 'ALLY') : 'HOSTILE'} · Initiative ${entry.value}`}
              className={cn(
                'flex min-w-[78px] max-w-[112px] shrink-0 items-center gap-1.5 rounded-md border px-1.5 py-1',
                active
                  ? 'border-dragon-gold/70 bg-dragon-gold/15 text-dragon-gold'
                  : isParty
                    ? 'border-blue-300/15 bg-blue-950/25 text-white/70'
                    : 'border-dragon-red/20 bg-red-950/20 text-white/55'
              )}
            >
              <span className={cn(
                'flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-stone-900',
                active ? 'border-dragon-gold' : isParty ? 'border-blue-400/40' : 'border-dragon-red/50'
              )}>
                {avatar
                  ? <img src={avatar} alt="" className="h-full w-full object-cover" />
                  : <GameIcon name="identity" size={12} color="currentColor" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[8px] font-black uppercase leading-tight">{entry.name}</span>
                <span className="mt-0.5 block text-[8px] font-mono leading-none text-white/40">{entry.value}</span>
              </span>
              {active && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-dragon-gold" />}
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => void startCombat()}
        title="Reroll initiative"
        aria-label="Reroll initiative"
        className="shrink-0 rounded border border-white/10 p-1.5 text-white/40 transition-colors hover:border-dragon-gold/40 hover:text-dragon-gold"
      >
        <GameIcon name="dice" size={13} color="currentColor" />
      </button>
    </div>
  );
};
