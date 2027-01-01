import { describe, expect, test } from "bun:test";
import {
  characterHasFeature,
  featureIndexEquals,
  normalizeFeatureIndex,
  inferFeatureActionType,
} from "../src/lib/featureUtils";

describe("featureUtils", () => {
  test("normalizeFeatureIndex unifies separators", () => {
    expect(normalizeFeatureIndex("sneak-attack")).toBe("sneak_attack");
    expect(normalizeFeatureIndex("Sneak Attack")).toBe("sneak_attack");
    expect(normalizeFeatureIndex("sneak_attack")).toBe("sneak_attack");
  });

  test("featureIndexEquals tolerates hyphen and underscore", () => {
    expect(featureIndexEquals("sneak-attack", "sneak_attack")).toBe(true);
    expect(featureIndexEquals("uncanny_dodge", "uncanny-dodge")).toBe(true);
    expect(featureIndexEquals("second-wind", "action-surge")).toBe(false);
  });

  test("characterHasFeature matches either form", () => {
    const features = [{ index: "sneak_attack", name: "Sneak Attack" }];
    expect(characterHasFeature(features, "sneak-attack")).toBe(true);
    expect(characterHasFeature(features, "sneak_attack")).toBe(true);
    expect(characterHasFeature(features, "cunning-action")).toBe(false);
  });

  test("inferFeatureActionType reads bonus/reaction from text", () => {
    expect(inferFeatureActionType({ name: "Cunning Action", desc: "You can take a bonus action..." })).toBe("bonusActions");
    expect(inferFeatureActionType({ name: "Uncanny Dodge", desc: ["Use your reaction to halve damage."] })).toBe("reactions");
    expect(inferFeatureActionType({ name: "Second Wind", desc: "On your turn as a bonus action..." })).toBe("bonusActions");
  });
});
