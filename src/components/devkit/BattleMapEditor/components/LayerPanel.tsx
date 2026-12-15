import React from 'react';
import { useEditorStore } from '../state/editorStore';
import { GameIcon } from '../../../../game_icons';

export const LayerPanel: React.FC = () => {
  const {
    map,
    selectedLayerId,
    setSelectedLayerId,
    toggleLayerVisibility,
    toggleLayerLock
  } = useEditorStore();

  return (
    <div className="bg-[#1a1a1a] border-t border-white/5 p-4 select-none shrink-0">
      <div className="flex items-center justify-between mb-3">
        <label className="text-[9px] font-black tracking-widest text-white/30 uppercase">Operational Layers</label>
        <span className="text-[8px] text-white/20 font-mono">Z_INDEX</span>
      </div>

      <div className="flex flex-col gap-1 max-h-[140px] overflow-y-auto custom-scrollbar pr-1">
        {map.layers.map((l) => {
          const isSelected = selectedLayerId === l.id;
          const visibilityIcon = l.visible ? 'eye' : 'eye-off';
          const lockIcon = l.locked ? 'padlock' : 'padlock-open';

          return (
            <div
              key={l.id}
              onClick={() => setSelectedLayerId(l.id)}
              className={\`flex items-center justify-between p-2 rounded transition-all cursor-pointer \${
                isSelected
                  ? 'bg-purple-600/15 border border-purple-500/20 text-white'
                  : 'bg-white/[0.01] border border-transparent text-white/50 hover:bg-white/[0.03]'
              }\`}
            >
              <div className="flex items-center gap-2.5">
                <GameIcon category="editor" name="layers" size={13} color={isSelected ? '#c084fc' : '#ffffff'} className="opacity-70" />
                <span className="text-[10px] font-bold uppercase tracking-tight">{l.name}</span>
              </div>

              <div className="flex items-center gap-2.5" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => toggleLayerVisibility(l.id)}
                  className={\`p-1 rounded hover:bg-white/10 transition-colors \${
                    l.visible ? 'text-purple-400' : 'text-white/25'
                  }\`}
                  title={l.visible ? \`Hide \${l.name}\` : \`Show \${l.name}\`}
                  aria-label={l.visible ? \`Hide layer \${l.name}\` : \`Show layer \${l.name}\`}
                >
                  <GameIcon key={visibilityIcon} category="editor" name={visibilityIcon} size={14} />
                  <span className="sr-only">{l.visible ? 'Visible' : 'Hidden'}</span>
                </button>
                <span className="text-white/10">|</span>
                <button
                  type="button"
                  onClick={() => toggleLayerLock(l.id)}
                  className={\`p-1 rounded hover:bg-white/10 transition-colors \${
                    l.locked ? 'text-red-400' : 'text-white/25'
                  }\`}
                  title={l.locked ? \`Unlock \${l.name}\` : \`Lock \${l.name}\`}
                  aria-label={l.locked ? \`Unlock layer \${l.name}\` : \`Lock layer \${l.name}\`}
                >
                  <GameIcon key={lockIcon} category="editor" name={lockIcon} size={14} />
                  <span className="sr-only">{l.locked ? 'Locked' : 'Unlocked'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
