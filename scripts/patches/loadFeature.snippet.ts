  async loadFeature(index: string, ruleset?: '2014' | '2024'): Promise<any | null> {
    const { fetchFeatureData } = await import('./storageService');
    const data = await fetchFeatureData(index, ruleset);
    if (data) return data;

    const activeRuleset = ruleset === '2024' ? '2024' : ruleset === '2014' ? '2014' : undefined;
    const versionFolder = activeRuleset === '2024' ? '24' : activeRuleset === '2014' ? '14' : null;
    const slug = index.toLowerCase().replace(/[\s-]/g, '_');

    if (versionFolder) {
      const versioned = await this.fetchAtlasData(
        `/assets/atlas/features/json/${versionFolder}/${slug}.json`
      );
      if (versioned) return versioned;
    }

    // Legacy flat fallbacks
    const flat = await this.fetchAtlasData(`/assets/atlas/features/json/${slug}.json`);
    if (flat) return flat;
    if (activeRuleset === '2024' || !activeRuleset) {
      const withSuffix = await this.fetchAtlasData(`/assets/atlas/features/json/${slug}_2024.json`);
      if (withSuffix) return withSuffix;
    }
    return null;
  }
