#!/usr/bin/env node
/** Apply CharacterCreator slot step scroll wrap (TitleScreen/SlotStep committed separately). */
import fs from 'fs';

const file = 'src/components/character/CharacterCreator.tsx';
let src = fs.readFileSync(file, 'utf8');
const from = "     case 'slot': return <SlotStep selectedSlot={selectedSlot} onSelect={setSelectedSlot} />;";
const to =
  "     case 'slot': return <div className=\"h-full min-h-0 overflow-y-auto custom-scrollbar pr-1\"><SlotStep selectedSlot={selectedSlot} onSelect={setSelectedSlot} /></div>;";
if (src.includes('overflow-y-auto custom-scrollbar pr-1\"><SlotStep')) {
  console.log('SKIP CharacterCreator already wrapped');
} else if (!src.includes(from)) {
  console.warn('MISS CharacterCreator slot case');
  process.exitCode = 1;
} else {
  fs.writeFileSync(file, src.replace(from, to));
  console.log('OK CharacterCreator slot overflow wrap');
}
