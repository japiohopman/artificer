import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useGameStore } from '../../store/useGameStore';
import { GameIcon } from '../../game_icons';
import { cn } from '../../lib/utils';

export const NotificationWindow: React.FC = () => {
  const notification = useGameStore(state => state.activeNotification);
  const clearNotification = useGameStore(state => state.clearNotification);

  React.useEffect(() => {
    if (!notification) return;
    const timeout = setTimeout(() => clearNotification(notification.id), 5000);
    return () => clearTimeout(timeout);
  }, [notification?.id, clearNotification]);

  return (
    <AnimatePresence mode="wait">
      {notification && (
        <motion.div
          key={notification.id}
          initial={{ opacity: 0, y: -8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.98 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          role="status"
          aria-live="polite"
          className="flex items-start gap-2.5 rounded-lg border border-white/10 bg-stone-950/95 px-3 py-2 text-white shadow-xl backdrop-blur-md"
        >
          <span className={cn(
            'mt-0.5 shrink-0',
            notification.type === 'success' ? 'text-emerald-300' :
            notification.type === 'error' ? 'text-red-300' :
            notification.type === 'warning' ? 'text-amber-300' : 'text-cyan-300'
          )}>
            <GameIcon
              name={
                notification.type === 'success' ? 'magic_effect' :
                notification.type === 'error' ? 'shield_alert' :
                notification.type === 'warning' ? 'bell' : 'info'
              }
              size={17}
              color="currentColor"
            />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[9px] font-black uppercase tracking-[0.18em] text-dragon-gold">
              {notification.title}
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-white/80">
              {notification.message}
            </p>
          </div>
          <button
            type="button"
            onClick={() => clearNotification(notification.id)}
            aria-label="Dismiss notification"
            className="shrink-0 rounded p-1 text-white/35 transition-colors hover:bg-white/10 hover:text-white"
          >
            <GameIcon name="x" size={12} color="currentColor" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
