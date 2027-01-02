#!/usr/bin/env node
/** Force Create New Character into a fixed bottom bar. Idempotent. */
import fs from 'fs';

const file = 'src/components/core/TitleScreen.tsx';
let src = fs.readFileSync(file, 'utf8');

if (src.includes('FIXED create bar') || src.includes('z-[95]')) {
  console.log('SKIP already has fixed create bar');
  process.exit(0);
}

// Prefer current sticky footer block; fall back to original main wording
const bottoms = [
  `        {/* BOTTOM: always visible create CTA (safe area) */}
        <div className="shrink-0 flex justify-center w-full max-w-sm pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {/* Create New Character Button */}
          <button
            onClick={handleNewGame}
            className="w-full group relative overflow-hidden bg-[#0d0a08] hover:bg-stone-900 py-3 px-6 rounded-md border border-amber-600/30 hover:border-amber-500/60 transition-all duration-200 active:scale-95 text-center shadow-lg"
          >
            <div className="absolute inset-x-0 bottom-0 h-[1px] bg-gradient-to-r from-transparent via-amber-500/40 to-transparent scale-x-0 group-hover:scale-x-100 transition-transform duration-300" />
            <div className="relative flex items-center justify-center gap-2 text-stone-300 group-hover:text-amber-400 transition-colors">
              <GameIcon name="plus" size={12} color="currentColor" />
              <span className="text-[11px] font-header font-black uppercase tracking-[0.25em]">Create New Character</span>
            </div>
          </button>
        </div>

        {/* FOOTER: Version Info */}
        <div className="shrink-0 mt-1 mb-1 text-[8px] font-black text-stone-600 uppercase tracking-[1em] text-center">
          Version 3.0.0 // Prime Protocol
        </div>
      </div>`,
  `        {/* BOTTOM: Action Buttons Section (Only Create New Character is placed below cards) */}
        <div className="flex justify-center w-full max-w-sm my-4">
          {/* Create New Character Button */}
          <button
            onClick={handleNewGame}
            className="w-full group relative overflow-hidden bg-[#0d0a08] hover:bg-stone-900 py-3 px-6 rounded-md border border-amber-600/30 hover:border-amber-500/60 transition-all duration-200 active:scale-95 text-center shadow-lg"
          >
            <div className="absolute inset-x-0 bottom-0 h-[1px] bg-gradient-to-r from-transparent via-amber-500/40 to-transparent scale-x-0 group-hover:scale-x-100 transition-transform duration-300" />
            <div className="relative flex items-center justify-center gap-2 text-stone-300 group-hover:text-amber-400 transition-colors">
              <GameIcon name="plus" size={12} color="currentColor" />
              <span className="text-[11px] font-header font-black uppercase tracking-[0.25em]">Create New Character</span>
            </div>
          </button>
        </div>

        {/* FOOTER: Version Info */}
        <div className="mt-2 mb-1 text-[8px] font-black text-stone-600 uppercase tracking-[1em] text-center">
          Version 3.0.0 // Prime Protocol
        </div>
      </div>`,
];

const replacement = `        {/* FOOTER: Version Info (above fixed bar) */}
        <div className="shrink-0 mb-1 text-[8px] font-black text-stone-600 uppercase tracking-[1em] text-center">
          Version 3.0.0 // Prime Protocol
        </div>
      </div>

      {/* FIXED create bar — always reachable, independent of card height */}
      <div className="fixed bottom-0 inset-x-0 z-[95] pointer-events-none">
        <div className="mx-auto max-w-md px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 pointer-events-auto">
          <div className="rounded-lg border border-amber-500/40 bg-[#0d0a08]/95 backdrop-blur-md shadow-[0_-8px_32px_rgba(0,0,0,0.65)] p-2">
            <button
              type="button"
              onClick={handleNewGame}
              className="w-full group relative overflow-hidden bg-amber-600/15 hover:bg-amber-600/25 py-3.5 px-6 rounded-md border border-amber-500/50 hover:border-amber-400 transition-all duration-200 active:scale-[0.98] text-center"
            >
              <div className="relative flex items-center justify-center gap-2 text-amber-300 group-hover:text-amber-200 transition-colors">
                <GameIcon name="plus" size={14} color="currentColor" />
                <span className="text-[12px] font-header font-black uppercase tracking-[0.25em]">Create New Character</span>
              </div>
            </button>
            <p className="mt-1.5 text-center text-[9px] text-stone-500 uppercase tracking-widest">
              Or click an empty slot above
            </p>
          </div>
        </div>
      </div>`;

let replaced = false;
for (const from of bottoms) {
  if (src.includes(from)) {
    src = src.replace(from, replacement);
    replaced = true;
    console.log('OK replaced bottom CTA block');
    break;
  }
}
if (!replaced) {
  console.error('MISS bottom CTA block — TitleScreen layout may have drifted');
  process.exit(1);
}

// Shrink cards: drop aspect-ratio so height cannot explode
const cardPatterns = [
  [
    '"relative flex flex-col rounded-lg border-2 overflow-hidden cursor-pointer transition-all duration-300 w-[min(16rem,42vw)] sm:w-[min(18rem,28vw)] h-[min(52vh,26rem)] max-h-[26rem] aspect-[9/16] shadow-xl group shrink-0"',
    '"relative flex flex-col rounded-lg border-2 overflow-hidden cursor-pointer transition-all duration-300 w-[min(14rem,40vw)] sm:w-52 h-[min(40vh,20rem)] max-h-80 shadow-xl group shrink-0"',
  ],
  [
    '"relative flex flex-col rounded-lg border-2 overflow-hidden cursor-pointer transition-all duration-300 w-64 md:w-72 aspect-[9/16] shadow-xl group"',
    '"relative flex flex-col rounded-lg border-2 overflow-hidden cursor-pointer transition-all duration-300 w-[min(14rem,40vw)] sm:w-52 h-[min(40vh,20rem)] max-h-80 shadow-xl group shrink-0"',
  ],
];
for (const [from, to] of cardPatterns) {
  if (src.includes(from)) {
    src = src.replace(from, to);
    console.log('OK card size');
    break;
  }
}

src = src.replace(
  'className="text-center mt-2 mb-1"',
  'className="text-center mt-1 mb-1 shrink-0 [@media(max-height:420px)]:hidden"'
);
src = src.replace(
  'className="text-center h-14 flex flex-col justify-center my-1"',
  'className="text-center h-12 shrink-0 flex flex-col justify-center my-1 [@media(max-height:420px)]:hidden"'
);
src = src.replace(
  'className="relative z-10 flex flex-col items-center max-w-6xl w-full h-full max-h-full px-4 sm:px-8 py-3 select-none"',
  'className="relative z-10 flex flex-col items-center max-w-6xl w-full h-full max-h-full min-h-0 px-4 sm:px-8 pt-3 pb-28 select-none"'
);
src = src.replace(
  'className="relative z-10 flex flex-col items-center max-w-6xl w-full px-8 py-4 h-full justify-between select-none overflow-y-auto scrollbar-none"',
  'className="relative z-10 flex flex-col items-center max-w-6xl w-full h-full max-h-full min-h-0 px-4 sm:px-8 pt-3 pb-28 select-none overflow-y-auto scrollbar-none"'
);

fs.writeFileSync(file, src);
console.log('Wrote', file);
console.log('Hard refresh the app (Ctrl+Shift+R) after commit.');
