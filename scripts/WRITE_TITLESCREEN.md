# Title screen — Create Character always visible

## Problem
Portrait slot cards used a fixed `aspect-[9/16]` at ~18rem width (~450px+ tall). On typical laptop viewports the **Create New Character** button sat below the fold inside an `overflow-hidden` shell.

## Fix (on this branch)
1. `TitleScreen.tsx` — column layout with scrollable middle + **sticky footer CTA**; cards use `h-[min(52vh,26rem)]`.
2. `SlotStep.tsx` — shorter cards + less vertical padding (already committed).
3. `CharacterCreator.tsx` — slot step scrolls inside the stage (`apply-title-create-visible.mjs`).

## Apply locally
```powershell
git fetch origin
git checkout fix/title-create-character-visible
git pull

# If TitleScreen not yet updated on your tree, take it from this branch after the write script lands,
# or merge this PR once TitleScreen is pushed.
node scripts/apply-title-create-visible.mjs

git add -A
git commit -m "fix(ui): viewport-safe title create character CTA"
git push
```
