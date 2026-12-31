import { describe, expect, it } from "vitest";
import { investments, needsTrial, orderByProfit, planByProfit, profitRate, type ProfitContext } from "../src/game/planting";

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
  it("counts all crops of a patch", () => {
    expect(profitRate("Snowdrop", ctx({ Snowdrop: 3600 }))).toBe(5 * 356 - 300); // 250 × 1,425 = 356
  });
  it("is limited by how fast the garden can be tended", () => {
    const pace = { tiles: 100, actionSec: 0.5, waitSec: 5 };
    // 100 políček × (sklizeň + sázení) × 0,5 s = 100 s
    expect(profitRate("Carrot", { ...ctx({ Carrot: 4 }), pace })).toBe(1080);
    expect(profitRate("Carrot", { ...ctx({ Carrot: 3595 }), pace })).toBe(30);
    // 3 plody × 100 × 0,5 s = 150 s, nic se nesází
    expect(profitRate("Squash", { ...ctx({ Squash: 60 }), pace })).toBe(36750 * 24);
  });
});

describe("orderByProfit", () => {
  it("puts known profit first, then unknown, unknown multi and unknown species", () => {
    expect(orderByProfit(["Nope", "Apple", "Beet", "Carrot", "Aloe"], ctx({ Carrot: 60, Aloe: 60 })))
      .toEqual(["Aloe", "Carrot", "Beet", "Apple", "Nope"]);
  });
});

describe("needsTrial", () => {
  it("only for profitable single plants with unknown time that are not growing", () => {
    expect(needsTrial("Beet", ctx({}))).toBe(true);
    expect(needsTrial("Beet", ctx({ Beet: 60 }))).toBe(false);
    expect(needsTrial("Beet", ctx({}, ["Beet"]))).toBe(false);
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

describe("investments", () => {
  const times = { ...ctx({}), timesOf: (sp: string) => ({ grow: sp === "Pear" ? 7200 : 3600, regrow: 3600 }) };
  it("lists affordable multi-harvest plants, best first, with payback", () => {
    const list = investments(6000, times);
    expect(list[0]!.species).toBe("Pear"); // 7 × 3000 × 1,5 = 31500 / h
    expect(list[0]).toMatchObject({ price: 6000, rate: 31500 });
    expect(list[0]!.paybackHours).toBeCloseTo(2 + 6000 / 31500);
    expect(list.every((x) => x.price <= 6000)).toBe(true);
    expect(list.map((x) => x.species)).not.toContain("Carrot");
  });
  it("lists everything when coins are unknown and nothing without times", () => {
    expect(investments(null, times).length).toBeGreaterThan(investments(6000, times).length);
    expect(investments(null, ctx({}))).toEqual([]);
  });
});
