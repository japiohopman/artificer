import React from 'react';
import { motion } from 'motion/react';
import { useUIStore } from '../../../store/useUIStore';
import { useCharacterStore, Character } from '../../../store/useCharacterStore';
import { cn } from '../../../lib/utils';
import { GameIcon } from '../../../game_icons';

interface SlotStepProps {
  selectedSlot: number | null;
  onSelect: (slot: number) => void;
}

const CharacterSlotPortrait: React.FC<{ character: Character }> = ({ character }) => {
  const imageSources = Array.from(
    new Set([character.imageUrl, character.avatarUrl].filter((source): source is string => Boolean(source)))
  );
  const [sourceIndex, setSourceIndex] = React.useState(0);

  React.useEffect(() => {
    setSourceIndex(0);
  }, [character.id, character.imageUrl, character.avatarUrl]);

  const source = imageSources[sourceIndex];
  if (!source) {
    return (
      <div className="w-full h-full bg-dragon-red/10 flex items-center justify-center">
        <GameIcon name="user" size={32} color="currentColor" className="text-dragon-red/40" />
      </div>
    );
  }

  return (
    <img
      key={source}
      src={source}
      alt={character.name}
      className="w-full h-full object-cover"
      onError={() => setSourceIndex(current => current + 1)}
    />
  );
};

export const SlotStep: React.FC<SlotStepProps> = ({ selectedSlot, onSelect }) => {
  const { mainCharacterSlots } = useCharacterStore();
  
  const slots = [1, 2, 3];
  
  const getCharacterBySlot = (slot: number) => {
    return mainCharacterSlots[slot - 1];
  };

  return (
    <div id="slot-step" className="max-w-4xl mx-auto flex flex-col items-center space-y-6 py-4 sm:py-6 px-2 w-full min-h-0">
      <div className="text-center space-y-4">
        <h2 className="text-2xl sm:text-3xl md:text-4xl font-header font-black text-dragon-darkRed uppercase tracking-tight">Select Save Manifest</h2>
        <p className="text-parchment-600 font-medium italic max-w-xl">
          "The Codex has three sanctums of memory. To create anew where data dwells, the old must be overwritten."
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full">
        {slots.map(slot => {
          const character = getCharacterBySlot(slot);
          const isSelected = selectedSlot === slot;

          return (
            <motion.button
              key={slot}
              whileHover={{ y: -5 }}
              onClick={() => onSelect(slot)}
              className={cn(
                "relative flex flex-col overflow-hidden border-2 rounded-sm transition-all text-left min-h-[16rem] h-[min(22rem,50vh)] max-h-96 group",
                isSelected 
                  ? "border-dragon-red ring-4 ring-dragon-red/10 shadow-2xl" 
                  : "border-dragon-gold/20 hover:border-dragon-gold/40 shadow-lg bg-parchment-50/50"
              )}
            >
              {/* Header */}
              <div className={cn(
                "px-4 py-2 border-b flex items-center justify-between",
                isSelected ? "bg-dragon-red border-dragon-red/10" : "bg-dragon-red/5 border-dragon-gold/10"
              )}>
                <span className={cn(
                  "text-[10px] font-black uppercase tracking-[0.2em]",
                  isSelected ? "text-white" : "text-dragon-red"
                )}>Slot_0{slot}</span>
                {isSelected && <div className="w-2 h-2 rounded-full bg-white animate-pulse" />}
              </div>

              {/* Content */}
              <div className="flex-1 flex flex-col items-center justify-center p-6 space-y-4 relative">
                {character ? (
                  <>
                    <div className="w-24 h-24 rounded-sm border-2 border-dragon-gold/30 overflow-hidden shadow-inner relative">
                       <CharacterSlotPortrait character={character} />
                       <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                     </div>
                    
                    <div className="text-center space-y-1">
                      <h3 className="font-header font-black text-dragon-darkRed truncate max-w-[150px]">{character.name}</h3>
                      <div className="flex items-center justify-center gap-2 text-[9px] font-black text-parchment-400 uppercase tracking-widest">
                        <span>Lvl {character.level}</span>
                        <div className="w-1 h-1 rounded-full bg-dragon-gold/40" />
                        <span>{character.class}</span>
                      </div>
                    </div>

                    <div className="pt-4 flex flex-col items-center gap-2">
                       <div className="flex items-center gap-1.5 text-dragon-red font-black text-[9px] uppercase tracking-widest opacity-60">
                          <GameIcon name="alert" size={10} color="currentColor" />
                          <span>Will be overwritten</span>
                       </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-32 h-32 bg-dragon-red/5 border-2 border-dashed border-dragon-gold/20 rounded-sm flex items-center justify-center text-dragon-red/20 group-hover:text-dragon-red/40 group-hover:border-dragon-red/20 transition-all">
                       <GameIcon name="save_data" size={48} color="currentColor" />
                    </div>
                    <div className="text-center space-y-1">
                      <h3 className="font-header font-black text-dragon-red/40 uppercase tracking-widest">Empty Slot</h3>
                      <p className="text-[10px] font-bold text-parchment-400 uppercase tracking-tight">Ready for Manifestation</p>
                    </div>
                  </>
                )}

                {/* Texture Overlay */}
                <div className="absolute inset-0 bg-paper-texture opacity-[0.03] pointer-events-none" />
              </div>

              {/* Footer Background */}
              <div className="absolute bottom-0 inset-x-0 h-1/3 bg-gradient-to-t from-dragon-gold/5 pointer-events-none" />
            </motion.button>
          );
        })}
      </div>
    </div>
  );
};
