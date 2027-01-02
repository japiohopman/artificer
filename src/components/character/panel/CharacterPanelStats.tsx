import React from 'react';
import { Character, useCharacterStore } from '../../../store/useCharacterStore';
import { useUIStore } from '../../../store/useUIStore';
import { calculateDerivedStats } from '../../../lib/statCalculations';
import { hasCompleteAbilityScores } from '../../../lib/abilityScoreAllocation';
import { isEligibleForLevelUp } from '../../../lib/progressionUtils';
import { CharacterPanelAbilities } from './CharacterPanelAbilities';
import { GameIcon } from '../../../game_icons';
import { cn } from '../../../lib/utils';

export interface CharacterPanelStatsProps {
  character: Partial<Character>;
  currentStep?: string;
  className?: string;
  variant?: 'full' | 'compact';
}

export const handlePanelStatsLevelUpClick = (characterId: string) => {
  useUIStore.getState().setIsProfileMenuOpen(false);
  useCharacterStore.getState().startLevelUpSession(characterId);
};

export const CharacterPanelStats: React.FC<CharacterPanelStatsProps> = ({
  character,
  className,
  variant = 'full'
}) => {
  if (!character) return null;

  const hasVerifiedAbilityScores = hasCompleteAbilityScores(character.stats);
  const derivedStats = hasVerifiedAbilityScores ? calculateDerivedStats(character as Character) : null;
  const eligible = hasVerifiedAbilityScores && isEligibleForLevelUp(character);

  const speedText = derivedStats && character.race ? `${derivedStats.speed} FT` : '—';
  const initiativeText = derivedStats
    ? (derivedStats.initiative >= 0 ? `+${derivedStats.initiative}` : `${derivedStats.initiative}`)
    : '—';
  const acText = derivedStats ? `${derivedStats.ac}` : '—';
  const attackBonusText = derivedStats
    ? (derivedStats.attackBonus >= 0 ? `+${derivedStats.attackBonus}` : `${derivedStats.attackBonus}`)
    : '—';
  const spellAtkText = derivedStats
    ? (derivedStats.spellAttackBonus >= 0 ? `+${derivedStats.spellAttackBonus}` : `${derivedStats.spellAttackBonus}`)
    : '—';
  const proficiencyText = derivedStats ? `+${derivedStats.proficiencyBonus}` : '—';
  const perceptionText = derivedStats ? String(derivedStats.passivePerception) : '—';

  const handleLevelUpClick = () => {
    handlePanelStatsLevelUpClick(character.id!);
  };

  if (variant === 'compact') {
    return (
      <div className={cn("space-y-2", className)}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <div className="flex items-center gap-2 bg-white/50 p-2 rounded-sm border border-[#a87535]/30">
            <GameIcon name="shield" size={14} color="#D4AF37" />
            <div className="flex flex-col">
              <span className="text-[7px] text-[#765b42] font-black uppercase leading-none mb-0.5">AC</span>
              <span className="text-[12px] font-header font-black text-[#3d2516] leading-none">{acText}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 bg-white/50 p-2 rounded-sm border border-[#a87535]/30">
            <GameIcon name="weapon" size={14} color="#ec597a" />
            <div className="flex flex-col">
              <span className="text-[7px] text-[#765b42] font-black uppercase leading-none mb-0.5">ATK</span>
              <span className="text-[12px] font-header font-black text-[#3d2516] leading-none">{attackBonusText}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 bg-white/50 p-2 rounded-sm border border-[#a87535]/30">
            <GameIcon name="lightning" size={14} color="#ec597a" />
            <div className="flex flex-col">
              <span className="text-[7px] text-[#765b42] font-black uppercase leading-none mb-0.5">INIT</span>
              <span className="text-[12px] font-header font-black text-[#3d2516] leading-none">{initiativeText}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 bg-white/50 p-2 rounded-sm border border-[#a87535]/30">
            <GameIcon name="wind" size={14} color="#ec597a" />
            <div className="flex flex-col">
              <span className="text-[7px] text-[#765b42] font-black uppercase leading-none mb-0.5">SPD</span>
              <span className="text-[12px] font-header font-black text-[#3d2516] leading-none">{speedText}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 bg-white/50 p-2 rounded-sm border border-[#a87535]/30">
            <GameIcon name="magic_effect" size={14} color="#D4AF37" />
            <div className="flex flex-col">
              <span className="text-[7px] text-[#765b42] font-black uppercase leading-none mb-0.5">PROF</span>
              <span className="text-[12px] font-header font-black text-[#3d2516] leading-none">{proficiencyText}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 bg-white/50 p-2 rounded-sm border border-[#a87535]/30">
            <GameIcon name="eye" size={14} color="#D4AF37" />
            <div className="flex flex-col">
              <span className="text-[7px] text-[#765b42] font-black uppercase leading-none mb-0.5">PERC</span>
              <span className="text-[12px] font-header font-black text-[#3d2516] leading-none">{perceptionText}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("absolute inset-0 z-20 flex flex-col justify-between p-1.5 pointer-events-none", className)}>
      {/* Top Bar: Level Up Trigger (Left) & Floating Metrics (Right) */}
      <div className="flex justify-between w-full">
        <div>
          {eligible && character.id && (
            <button
              onClick={handleLevelUpClick}
              className="bg-dragon-darkRed hover:bg-dragon-red border-2 border-dragon-gold text-dragon-gold px-2.5 py-1 rounded-sm shadow-lg flex items-center gap-1.5 text-[9.5px] font-header font-black uppercase tracking-widest animate-bounce pointer-events-auto hover:scale-105 transition-all"
            >
              <GameIcon name="advance" size={12} color="#D4AF37" />
              <span>Level Up!</span>
            </button>
          )}
        </div>
        <div className="flex flex-col gap-1 pointer-events-auto items-end min-w-[80px] sm:min-w-[90px] bg-white/70 backdrop-blur-xs p-1 rounded border border-dragon-gold/25 shadow-xs">
          {/* Armor Class */}
          <div className="bg-white/90 border border-dragon-gold/30 rounded px-1.5 py-0.5 shadow-2xs flex items-center gap-1 w-full justify-between">
            <GameIcon name="shield" size={10} color="#D4AF37" className="shrink-0" />
            <span className="text-[8.5px] font-header font-black text-dragon-darkRed leading-none">{acText} AC</span>
          </div>

          {/* Speed */}
          <div className="bg-white/90 border border-dragon-gold/30 rounded px-1.5 py-0.5 shadow-2xs flex items-center gap-1 w-full justify-between">
            <GameIcon name="wind" size={10} color="#ec597a" className="shrink-0" />
            <span className="text-[8.5px] font-header font-black text-dragon-darkRed leading-none">{speedText}</span>
          </div>

          {/* Initiative */}
          <div className="bg-white/90 border border-dragon-gold/30 rounded px-1.5 py-0.5 shadow-2xs flex items-center gap-1 w-full justify-between">
            <GameIcon name="lightning" size={10} color="#ec597a" className="shrink-0" />
            <span className="text-[8.5px] font-header font-black text-dragon-darkRed leading-none">{initiativeText} INIT</span>
          </div>

          {/* Proficiency Bonus */}
          <div className="bg-white/90 border border-dragon-gold/30 rounded px-1.5 py-0.5 shadow-2xs flex items-center gap-1 w-full justify-between">
            <GameIcon name="magic_effect" size={10} color="#D4AF37" className="shrink-0" />
            <span className="text-[8.5px] font-header font-black text-dragon-darkRed leading-none">{proficiencyText} PROF</span>
          </div>

          {/* Attack Bonus */}
          <div className="bg-white/90 border border-dragon-gold/30 rounded px-1.5 py-0.5 shadow-2xs flex items-center gap-1 w-full justify-between">
            <GameIcon name="weapon" size={10} color="#ec597a" className="shrink-0" />
            <span className="text-[8.5px] font-header font-black text-dragon-darkRed leading-none">{attackBonusText} ATK</span>
          </div>

          {/* Passive Perception */}
          <div className="bg-white/90 border border-dragon-gold/30 rounded px-1.5 py-0.5 shadow-2xs flex items-center gap-1 w-full justify-between">
            <GameIcon name="eye" size={10} color="#D4AF37" className="shrink-0" />
            <span className="text-[8.5px] font-header font-black text-dragon-darkRed leading-none">{perceptionText} PERC</span>
          </div>

          {/* Spellcasting DC / Atk if spellcaster */}
          {derivedStats && derivedStats.spellSaveDC > 8 && (
            <div className="bg-white/90 border border-dragon-gold/30 rounded px-1.5 py-0.5 shadow-2xs flex items-center gap-1 w-full justify-between">
              <GameIcon name="magic_effect" size={10} color="#8B0000" className="shrink-0" />
              <span className="text-[8.5px] font-header font-black text-dragon-darkRed leading-none">DC {derivedStats.spellSaveDC} ({spellAtkText})</span>
            </div>
          )}

          {/* Non-proficient warning badge if any equipped item lacks proficiency */}
          {derivedStats && derivedStats.nonProficientEquippedItems.length > 0 && (
            <div
              className="bg-red-950/80 border border-red-500/80 text-red-200 rounded px-1.5 py-0.5 shadow-2xs flex items-center gap-1 w-full justify-between"
              title={`Not proficient with equipped: ${derivedStats.nonProficientEquippedItems.map(i => i.itemName).join(', ')}`}
            >
              <GameIcon name="warning" size={10} color="#EF4444" className="shrink-0" />
              <span className="text-[7.5px] font-header font-black leading-none uppercase text-red-300">
                Not Proficient ({derivedStats.nonProficientEquippedItems.length})
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Ability Scores Strip anchored at bottom of mirror stage */}
      <div className="pointer-events-auto shrink-0 w-full mt-auto">
        <CharacterPanelAbilities character={character} />
      </div>
    </div>
  );
};
