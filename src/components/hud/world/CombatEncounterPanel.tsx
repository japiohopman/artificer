import React, { useEffect, useRef } from 'react';
import { useGameStore } from '../../../store/useGameStore';
import { useUIStore } from '../../../store/useUIStore';
import { GameIcon } from '../../../game_icons';
import { cn } from '../../../lib/utils';
import { fetchMonsterData } from '../../../services/storageService';

export const CombatEncounterPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const combatState = useGameStore(state => state.combatState);
  const logs = useGameStore(state => state.logs);
  const recentRolls = useGameStore(state => state.recentRolls);
  const clearLogs = useGameStore(state => state.clearLogs);
  const clearRoll = useGameStore(state => state.clearRoll);
  const { setFocusedItem, setIsMonsterProfileOpen } = useUIStore();
  const profileRequestId = useRef(0);

  useEffect(() => () => {
    profileRequestId.current += 1;
  }, []);

  const activeActor = combatState.initiativeOrder[combatState.activeTurnIndex];
  const hostiles = combatState.monsters.filter(monster => !monster.isAlly);
  const combatLogEntries = [
    ...logs.map(log => ({ kind: 'log' as const, id: log.id, timestamp: log.timestamp, log, roll: null })),
    ...recentRolls.map(roll => ({ kind: 'roll' as const, id: roll.id, timestamp: roll.timestamp, log: null, roll }))
  ].sort((a, b) => b.timestamp - a.timestamp).slice(0, 12);

  const openEnemyProfile = async (monster: (typeof hostiles)[number]) => {
    const requestId = ++profileRequestId.current;
    // Only resolve through Atlas when the combatant carries its canonical index.
    // Older runtime records are still inspectable, but are never looked up by creature type.
    const canonicalIndex = monster.index;
    const profile = canonicalIndex ? await fetchMonsterData(canonicalIndex) : null;

    // Drop stale results after another selection, panel unmount, or leaving combat.
    if (requestId !== profileRequestId.current || useUIStore.getState().gameMode !== 'combat') return;

    setFocusedItem(profile || {
      ...monster,
      hit_points: monster.maxHp,
      armor_class: monster.armor_class,
      strength: monster.stats?.str,
      dexterity: monster.stats?.dex,
      constitution: monster.stats?.con,
      intelligence: monster.stats?.int,
      wisdom: monster.stats?.wis,
      charisma: monster.stats?.cha,
      image: monster.imageUrl,
      isCombatRuntimeFallback: true
    });
    setIsMonsterProfileOpen(true);
  };

  return (
    <div className="world-panel h-full w-80 shrink-0 relative flex flex-col overflow-hidden bg-stone-950 text-parchment-100 border-r border-dragon-gold/30 shadow-2xl">
      <div className="shrink-0 p-4 border-b border-dragon-gold/20 bg-black/40">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-dragon-gold">
              <GameIcon name="identity" size={15} />
              <span className="text-[10px] font-black uppercase tracking-[0.25em]">Encounter</span>
            </div>
            <h2 className="mt-1 text-lg font-header font-black uppercase tracking-wider text-white">Hostile forces</h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close combat encounter panel"
            title="Close panel"
            className="p-2 rounded border border-white/10 text-white/50 hover:text-white hover:bg-white/10 transition-colors"
          >
            <GameIcon name="x" size={14} />
          </button>
        </div>
        <div className="mt-3 flex items-center justify-between text-[9px] font-bold uppercase tracking-widest text-white/40">
          <span>{hostiles.length} hostile{hostiles.length === 1 ? '' : 's'}</span>
          <span>Turn: <span className="text-dragon-gold">{activeActor?.name || 'Awaiting initiative'}</span></span>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3 space-y-2">
        {hostiles.length === 0 ? (
          <div className="h-full min-h-40 flex flex-col items-center justify-center text-center px-5 text-white/35">
            <GameIcon name="shield" size={30} />
            <p className="mt-3 text-xs font-bold uppercase tracking-widest">No hostiles present</p>
            <p className="mt-1 text-[10px] leading-relaxed">Hostile combatants will appear here when they join the encounter.</p>
          </div>
        ) : hostiles.map(monster => {
          const hpPercent = monster.maxHp > 0
            ? Math.max(0, Math.min(100, (monster.hp / monster.maxHp) * 100))
            : 0;
          const activeConditions = combatState.activeConditions[monster.id] || [];
          const initiative = combatState.initiativeOrder.find(entry => entry.id === monster.id);
          const isActive = activeActor?.id === monster.id;
          const speedInFeet = Number.isFinite(monster.speed) ? monster.speed * 5 : null;

          return (
            <button
              key={monster.id}
              onClick={() => void openEnemyProfile(monster)}
              aria-label={`Inspect ${monster.name}`}
              className={cn(
                "w-full text-left flex gap-3 p-3 rounded border transition-all group",
                isActive
                  ? "bg-dragon-red/20 border-dragon-gold/70 shadow-[0_0_16px_rgba(212,175,55,0.12)]"
                  : "bg-white/[0.03] border-white/10 hover:bg-white/[0.07] hover:border-white/25"
              )}
            >
              <div className="w-12 h-12 shrink-0 rounded overflow-hidden bg-black/40 border border-white/10 relative">
                {monster.imageUrl ? (
                  <img src={monster.imageUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-white/30">
                    <GameIcon name="identity" size={20} />
                  </div>
                )}
                {isActive && <span className="absolute inset-0 ring-2 ring-inset ring-dragon-gold pointer-events-none" />}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <span className="truncate text-[11px] font-black uppercase tracking-wide text-white group-hover:text-dragon-gold">
                    {monster.name}
                  </span>
                  <span className="shrink-0 text-[9px] font-mono text-dragon-gold/80">
                    {initiative ? `#${initiative.value}` : ''}
                  </span>
                </div>

                <div className="mt-1 flex items-center gap-2 text-[9px] font-bold text-white/55">
                  <span>HP {monster.hp}/{monster.maxHp}</span>
                  <span>AC {monster.armor_class?.[0]?.value ?? monster.armor_class ?? '—'}</span>
                  {speedInFeet !== null && <span>{speedInFeet} ft</span>}
                </div>

                <div className="mt-1.5 h-1.5 rounded-full bg-black/60 overflow-hidden">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      hpPercent <= 25 ? "bg-red-500" : hpPercent <= 50 ? "bg-amber-500" : "bg-emerald-500"
                    )}
                    style={{ width: `${hpPercent}%` }}
                  />
                </div>

                {activeConditions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {activeConditions.map(condition => (
                      <span key={condition} className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-400/20 text-[8px] uppercase tracking-wide text-amber-200">
                        {condition.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                )}

                {(monster as typeof monster & { challenge_rating?: string | number }).challenge_rating !== undefined && (
                  <span className="mt-1 block text-[8px] uppercase tracking-widest text-white/30">
                    CR {(monster as typeof monster & { challenge_rating?: string | number }).challenge_rating}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <section className="flex max-h-[230px] min-h-[150px] shrink-0 flex-col border-t border-dragon-gold/20 bg-black/35">
        <header className="flex items-center justify-between gap-2 border-b border-white/5 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <GameIcon name="info" size={13} />
            <span className="text-[9px] font-black uppercase tracking-[0.2em] text-dragon-gold">Combat log</span>
            {combatState.victoryXp > 0 && (
              <span className="truncate text-[8px] font-bold text-emerald-300/80">
                {combatState.victoryXp.toLocaleString()} XP secured
              </span>
            )}
          </div>
          {(logs.length > 0 || recentRolls.length > 0) && (
            <button
              type="button"
              onClick={() => {
                clearLogs();
                clearRoll();
              }}
              title="Clear combat log"
              aria-label="Clear combat log"
              className="shrink-0 rounded p-1 text-white/30 transition-colors hover:bg-white/10 hover:text-white/80"
            >
              <GameIcon name="x" size={12} color="currentColor" />
            </button>
          )}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar px-3 py-1.5">
          {combatLogEntries.map(entry => entry.kind === 'log' && entry.log ? (
            <div key={entry.id} className="flex items-start gap-2 border-b border-white/[0.035] py-1 last:border-0">
              <span className={cn(
                "mt-1 h-1.5 w-1.5 shrink-0 rounded-full",
                entry.log.type === 'success' ? "bg-emerald-400" :
                entry.log.type === 'error' ? "bg-red-400" :
                entry.log.type === 'warning' ? "bg-amber-400" : "bg-cyan-400"
              )} />
              <span className="min-w-0 flex-1 text-[9px] leading-snug text-white/65">{entry.log.message}</span>
            </div>
          ) : entry.kind === 'roll' && entry.roll ? (
            <div key={entry.id} className="flex items-center gap-2 border-b border-white/[0.035] py-1 last:border-0">
              <GameIcon name="dice" size={11} color="#D4AF37" />
              <span className="min-w-0 flex-1 truncate text-[9px] text-white/65">
                <strong className="font-bold text-white/80">{entry.roll.label}</strong>
                <span className="ml-1 text-white/35">{entry.roll.notation}</span>
                {entry.roll.rolls.length > 0 && (
                  <span className="ml-1 text-white/40">
                    [{entry.roll.rolls.map(die => die.valid === false ? `(${die.result})` : die.result).join(' · ')}]
                  </span>
                )}
                {entry.roll.modifier !== 0 && (
                  <span className="ml-1 text-white/45">
                    {entry.roll.modifier > 0 ? '+' : ''}{entry.roll.modifier}
                  </span>
                )}
              </span>
              <strong className="shrink-0 text-[11px] tabular-nums text-dragon-gold">{entry.roll.total}</strong>
              {entry.roll.outcome && (
                <span className={cn(
                  "shrink-0 text-[7px] font-black uppercase tracking-wide",
                  entry.roll.outcome.status === 'MISS' || entry.roll.outcome.status === 'FAILED SAVE'
                    ? "text-red-300"
                    : entry.roll.outcome.status === 'CANCELLED'
                      ? "text-white/35"
                      : "text-emerald-300"
                )}>
                  {entry.roll.outcome.status}
                </span>
              )}
            </div>
          ) : null)}
        </div>
      </section>
    </div>
  );
};
