#!/usr/bin/env node
/** Passive / rider features in ActionPanel: not activatable; Sneak Attack labeled On hit. */
import fs from 'fs';

const file = 'src/components/hud/game/ActionPanel.tsx';
let src = fs.readFileSync(file, 'utf8');

if (src.includes('isFeaturePassive')) {
  console.log('SKIP already applied');
  process.exit(0);
}

const fromHandler = `    } else if (action.category === 'Features') {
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

const toHandler = `    } else if (action.category === 'Features') {
      // Only charge economy when activation was inferred; passive/riders (null actionType) are free.
      const spendable =
        action.actionType === 'actions' ||
        action.actionType === 'bonusActions' ||
        action.actionType === 'reactions' ||
        action.actionType === 'objectInteractions'
          ? action.actionType
          : null;
      if (!spendable) {
        // Passive traits and attack riders are informational only in this panel.
        addLog(
          \`\${action.name} is passive / applies with your attack — it is not activated here.\`,
          'info'
        );
        return;
      }
      consumeAction(activeChar.id, spendable);
      addLog(\`\${activeChar.name} uses \${action.name}.\`, 'success');
      setCombatActionCategory(null);
      setIsTargeting(false);
      setTargetingAction(null);
    } else if (action.id === 'defend') {`;

if (!src.includes(fromHandler)) {
  console.error('MISS Features handler block');
  process.exit(1);
}
src = src.replace(fromHandler, toHandler);
console.log('OK Features handler');

const fromMap = `              {displayedActions.map(action => {
                const isActive = targetingAction?.id === action.id;
                const hasNoActionResource = Boolean(
                  action.actionType &&
                  activeChar.actionEconomy &&
                  typeof activeChar.actionEconomy[action.actionType]?.current === 'number' &&
                  activeChar.actionEconomy[action.actionType].current <= 0
                );
                const spellSlots = action.category === 'Spells' && action.data?.level > 0
                  ? activeChar.spellSlots?.[String(action.data.level)]
                  : null;
                const hasNoSpellSlot = Boolean(action.category === 'Spells' && action.data?.level > 0 && (!spellSlots || spellSlots.current <= 0));
                const isUnavailable = hasNoActionResource || hasNoSpellSlot;
                return (
                  <motion.button
                    key={action.id}
                    whileHover={!isUnavailable ? { y: -1 } : undefined}
                    whileTap={!isUnavailable ? { scale: 0.98 } : undefined}
                    disabled={isUnavailable}
                    onClick={() => handleActionClick(action)}
                    className={cn(
                      "min-w-[150px] max-w-[260px] flex-1 flex items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors",
                      isUnavailable
                        ? "cursor-not-allowed border-white/5 bg-black/30 text-white/25"
                        : isActive
                          ? "border-dragon-gold bg-dragon-gold/10 text-dragon-gold"
                          : "border-white/10 bg-white/[0.04] text-white/85 hover:border-white/25 hover:bg-white/[0.08]"
                    )}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/30">
                      <GameIcon name={action.icon} size={16} color="currentColor" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10px] font-black uppercase tracking-wider">{action.name}</span>
                      <span className="mt-0.5 block truncate text-[8px] text-white/40">{action.description}</span>
                    </span>
                  </motion.button>
                );
              })}`;

const toMap = `              {displayedActions.map(action => {
                const isActive = targetingAction?.id === action.id;
                const isFeaturePassive = action.category === 'Features' && action.actionType == null;
                const isFeatureMovementUnavailable = action.category === 'Features' && action.actionType === 'movement';
                const isFeatureNonActivatable = isFeaturePassive || isFeatureMovementUnavailable;
                const featureIndex = String(action.data?.index || action.id || '').toLowerCase();
                const isAttackRider =
                  isFeaturePassive &&
                  (featureIndex.includes('sneak_attack') || featureIndex.includes('sneak-attack'));
                const hasNoActionResource = Boolean(
                  action.actionType &&
                  activeChar.actionEconomy &&
                  typeof activeChar.actionEconomy[action.actionType]?.current === 'number' &&
                  activeChar.actionEconomy[action.actionType].current <= 0
                );
                const spellSlots = action.category === 'Spells' && action.data?.level > 0
                  ? activeChar.spellSlots?.[String(action.data.level)]
                  : null;
                const hasNoSpellSlot = Boolean(action.category === 'Spells' && action.data?.level > 0 && (!spellSlots || spellSlots.current <= 0));
                const isUnavailable = hasNoActionResource || hasNoSpellSlot || isFeatureNonActivatable;
                const economyLabel = isAttackRider
                  ? 'On hit · once / turn'
                  : isFeaturePassive
                    ? 'Passive'
                    : isFeatureMovementUnavailable
                      ? 'Movement'
                      : action.actionType === 'bonusActions'
                      ? 'Bonus action'
                      : action.actionType === 'reactions'
                        ? 'Reaction'
                        : action.actionType === 'actions'
                          ? 'Action'
                          : action.description;
                return (
                  <motion.button
                    key={action.id}
                    whileHover={!isUnavailable ? { y: -1 } : undefined}
                    whileTap={!isUnavailable ? { scale: 0.98 } : undefined}
                    disabled={isUnavailable}
                    onClick={() => handleActionClick(action)}
                    title={isFeatureNonActivatable ? action.description : undefined}
                    className={cn(
                      "min-w-[150px] max-w-[260px] flex-1 flex items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors",
                      isFeatureNonActivatable
                        ? "cursor-default border-white/5 bg-black/25 text-white/55"
                        : isUnavailable
                          ? "cursor-not-allowed border-white/5 bg-black/30 text-white/25"
                          : isActive
                            ? "border-dragon-gold bg-dragon-gold/10 text-dragon-gold"
                            : "border-white/10 bg-white/[0.04] text-white/85 hover:border-white/25 hover:bg-white/[0.08]"
                    )}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/30">
                      <GameIcon name={action.icon} size={16} color="currentColor" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10px] font-black uppercase tracking-wider">{action.name}</span>
                      <span className="mt-0.5 block truncate text-[8px] text-white/40">{economyLabel}</span>
                    </span>
                  </motion.button>
                );
              })}`;

if (!src.includes(fromMap)) {
  console.error('MISS displayedActions map block');
  process.exit(1);
}
src = src.replace(fromMap, toMap);
fs.writeFileSync(file, src);
console.log('OK ActionPanel passive Features UI');
