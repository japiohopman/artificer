import React, { useState, useEffect } from 'react';
import { Character } from '../../../store/useCharacterStore';
import { cn } from '../../../lib/utils';
import { GameIcon } from '../../../game_icons';
import { fetchSpeciesData, fetchSubraceData, fetchBackgroundData } from '../../../services/storageService';
import { soundService } from '../../../services/soundService';
import { diceService } from '../../../dice_roller/diceService';
import {
  validate2024BackgroundAbilityScores,
  calculate2024BackgroundBonuses,
  normalizeAllocations,
  BackgroundAbilityScoreAllocations
} from '../../../lib/backgroundUtils';
import {
  AbilityScoreMethod,
  MAX_POINT_BUY,
  POINT_BUY_COSTS,
  resolveAbilityScoreMethod,
  STANDARD_ARRAY,
  validateAbilityScoreAllocation
} from '../../../lib/abilityScoreAllocation';

export const StatsStep: React.FC<{
  newChar: Partial<Character>;
  setNewChar: React.Dispatch<React.SetStateAction<Partial<Character>>>;
}> = ({ newChar, setNewChar }) => {
  const [speciesData, setSpeciesData] = useState<any>(null);
  const [subraceData, setSubraceData] = useState<any>(null);
  const [backgroundData, setBackgroundData] = useState<any>(null);
  const [isRolling, setIsRolling] = useState(false);
  const statsList: (keyof Character['stats'])[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const labels: Record<string, string> = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
  const initialMethod = resolveAbilityScoreMethod(newChar.choices?.ability_score_method) || 'standard';
  const [pool, setPool] = useState<number[]>([...STANDARD_ARRAY]);
  const [poolType, setPoolType] = useState<AbilityScoreMethod>(initialMethod);
  const [assignments, setAssignments] = useState<Record<string, number>>(() => {
    if (initialMethod === 'pointbuy' || !newChar.stats) return {};
    return Object.fromEntries(
      statsList
        .filter(stat => Number.isInteger(newChar.stats?.[stat]))
        .map(stat => [stat, newChar.stats![stat]])
    );
  });

  const defaultPointBuyStats = { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 };
  const [pointBuyStats, setPointBuyStats] = useState<Record<string, number>>(() =>
    initialMethod === 'pointbuy' && newChar.stats
      ? { ...defaultPointBuyStats, ...newChar.stats }
      : defaultPointBuyStats
  );

  const totalSpentPoints = Object.values(pointBuyStats).reduce((acc, score) => acc + (POINT_BUY_COSTS[score] || 0), 0);
  const remainingPoints = MAX_POINT_BUY - totalSpentPoints;

  useEffect(() => {
    if (newChar.race) fetchSpeciesData(newChar.race, newChar.ruleset).then(setSpeciesData);
    if (newChar.subrace) fetchSubraceData(newChar.subrace).then(setSubraceData);
    if (newChar.background) fetchBackgroundData(newChar.background, newChar.ruleset).then(setBackgroundData);

  }, [newChar.race, newChar.subrace, newChar.background, newChar.ruleset]);

  const handleAssign = (stat: keyof Character['stats'], value: number) => {
    const newAssignments = { ...assignments, [stat]: value };
    setAssignments(newAssignments);
    setNewChar(prev => ({
      ...prev,
      stats: { ...(prev.stats || {}), [stat]: value } as Character['stats'],
      choices: { ...(prev.choices || {}), ability_score_method: [poolType] }
    }));
    soundService.playEffect('UI_CLICK_LIGHT');
  };

  const handleUnassign = (stat: keyof Character['stats']) => {
    const newAssignments = { ...assignments };
    delete newAssignments[stat];
    setAssignments(newAssignments);
    setNewChar(prev => {
      const nextStats = { ...(prev.stats || {}) } as Partial<Character['stats']>;
      delete nextStats[stat];
      return {
        ...prev,
        stats: Object.keys(nextStats).length > 0 ? nextStats as Character['stats'] : undefined,
        choices: { ...(prev.choices || {}), ability_score_method: [poolType] }
      };
    });
  };

  const handleRollAttribute = async (stat: keyof Character['stats']) => {
    if (diceService.isRolling) return;
    setIsRolling(true);
    try {
      const result = await diceService.rollAbilityScore(`Roll ${labels[stat]}`);
      if (result) {
        handleAssign(stat, result.total);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsRolling(false);
    }
  };

  const handleRollPool = async () => {
    if (diceService.isRolling) return;
    setIsRolling(true);
    try {
      const newStats: Record<string, number> = {};
      
      for (const s of statsList) {
        const result = await diceService.rollAbilityScore(`Roll ${labels[s]}`);
        if (result) {
          newStats[s] = result.total;
        }
      }
      
      setAssignments(newStats);
      setPoolType('rolled');
      setNewChar(prev => ({
        ...prev,
        stats: newStats as Character['stats'],
        choices: { ...(prev.choices || {}), ability_score_method: ['rolled'] }
      }));
    } catch (e) {
      console.error(e);
    } finally {
      setIsRolling(false);
    }
  };

  const handlePointBuyChange = (stat: string, delta: number) => {
    const current = pointBuyStats[stat] || 8;
    const next = current + delta;
    if (next < 8 || next > 15) return;

    const currentCost = POINT_BUY_COSTS[current] || 0;
    const nextCost = POINT_BUY_COSTS[next] || 0;
    const costDiff = nextCost - currentCost;

    if (delta > 0 && remainingPoints < costDiff) {
      soundService.playEffect('MENU_ERROR');
      return;
    }

    const updatedPointBuy = { ...pointBuyStats, [stat]: next };
    setPointBuyStats(updatedPointBuy);
    setNewChar(prev => ({
      ...prev,
      stats: updatedPointBuy as Character['stats'],
      choices: { ...(prev.choices || {}), ability_score_method: ['pointbuy'] }
    }));
    soundService.playEffect('UI_CLICK_LIGHT');
  };

  const getBonus = (stat: string) => {
    let bonus = 0;
    const sKey = stat.toLowerCase();

    if (newChar.ruleset === '2024') {
      const allowed = backgroundData?.allowed_ability_scores || [];
      const rawChoices = newChar.choices?.background_ability_scores;
      const calculated = calculate2024BackgroundBonuses(rawChoices, allowed);
      bonus += calculated[sKey] || 0;
    } else {
      if (speciesData?.ability_bonuses) {
        const b = speciesData.ability_bonuses.find((ab: any) => ab.ability_score.index === sKey || ab.ability_score.name.toLowerCase().includes(sKey));
        if (b) bonus += b.bonus;
      }
      if (subraceData?.ability_bonuses) {
        const b = subraceData.ability_bonuses.find((ab: any) => ab.ability_score.index === sKey || ab.ability_score.name.toLowerCase().includes(sKey));
        if (b) bonus += b.bonus;
      }
    }
    return bonus;
  };

  const usedIndices = (() => {
    const indices: number[] = [];
    const poolCopy = [...pool];
    Object.values(assignments).forEach(val => {
      const idx = poolCopy.findIndex(pv => pv === val);
      if (idx !== -1) {
        indices.push(idx);
        poolCopy[idx] = -1;
      }
    });
    return indices;
  })();

  // 2024 Background Choice State calculation
  const allowedAbilities: string[] = backgroundData?.allowed_ability_scores || [];
  const currentAllocations = normalizeAllocations(newChar.choices?.background_ability_scores);
  const validation = validate2024BackgroundAbilityScores(currentAllocations, allowedAbilities);
  const abilityScoreValidation = validateAbilityScoreAllocation(newChar.stats, poolType);
  const allocationError = !abilityScoreValidation.valid
    ? abilityScoreValidation.reason
    : (newChar.ruleset === '2024' && !validation.valid ? validation.reason : undefined);

  const handleUpdate2024Allocations = (newAllocations: BackgroundAbilityScoreAllocations) => {
    const arrayChoices: string[] = [];
    for (const [stat, bonus] of Object.entries(newAllocations)) {
      for (let i = 0; i < bonus; i++) {
        arrayChoices.push(stat.toLowerCase());
      }
    }
    const choices = { ...(newChar.choices || {}), background_ability_scores: arrayChoices };
    setNewChar({ ...newChar, choices });
    soundService.playEffect('UI_CLICK_LIGHT');
  };

  return (
    <div className="space-y-6 h-full flex flex-col p-4">
      <div className="flex justify-between items-center border-b border-dragon-gold/20 pb-3">
        <div className="space-y-1">
          <h2 className="text-2xl font-header font-black text-dragon-darkRed uppercase">Ability Scores</h2>
          <p className="text-[10px] font-bold text-parchment-600 uppercase tracking-wider">
            {poolType === 'standard' && "Standard Array (15, 14, 13, 12, 10, 8)"}
            {poolType === 'pointbuy' && `Point Buy Budget (${remainingPoints} / ${MAX_POINT_BUY} Points Remaining)`}
            {poolType === 'rolled' && "4d6 Drop Lowest Rolling Method"}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            disabled={isRolling}
            onClick={() => {
              setPoolType('standard');
              setPool([...STANDARD_ARRAY]);
              setAssignments({});
              setNewChar(prev => ({
                ...prev,
                stats: undefined,
                choices: { ...(prev.choices || {}), ability_score_method: ['standard'] }
              }));
            }}
            className={cn("px-3 py-1.5 rounded-sm text-[10px] font-black uppercase border transition-all", poolType === 'standard' ? "bg-dragon-red text-white border-dragon-gold shadow-md" : "bg-white/40 border-dragon-gold/30 text-dragon-darkRed hover:bg-white")}
          >
            Standard Array
          </button>

          <button
            disabled={isRolling}
            onClick={() => {
              setPoolType('pointbuy');
              setPointBuyStats(defaultPointBuyStats);
              setAssignments({});
              setNewChar(prev => ({
                ...prev,
                stats: defaultPointBuyStats,
                choices: { ...(prev.choices || {}), ability_score_method: ['pointbuy'] }
              }));
            }}
            className={cn("px-3 py-1.5 rounded-sm text-[10px] font-black uppercase border transition-all", poolType === 'pointbuy' ? "bg-dragon-red text-white border-dragon-gold shadow-md" : "bg-white/40 border-dragon-gold/30 text-dragon-darkRed hover:bg-white")}
          >
            Point Buy (27 Pt)
          </button>

          <button
            disabled={isRolling}
            onClick={() => {
              setPoolType('rolled');
              setAssignments({});
              setNewChar(prev => ({
                ...prev,
                stats: undefined,
                choices: { ...(prev.choices || {}), ability_score_method: ['rolled'] }
              }));
            }}
            className={cn("px-3 py-1.5 rounded-sm text-[10px] font-black uppercase border transition-all flex items-center gap-1.5", poolType === 'rolled' ? "bg-dragon-red text-white border-dragon-gold shadow-md" : "bg-white/40 border-dragon-gold/30 text-dragon-darkRed hover:bg-white")}
          >
            <GameIcon name="dice" size={14} color="currentColor" />
            Roll 4d6 Drop Lowest
          </button>
        </div>
      </div>

      {poolType === 'standard' && (
        <div className="lg:hidden flex flex-wrap items-center gap-2 rounded-sm border border-dragon-gold/30 bg-dragon-darkRed/95 p-3">
          <span className="w-full text-[9px] font-black uppercase tracking-widest text-dragon-gold">Tap a score to assign it</span>
          {pool.map((value, index) => {
            const isAssigned = usedIndices.includes(index);
            return (
              <button
                key={`${value}-mobile-${index}`}
                data-testid={`ability-score-pool-${index}`}
                disabled={isAssigned || isRolling}
                onClick={() => {
                  const nextStat = statsList.find(stat => assignments[stat] === undefined);
                  if (nextStat) handleAssign(nextStat, value);
                }}
                className={cn(
                  "h-10 min-w-10 rounded-sm border-2 px-3 font-header text-lg font-black transition-all",
                  isAssigned
                    ? "border-white/10 bg-black/40 text-white/25"
                    : "border-dragon-gold/50 bg-white/10 text-dragon-gold"
                )}
              >
                {value}
              </button>
            );
          })}
        </div>
      )}
      {poolType === 'rolled' && (
        <button
          type="button"
          className="lg:hidden rounded-sm border border-dragon-gold/50 bg-dragon-red px-3 py-2 text-xs font-black uppercase text-white"
          onClick={handleRollPool}
          disabled={isRolling || diceService.isRolling}
        >
          Roll all 6 attributes
        </button>
      )}

      {/* 2024 Background Ability Score Increases Selection */}
      {newChar.ruleset === '2024' && backgroundData?.allowed_ability_scores && (
        <div className="p-4 bg-dragon-gold/10 border border-dragon-gold/30 rounded-sm space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-xs font-header font-black text-dragon-darkRed uppercase tracking-wider flex items-center gap-2">
              <GameIcon name="scroll" size={14} color="#8B0000" />
              2024 Background Ability Score Increases ({backgroundData.name})
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  if (allowedAbilities.length >= 2) {
                    handleUpdate2024Allocations({
                      [allowedAbilities[0]]: 2,
                      [allowedAbilities[1]]: 1
                    });
                  }
                }}
                className={cn(
                  "px-2.5 py-1 border text-[9px] font-black uppercase rounded transition-all",
                  validation.mode === 'A (+2/+1)'
                    ? "bg-dragon-red text-white border-dragon-gold shadow"
                    : "bg-white/80 border-dragon-gold/40 text-dragon-darkRed hover:bg-white"
                )}
              >
                Mode A (+2 / +1)
              </button>
              <button
                onClick={() => {
                  if (allowedAbilities.length >= 3) {
                    handleUpdate2024Allocations({
                      [allowedAbilities[0]]: 1,
                      [allowedAbilities[1]]: 1,
                      [allowedAbilities[2]]: 1
                    });
                  }
                }}
                className={cn(
                  "px-2.5 py-1 border text-[9px] font-black uppercase rounded transition-all",
                  validation.mode === 'B (+1/+1/+1)'
                    ? "bg-dragon-red text-white border-dragon-gold shadow"
                    : "bg-white/80 border-dragon-gold/40 text-dragon-darkRed hover:bg-white"
                )}
              >
                Mode B (+1 / +1 / +1)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {allowedAbilities.map((statKey: string) => {
              const currentVal = currentAllocations[statKey.toLowerCase()] || 0;

              return (
                <div key={statKey} className="p-2.5 bg-white/80 border border-dragon-gold/20 rounded flex items-center justify-between">
                  <span className="text-xs font-header font-black text-dragon-darkRed uppercase">{labels[statKey] || statKey}</span>
                  <div className="flex items-center gap-1">
                    <button
                      disabled={currentVal <= 0}
                      onClick={() => {
                        const nextAlloc = { ...currentAllocations };
                        if (currentVal <= 1) {
                          delete nextAlloc[statKey.toLowerCase()];
                        } else {
                          nextAlloc[statKey.toLowerCase()] = currentVal - 1;
                        }
                        handleUpdate2024Allocations(nextAlloc);
                      }}
                      className="w-6 h-6 bg-dragon-red/10 text-dragon-darkRed font-black rounded hover:bg-dragon-red hover:text-white transition-colors disabled:opacity-20 flex items-center justify-center text-xs"
                    >
                      -
                    </button>
                    <span className="w-6 text-center text-xs font-black text-dragon-red">+{currentVal}</span>
                    <button
                      disabled={currentVal >= 2}
                      onClick={() => {
                        const nextAlloc = { ...currentAllocations, [statKey.toLowerCase()]: currentVal + 1 };
                        handleUpdate2024Allocations(nextAlloc);
                      }}
                      className="w-6 h-6 bg-dragon-red/10 text-dragon-darkRed font-black rounded hover:bg-dragon-red hover:text-white transition-colors disabled:opacity-20 flex items-center justify-center text-xs"
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {!validation.valid && (
            <p className="text-[10px] text-dragon-red font-bold uppercase tracking-wider italic">
              * {validation.reason || "Please select either +2/+1 across two abilities or +1/+1/+1 across three abilities."}
            </p>
          )}
        </div>
      )}

      {allocationError && (
        <p role="status" className="rounded-sm border border-dragon-red/30 bg-dragon-red/5 px-3 py-2 text-[10px] font-bold text-dragon-red">
          {allocationError}
        </p>
      )}

      <div className="flex-1 flex gap-6 overflow-hidden">
        {/* Attributes Column */}
        <div className="w-full lg:w-[65%] space-y-2 overflow-y-auto pr-2 custom-scrollbar">
          {statsList.map(stat => {
            const assignedBase = poolType === 'pointbuy' ? pointBuyStats[stat] : assignments[stat];
            const hasAssignment = poolType === 'pointbuy' || assignments[stat] !== undefined;
            const base = assignedBase ?? 10;
            const bonus = getBonus(stat);
            const total = hasAssignment ? base + bonus : null;
            const mod = total === null ? null : Math.floor((total - 10) / 2);

            return (
              <div key={stat} className={cn("p-3.5 bg-white/60 border rounded-sm flex items-center justify-between group transition-all", hasAssignment ? "border-dragon-red/30 bg-white/80 shadow-sm" : "border-dragon-gold/20 hover:border-dragon-red/30")}>
                <div className="flex gap-4 items-center">
                  <div className={cn(
                    "w-12 h-12 border rounded-sm flex items-center justify-center transition-colors shadow-inner shrink-0",
                    hasAssignment ? "bg-dragon-red/10 border-dragon-red/30" : "bg-dragon-red/5 border-dragon-red/10 group-hover:bg-dragon-red/10"
                  )}>
                    <GameIcon name={stat} size={28} color={hasAssignment ? "#8B0000" : "rgba(139,0,0,0.4)"} />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[9px] font-black uppercase text-parchment-500 tracking-widest leading-none mb-1">{stat}</span>
                    <span className="font-header font-black text-dragon-darkRed uppercase text-xl leading-tight">{labels[stat]}</span>
                  </div>
                </div>

                <div className="flex items-center gap-6">
                  {/* Score and Modifier Badge */}
                  <div className="flex items-center gap-2">
                    <div className="flex flex-col items-center w-14 h-14 bg-dragon-gold/10 border border-dragon-gold/30 rounded-sm justify-center shadow-inner relative overflow-hidden">
                      <span className="text-2xl font-header font-black text-dragon-darkRed leading-none mb-0.5">{total ?? '—'}</span>
                      <span className="text-[9px] font-black uppercase bg-dragon-red/10 px-1 rounded text-dragon-red">{mod === null ? 'UNASSIGNED' : mod >= 0 ? `+${mod}` : mod}</span>
                    </div>
                  </div>

                  {/* Mode-Specific Allocation Controls */}
                  <div className="w-36 flex items-center justify-center">
                    {poolType === 'pointbuy' ? (
                      <div className="flex items-center gap-2 bg-white/80 border border-dragon-gold/30 rounded p-1 shadow-sm">
                        <button
                          onClick={() => handlePointBuyChange(stat, -1)}
                          disabled={base <= 8}
                          className="w-8 h-8 bg-dragon-red/10 text-dragon-darkRed font-black rounded hover:bg-dragon-red hover:text-white transition-colors disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center text-lg"
                        >
                          -
                        </button>
                        <span className="w-8 text-center text-sm font-header font-black text-dragon-darkRed">{base}</span>
                        <button
                          onClick={() => handlePointBuyChange(stat, 1)}
                          disabled={base >= 15 || remainingPoints <= 0}
                          className="w-8 h-8 bg-dragon-red/10 text-dragon-darkRed font-black rounded hover:bg-dragon-red hover:text-white transition-colors disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center text-lg"
                        >
                          +
                        </button>
                      </div>
                    ) : poolType === 'rolled' ? (
                      <button
                        onClick={() => handleRollAttribute(stat)}
                        disabled={isRolling || diceService.isRolling}
                        className="px-3 py-2 bg-dragon-red text-white border border-dragon-gold/40 rounded-sm font-header font-black text-xs uppercase tracking-wider shadow-md hover:bg-dragon-darkRed transition-all flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                      >
                        <GameIcon name="dice" size={14} color="#FFFFFF" />
                        {assignments[stat] !== undefined ? `Roll (${assignments[stat]})` : 'Roll 4d6'}
                      </button>
                    ) : hasAssignment ? (
                      <button
                        onClick={() => handleUnassign(stat)}
                        className="group/btn relative px-6 py-2 bg-dragon-red text-white rounded-sm font-header font-black text-sm shadow-md hover:bg-dragon-darkRed transition-all"
                      >
                        {base}
                        <span className="ml-2 text-[9px] opacity-60">✕</span>
                      </button>
                    ) : (
                      <div className="px-4 py-2 border-2 border-dashed border-dragon-gold/30 rounded-sm text-[10px] font-black uppercase text-parchment-400 italic tracking-widest bg-white/20">
                        Assign Pool
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Pool / Instructions Side Panel */}
        <div className="hidden lg:flex flex-1 bg-dragon-darkRed border border-dragon-gold/30 rounded-sm p-6 flex-col justify-between shadow-2xl relative overflow-hidden text-white">
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-dragon-gold/30 pb-3">
              <GameIcon name="dice" size={24} color="#B8860B" />
              <h3 className="text-xl font-header font-black text-dragon-gold uppercase">
                {poolType === 'standard' && "Standard Array Pool"}
                {poolType === 'pointbuy' && "Point Buy Rules"}
                {poolType === 'rolled' && "4d6 Drop Lowest"}
              </h3>
            </div>

            {poolType === 'standard' && (
              <div className="space-y-4">
                <p className="text-xs text-parchment-200 leading-relaxed font-body">
                  Click a score from the pool to assign it to the next available attribute on the left.
                </p>
                <div className="flex flex-wrap gap-3">
                  {pool.map((val, idx) => {
                    const isAssigned = usedIndices.includes(idx);
                    return (
                      <button
                        key={`${val}-${idx}`}
                        data-testid={`ability-score-pool-${idx}`}
                        disabled={isAssigned || isRolling}
                        onClick={() => {
                          const nextStat = statsList.find(s => assignments[s] === undefined);
                          if (nextStat) handleAssign(nextStat, val);
                        }}
                        className={cn(
                          "w-14 h-14 flex flex-col items-center justify-center rounded-sm border-2 transition-all relative font-header text-xl font-black",
                          isAssigned
                            ? "bg-black/50 border-white/10 text-white/30 cursor-not-allowed opacity-30"
                            : "bg-white/10 border-dragon-gold/40 text-dragon-gold hover:bg-dragon-gold hover:text-dragon-darkRed shadow-lg hover:scale-105"
                        )}
                      >
                        {val}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {poolType === 'pointbuy' && (
              <div className="space-y-3 text-xs font-body text-parchment-200">
                <p className="leading-relaxed">
                  All ability scores start at 8. You have 27 points to distribute across your 6 core attributes.
                </p>
                <div className="p-3 bg-black/40 border border-dragon-gold/20 rounded space-y-1">
                  <span className="text-[10px] font-black uppercase text-dragon-gold block">Cost Table:</span>
                  <div className="grid grid-cols-2 gap-1 text-[11px]">
                    <span>Score 8-13: +1 pt per score</span>
                    <span>Score 14-15: +2 pt per score</span>
                  </div>
                </div>
              </div>
            )}

            {poolType === 'rolled' && (
              <div className="space-y-4">
                <p className="text-xs text-parchment-200 font-body leading-relaxed">
                  Roll 4 six-sided dice (4d6) for each attribute, drop the lowest single die, and sum the top 3 die results.
                </p>
                <button
                  onClick={handleRollPool}
                  disabled={isRolling || diceService.isRolling}
                  className="w-full py-3 bg-dragon-gold text-dragon-darkRed border border-white font-header font-black uppercase tracking-wider rounded-sm shadow-xl hover:bg-white transition-all flex items-center justify-center gap-2"
                >
                  <GameIcon name="refresh" size={16} color="currentColor" className={isRolling ? "animate-spin" : ""} />
                  Roll All 6 Attributes
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
