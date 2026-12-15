import React from 'react';
import { EditorToolbar } from './components/EditorToolbar';
import { ToolPalette } from './components/ToolPalette';
import { MapViewport } from './components/MapViewport';
import { LayerPanel } from './components/LayerPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { useEditorStore } from './state/editorStore';
import { hydrateBattleMapToCombatGrid } from './persistence/battleMapToCombatGrid';
import { useGameStore, isValidGridCoordinate } from '../../../store/useGameStore';
import { useUIStore } from '../../../store/useUIStore';

export const BattleMapEditor: React.FC = () => {
  const { map } = useEditorStore();
  const setGameMode = useUIStore((state) => state.setGameMode);
  const deploymentRequestId = React.useRef(0);

  const handleBakeToRuntime = async () => {
    const requestId = ++deploymentRequestId.current;
    const requestedRuleset = useGameStore.getState().ruleset || '2014';
    const isCurrentDeployment = () =>
      requestId === deploymentRequestId.current &&
      (useGameStore.getState().ruleset || '2014') === requestedRuleset;

    try {
      const runtimeRep = await hydrateBattleMapToCombatGrid(map, requestedRuleset);
      if (!isCurrentDeployment()) return;
      const spawnPos = runtimeRep.partySpawnPos;
      if (!isValidGridCoordinate(spawnPos, runtimeRep.grid)) {
        alert(`Cannot deploy BattleMap [${map.name}]: add a valid player spawn token or entrance point inside the map bounds.`);
        return;
      }
      if (!isCurrentDeployment()) return;
      await useGameStore.getState().loadCombatMap({
        grid: runtimeRep.grid,
        monsters: runtimeRep.monsters,
        background: runtimeRep.background,
        walls: runtimeRep.walls,
        partySpawnPos: spawnPos
      });
      if (!isCurrentDeployment()) return;

      // The HUD starts initiative when game mode becomes combat and the map loader
      // deliberately leaves initiative empty when deploying from exploration.
      if (useUIStore.getState().gameMode !== 'combat') {
        setGameMode('combat');
      }
      alert(`Successfully deployed BattleMap [${map.name}] to tactical combat.`);
    } catch (error) {
      if (!isCurrentDeployment()) return;
      const message = error instanceof Error ? error.message : String(error);
      alert(`Failed to deploy BattleMap [${map.name}]: ${message}`);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#111111] text-white font-sans overflow-hidden">
      {/* Top Main Toolbar */}
      <EditorToolbar />

      {/* Main split workarea */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Left pane: drawing tools options */}
        <ToolPalette />

        {/* Center pane: interactive HTML Canvas viewport */}
        <div className="flex-1 flex flex-col min-w-0 h-full">
          <MapViewport />
        </div>

        {/* Right pane: element property inspectors, layers & cover calculations */}
        <div className="w-[280px] shrink-0 border-l border-white/5 bg-[#1a1a1a] flex flex-col h-full overflow-hidden">
          <div className="flex-1 overflow-y-auto custom-scrollbar flex flex-col min-h-0">
            <InspectorPanel />
            <div className="h-px bg-white/5 my-1" />
            <LayerPanel />
          </div>
          <button
            onClick={handleBakeToRuntime}
            className="m-4 py-2 bg-purple-600 hover:bg-purple-500 text-white font-black text-[10px] uppercase tracking-widest rounded transition-all shadow-lg shadow-purple-500/10 shrink-0 border border-purple-500/20"
            title="Deploy current layout parameters to live game engine runtime"
          >
            Deploy Map to Game
          </button>
        </div>
      </div>
    </div>
  );
};
