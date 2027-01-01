#!/usr/bin/env node
/** CI fixes for PR #446: ActionPanel consumeAction narrowing (test already on branch). */
import fs from 'fs';

const file = 'src/components/hud/game/ActionPanel.tsx';
let src = fs.readFileSync(file, 'utf8');

const from = `    } else if (action.category === 'Features') {
      if (action.actionType) {
        consumeAction(activeChar.id, action.actionType);
      }
      addLog(\`\${activeChar.name} uses \${action.name}.\`, 'success');
      setCombatActionCategory(null);
      setIsTargeting(false);
      setTargetingAction(null);
    } else if (action.id === 'defend') {`;

const to = `    } else if (action.category === 'Features') {
      // Only charge economy when activation was inferred; passive/riders (null actionType) are free.
      const spendable =
        action.actionType === 'actions' ||
        action.actionType === 'bonusActions' ||
        action.actionType === 'reactions' ||
        action.actionType === 'objectInteractions'
          ? action.actionType
          : null;
      if (spendable) {
        consumeAction(activeChar.id, spendable);
      }
      addLog(
        spendable
          ? \`\${activeChar.name} uses \${action.name}.\`
          : \`\${activeChar.name} notes \${action.name} (passive / rider).\`,
        'success'
      );
      setCombatActionCategory(null);
      setIsTargeting(false);
      setTargetingAction(null);
    } else if (action.id === 'defend') {`;

if (src.includes('const spendable =')) {
  console.log('SKIP ActionPanel already patched');
} else if (!src.includes(from)) {
  console.warn('MISS ActionPanel Features block');
  process.exitCode = 1;
} else {
  fs.writeFileSync(file, src.replace(from, to));
  console.log('OK ActionPanel Features consume');
}

// tokenActionHud: allow null actionType from infer
const hud = 'src/lib/tokenActionHud.ts';
let h = fs.readFileSync(hud, 'utf8');
const hFrom = "actionType?: 'actions' | 'bonusActions' | 'reactions' | 'movement' | 'objectInteractions';";
const hTo = "actionType?: 'actions' | 'bonusActions' | 'reactions' | 'movement' | 'objectInteractions' | null;";
if (h.includes("| null;")) {
  console.log('SKIP tokenActionHud type');
} else if (h.includes(hFrom)) {
  fs.writeFileSync(hud, h.replace(hFrom, hTo));
  console.log('OK tokenActionHud actionType null');
} else {
  console.warn('MISS tokenActionHud actionType');
}

console.log('Done. Commit ActionPanel + tokenActionHud if changed.');
