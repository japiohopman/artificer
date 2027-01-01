export async function fetchFeatureData(index: string, ruleset?: '2014' | '2024'): Promise<any> {
  if (!index) return null;

  const activeRuleset = getActiveRulesetContext(ruleset);
  const versionFolder = activeRuleset === '2024' ? '24' : '14';
  const cleanIndex = index.toLowerCase().replace(/[\s-]/g, '_');
  const hyphenIndex = index.toLowerCase().replace(/[\s_]/g, '-');

  // Prefer versioned paths; keep flat + _2024 suffix as temporary fallbacks
  // so migration can land without breaking live lookups.
  const candidatePaths: string[] = [
    `/assets/atlas/features/json/${versionFolder}/${cleanIndex}.json`,
    `/assets/atlas/features/json/${versionFolder}/${hyphenIndex}.json`,
  ];

  if (activeRuleset === '2024') {
    candidatePaths.push(
      `/assets/atlas/features/json/${cleanIndex}_2024.json`,
      `/assets/atlas/features/json/${hyphenIndex}_2024.json`,
    );
  }

  // Legacy flat layout (pre-migration)
  candidatePaths.push(
    `/assets/atlas/features/json/${cleanIndex}.json`,
    `/assets/atlas/features/json/${hyphenIndex}.json`,
    `/assets/atlas/features/${cleanIndex}.json`,
  );

  // Node CLI local filesystem fallback
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');
      const pathModule = await import('path');
      for (const candidate of candidatePaths) {
        const fullFsPath = pathModule.resolve(process.cwd(), `public${candidate}`);
        if (fs.existsSync(fullFsPath)) {
          const data = JSON.parse(fs.readFileSync(fullFsPath, 'utf8'));
          const actualRuleset: '2014' | '2024' =
            candidate.includes('/24/') || candidate.includes('_2024') ? '2024' : '2014';
          if (activeRuleset === '2024' && actualRuleset !== '2024') continue;
          return { ...data, rulesetContext: actualRuleset };
        }
      }
    } catch (e) {}
  }

  // Browser: local asset fetch first
  for (const path of candidatePaths) {
    try {
      const res = await fetch(path);
      if (res.ok) {
        const data = await safeJson(res);
        if (data) {
          const actualRuleset: '2014' | '2024' =
            path.includes('/24/') || path.includes('_2024') ? '2024' : '2014';
          if (activeRuleset === '2024' && actualRuleset !== '2024') continue;
          return { ...data, rulesetContext: actualRuleset };
        }
      }
    } catch (e) {}
  }

  // GitHub proxy fallback (versioned first)
  const remoteCandidates = [
    `public/assets/atlas/features/json/${versionFolder}/${cleanIndex}.json`,
    `public/assets/atlas/features/json/${cleanIndex}.json`,
  ];
  for (const remote of remoteCandidates) {
    try {
      const githubUrl = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${remote}?t=${Date.now()}`;
      const res = await fetch(`/api/raw?url=${encodeURIComponent(githubUrl)}`);
      const data = await safeJson(res);
      if (data) {
        const actualRuleset: '2014' | '2024' =
          remote.includes('/24/') || remote.includes('_2024') ? '2024' : '2014';
        if (activeRuleset === '2024' && actualRuleset !== '2024') continue;
        return { ...data, rulesetContext: actualRuleset };
      }
    } catch (e) {}
  }

  return null;
}
