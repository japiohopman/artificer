#!/usr/bin/env node
/** CI fixes for PR #446: HUD test index + ActionPanel consumeAction narrowing. */
import fs from 'fs';

function replaceOnce(file, from, to, label) {
  const src = fs.readFileSync(file, 'utf8');
  if (src.includes(to) && !src.includes(from)) {
    console.log('SKIP', file, label);
    return;
  }
  if (!src.includes(from)) {
    console.warn('MISS', file, label);
    return;
  }
  fs.writeFileSync(file, src.split(from).join(to));
  console.log('OK', file, label);
}

replaceOnce(
  'tests/combat_hud_layout.test.ts',
  "expect(source).toContain('activeTurnActor.isAlly ? [RADIAL_ACTIONS[5]] : []');",
  "expect(source).toContain('activeTurnActor.isAlly ? [RADIAL_ACTIONS[6]] : []');",
  'End Turn index'
);

replaceOnce(
  'src/components/hud/game/ActionPanel.tsx',
  `    } else if (action.category === 'Features') {
      // Features without a dedicated combat resolver still consume the inferred economy slot and log.
      if (action.actionType) {
        consumeAction(activeChar.id, action.actionType);
      }
      addLog(\`\${activeChar.name} uses \${action.name}.\`, 'success');
      setCombatActionCategory(null);
      setIsTargeting(false);
      setTargetingAction(null);
    } else if (action.id === 'defend') {`,
  `    } else if (action.category === 'Features') {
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
    } else if (action.id === 'defend') {`,
  'Features consume narrow'
);

console.log('Done. Commit ActionPanel + combat_hud_layout.test.ts');
