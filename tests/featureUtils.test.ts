import { describe, expect, test } from "bun:test";
import {
  characterHasFeature,
  featureIndexEquals,
  normalizeFeatureIndex,
  stripRulesetFeatureSuffix,
  inferFeatureActionType,
} from "../src/lib/featureUtils";

describe("featureUtils", () => {
  test("normalizeFeatureIndex unifies separators", () => {
    expect(normalizeFeatureIndex("sneak-attack")).toBe("sneak_attack");
    expect(normalizeFeatureIndex("Sneak Attack")).toBe("sneak_attack");
    expect(normalizeFeatureIndex("sneak_attack")).toBe("sneak_attack");
  });

  test("stripRulesetFeatureSuffix removes trailing _2024", () => {
    expect(stripRulesetFeatureSuffix("second_wind_2024")).toBe("second_wind");
    expect(stripRulesetFeatureSuffix("sneak-attack")).toBe("sneak_attack");
  });

  test("featureIndexEquals tolerates hyphen, underscore, and _2024", () => {
    expect(featureIndexEquals("sneak-attack", "sneak_attack")).toBe(true);
    expect(featureIndexEquals("second_wind_2024", "second_wind")).toBe(true);
    expect(featureIndexEquals("second-wind", "second_wind_2024")).toBe(true);
    expect(featureIndexEquals("second-wind", "action-surge")).toBe(false);
  });

  test("characterHasFeature matches either form", () => {
    const features = [{ index: "sneak_attack", name: "Sneak Attack" }];
    expect(characterHasFeature(features, "sneak-attack")).toBe(true);
    expect(characterHasFeature(features, "sneak_attack")).toBe(true);
    expect(characterHasFeature(features, "cunning-action")).toBe(false);
  });

  test("inferFeatureActionType uses activation wording; passive returns null", () => {
    expect(
      inferFeatureActionType({ name: "Cunning Action", desc: "You can take a bonus action to Dash." })
    ).toBe("bonusActions");
    expect(
      inferFeatureActionType({ name: "Uncanny Dodge", desc: ["Use your reaction to halve damage."] })
    ).toBe("reactions");
    expect(
      inferFeatureActionType({
        name: "Devious Strikes",
        desc: "A Dazed target cannot take a bonus action.",
      })
    ).toBe(null);
    expect(
      inferFeatureActionType({
        name: "Sneak Attack",
        desc: "Once per turn, you can deal extra damage when you hit.",
      })
    ).toBe(null);
  });
});
