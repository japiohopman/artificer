#!/usr/bin/env node
/** Viewport-safe title slot screen: sticky Create CTA + shorter cards. Idempotent. */
import fs from 'fs';

const file = 'src/components/core/TitleScreen.tsx';
let src = fs.readFileSync(file, 'utf8');

if (src.includes('always visible create CTA')) {
  console.log('SKIP TitleScreen already patched');
  process.exit(0);
}

const replacements = [
  [
    '      {/* Main cinematic wrapper */}\n      <div className="relative z-10 flex flex-col items-center max-w-6xl w-full px-8 py-4 h-full justify-between select-none overflow-y-auto scrollbar-none">',
    '      {/* Main cinematic wrapper — header + scrollable slots + sticky create CTA */}\n      <div className="relative z-10 flex flex-col items-center max-w-6xl w-full h-full max-h-full min-h-0 px-4 sm:px-8 py-3 select-none">',
  ],
  [
    'className="text-center mt-2 mb-1"',
    'className="text-center mt-1 mb-1 shrink-0 [@media(max-height:420px)]:hidden"',
  ],
  [
    'className="text-center h-14 flex flex-col justify-center my-1"',
    'className="text-center h-12 shrink-0 flex flex-col justify-center my-1 [@media(max-height:420px)]:hidden"',
  ],
  [
    '        {/* MIDDLE: 3 Vertical Character Cards (9:16 Aspect Ratio) Side-by-Side */}\n        <div className="flex flex-col md:flex-row items-center justify-center gap-6 w-full max-w-5xl my-2">',
    '        {/* MIDDLE: slots scroll if needed; cards scale to viewport so CTA stays on-screen */}\n        <div className="flex-1 min-h-0 w-full flex flex-col items-center overflow-y-auto custom-scrollbar py-2">\n        <div className="my-auto flex flex-col md:flex-row items-center justify-center gap-4 md:gap-6 w-full max-w-5xl">',
  ],
  [
    '"relative flex flex-col rounded-lg border-2 overflow-hidden cursor-pointer transition-all duration-300 w-64 md:w-72 aspect-[9/16] shadow-xl group"',
    '"relative flex flex-col rounded-lg border-2 overflow-hidden cursor-pointer transition-all duration-300 w-[min(16rem,42vw)] sm:w-[min(18rem,28vw)] h-[min(52vh,26rem)] max-h-[26rem] aspect-[9/16] shadow-xl group shrink-0"',
  ],
  [
    '        {/* BOTTOM: Action Buttons Section (Only Create New Character is placed below cards) */}\n        <div className="flex justify-center w-full max-w-sm my-4">',
    '        </div>\n\n        {/* BOTTOM: always visible create CTA (safe area) */}\n        <div className="shrink-0 flex justify-center w-full max-w-sm pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">',
  ],
  [
    'className="mt-2 mb-1 text-[8px] font-black text-stone-600 uppercase tracking-[1em] text-center"',
    'className="shrink-0 mt-1 mb-1 text-[8px] font-black text-stone-600 uppercase tracking-[1em] text-center"',
  ],
];

const missingPatterns = replacements.filter(([from]) => !src.includes(from));
if (missingPatterns.length > 0) {
  console.error(`ABORT: ${missingPatterns.length} required TitleScreen source pattern(s) were not found. No file was written.`);
  for (const [from] of missingPatterns) {
    console.error('MISS pattern:', from.slice(0, 80).replace(/\n/g, ' '));
  }
  process.exit(1);
}

for (const [from, to] of replacements) {
  src = src.split(from).join(to);
  console.log('OK', from.slice(0, 50).replace(/\n/g, ' '));
}

fs.writeFileSync(file, src);
console.log('Wrote', file);
