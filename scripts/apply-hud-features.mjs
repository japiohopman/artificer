#!/usr/bin/env node
/** Idempotent HUD Features wiring for ActionPanel + TokenActionHUD. */
import fs from 'fs';

function patch(file, pairs) {
  let src = fs.readFileSync(file, 'utf8');
  for (const [from, to, label] of pairs) {
    if (src.includes(to) && !src.includes(from)) {
      console.log('SKIP', file, label);
      continue;
    }
    if (!src.includes(from)) {
      console.warn('MISS', file, label);
      continue;
    }
    src = src.split(from).join(to);
    console.log('OK', file, label);
  }
  fs.writeFileSync(file, src);
}

const token = 'src/components/combat/TokenActionHUD.tsx';
const panel = 'src/components/hud/game/ActionPanel.tsx';

patch(token, [
  [
    "id: 'Attack' | 'Spell' | 'Move' | 'Backpack' | 'Defend' | 'End Turn';",
    "id: 'Attack' | 'Spell' | 'Move' | 'Backpack' | 'Defend' | 'Features' | 'End Turn';",
    'type',
  ],
  [
    "{ id: 'Defend', label: 'Defend', icon: 'shield' },\n  { id: 'End Turn', label: 'End Turn', icon: 'chevron_right' }",
    "{ id: 'Defend', label: 'Defend', icon: 'shield' },\n  { id: 'Features', label: 'Features', icon: 'skill' },\n  { id: 'End Turn', label: 'End Turn', icon: 'chevron_right' }",
    'radial',
  ],
  [
    "if (!activeChar) return activeTurnActor.isAlly ? [RADIAL_ACTIONS[5]] : [];",
    "if (!activeChar) return activeTurnActor.isAlly ? [RADIAL_ACTIONS[6]] : [];",
    'ally end-turn index',
  ],
  [
    "if (getBackpackItems(activeChar).length > 0) available.push(RADIAL_ACTIONS[3]);\n    available.push(RADIAL_ACTIONS[4]);\n    available.push(RADIAL_ACTIONS[5]);\n    return available;",
    "if (getBackpackItems(activeChar).length > 0) available.push(RADIAL_ACTIONS[3]);\n    available.push(RADIAL_ACTIONS[4]);\n    if ((activeChar.features?.length || 0) > 0) available.push(RADIAL_ACTIONS[5]);\n    available.push(RADIAL_ACTIONS[6]);\n    return available;",
    'features option',
  ],
]);

patch(panel, [
  [
    "      case 'Defend':\n        return allActions.filter(action => action.id === 'defend');\n      default:\n        return [];",
    "      case 'Defend':\n        return allActions.filter(action => action.id === 'defend');\n      case 'Features':\n        return allActions.filter(action => action.category === 'Features');\n      default:\n        return [];",
    'switch Features',
  ],
  [
    "    } else if (action.category === 'Items') {\n      setTargetingAction({ ...action });\n      setIsTargeting(true);\n      setCombatActionCategory(null);\n      addLog(`Using ${action.name}. Select a target on the grid.`, 'info');\n    } else if (action.id === 'defend') {",
    "    } else if (action.category === 'Items') {\n      setTargetingAction({ ...action });\n      setIsTargeting(true);\n      setCombatActionCategory(null);\n      addLog(`Using ${action.name}. Select a target on the grid.`, 'info');\n    } else if (action.category === 'Features') {\n      if (action.actionType) {\n        consumeAction(activeChar.id, action.actionType);\n      }\n      addLog(`${activeChar.name} uses ${action.name}.`, 'success');\n      setCombatActionCategory(null);\n      setIsTargeting(false);\n      setTargetingAction(null);\n    } else if (action.id === 'defend') {",
    'handle Features',
  ],
]);

console.log('Done. Commit ActionPanel (+ TokenActionHUD if still needed).');
