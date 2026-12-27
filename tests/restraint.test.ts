import { describe, expect, it } from "vitest";
import { compareRestraints, restraintOf } from "../wasm/lib/restraint";

const tomas = restraintOf({ hasNonCompete: true, restraintMonths: 12, restraintTerritories: ["Australia", "United States", "United Kingdom"], restraintActivity: "competing AI agent platforms" })!;
const priya = restraintOf({ hasNonCompete: true, restraintMonths: 6, restraintTerritories: ["Australia", "New Zealand"], restraintActivity: "agent orchestration software" })!;

describe("a restraint", () => {
  it("is null without a non-compete, and reads territories however they were stored", () => {
    expect(restraintOf({ hasNonCompete: false, restraintMonths: 12 })).toBeNull();
    expect(restraintOf({ hasNonCompete: true, restraintTerritories: "Australia | New Zealand" })!.territories).toEqual(["Australia", "New Zealand"]);
    expect(restraintOf({ hasNonCompete: true, restraintMonths: "" })!.months).toBeUndefined();
  });

  it("compares by duration and by place, saying which and why", () => {
    const c = compareRestraints(tomas, priya, ["Tomas", "Priya"]);
    expect(c).toMatchObject({ longer: "first", monthsDifference: 6, wider: "first", onlyFirst: ["United States", "United Kingdom"], onlySecond: ["New Zealand"], shared: ["Australia"] });
    expect(c.reasons).toEqual([
      "Tomas's runs longer: 12 months against 6.",
      "Only Tomas's covers United States, United Kingdom.",
      "Only Priya's covers New Zealand.",
    ]);
  });

  it("matches places regardless of case and a leading 'the'", () => {
    const a = restraintOf({ hasNonCompete: true, restraintMonths: 6, restraintTerritories: ["the United States"] })!;
    const b = restraintOf({ hasNonCompete: true, restraintMonths: 6, restraintTerritories: ["united states"] })!;
    expect(compareRestraints(a, b)).toMatchObject({ longer: "same", wider: "same", onlyFirst: [], onlySecond: [] });
  });

  it("says when a duration is missing rather than guessing", () => {
    const open = restraintOf({ hasNonCompete: true, restraintTerritories: ["Australia"] })!;
    const c = compareRestraints(open, priya, ["Dana", "Priya"]);
    expect(c.longer).toBe("unknown");
    expect(c.reasons[0]).toBe("Dana's does not say how long it runs, so their durations cannot be compared.");
  });
});
