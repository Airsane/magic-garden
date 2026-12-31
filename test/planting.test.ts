import { describe, expect, it } from "vitest";
import { needsTrial, orderByProfit, planByProfit, profitRate, type ProfitContext } from "../src/game/planting";

const ctx = (times: Record<string, number>, growing: string[] = []): ProfitContext => ({
  players: 1,
  growing: new Set(growing),
  timesOf: (sp) => ({ grow: times[sp] ?? null, regrow: times[sp] ?? null }),
});

describe("profitRate", () => {
  it("subtracts the seed for single-harvest plants (size 75)", () => {
    expect(profitRate("Carrot", ctx({ Carrot: 3600 }))).toBe(30); // 20 × 2 − 10
  });
  it("ignores the seed and counts all crops for multi-harvest plants", () => {
    expect(profitRate("Squash", ctx({ Squash: 3600 }))).toBe(36750); // 3 × 7000 × 1.75
  });
  it("is null without a time or a catalog entry", () => {
    expect(profitRate("Carrot", ctx({}))).toBeNull();
    expect(profitRate("Nope", ctx({ Nope: 60 }))).toBeNull();
  });
});

describe("orderByProfit", () => {
  it("puts known profit first, then unknown, losing, unknown multi and unknown species", () => {
    expect(orderByProfit(["Nope", "Apple", "Cattail", "Beet", "Carrot", "Aloe"], ctx({ Carrot: 60, Aloe: 60, Cattail: 60 })))
      .toEqual(["Aloe", "Carrot", "Beet", "Cattail", "Apple", "Nope"]);
  });
});

describe("needsTrial", () => {
  it("only for profitable single plants with unknown time that are not growing", () => {
    expect(needsTrial("Beet", ctx({}))).toBe(true);
    expect(needsTrial("Beet", ctx({ Beet: 60 }))).toBe(false);
    expect(needsTrial("Beet", ctx({}, ["Beet"]))).toBe(false);
    expect(needsTrial("Cattail", ctx({}))).toBe(false);
    expect(needsTrial("Apple", ctx({}))).toBe(false);
  });
});

describe("planByProfit", () => {
  const species = (p: { sp: string }[]) => p.map((x) => x.sp);
  it("plants one trial piece, then the best seeds", () => {
    const plan = planByProfit([1, 2, 3, 4], { Carrot: 5, Aloe: 2, Beet: 5 }, 0, ["Carrot", "Aloe", "Beet"], ctx({ Carrot: 60, Aloe: 60 }));
    expect(species(plan)).toEqual(["Beet", "Aloe", "Aloe", "Carrot"]);
    expect(plan.map((p) => p.tile)).toEqual([1, 2, 3, 4]);
  });
  it("still fills the garden when no time is known", () => {
    expect(species(planByProfit([1, 2, 3], { Carrot: 3 }, 0, ["Carrot"], ctx({})))).toEqual(["Carrot", "Carrot", "Carrot"]);
  });
  it("keeps the seed reserve, also for trials", () => {
    expect(species(planByProfit([1, 2, 3], { Carrot: 3, Beet: 2 }, 2, ["Carrot", "Beet"], ctx({ Carrot: 60 })))).toEqual(["Carrot"]);
  });
});
