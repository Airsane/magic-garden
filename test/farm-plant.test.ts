import { beforeEach, describe, expect, it, vi } from "vitest";

// env.ts čte `window` (okno stránky) už při načtení
vi.hoisted(() => { (globalThis as Record<string, unknown>).window ??= globalThis; });

vi.mock("../src/net/commands", () => ({ cmdPlant: vi.fn(() => true), cmdBuySeed: vi.fn(() => true) }));
vi.mock("../src/game/reader", async (orig) => ({ ...(await orig<object>()), readGame: vi.fn(async () => ({ tiles: {}, seeds: {} })) }));
vi.mock("../src/util/misc", async (orig) => ({ ...(await orig<object>()), sleep: vi.fn(async () => {}) }));

const { S } = await import("../src/config");
const { doPlant, plantCandidates } = await import("../src/farm/plant");
const { ownedDirtTiles } = await import("../src/game/reader");
const { doBuy } = await import("../src/farm/buy");
const { cmdBuySeed, cmdPlant } = await import("../src/net/commands");
const { observeGrowTimes, resetGrowTimes } = await import("../src/game/growtimes");

const learn = (species: string, sec: number) =>
  observeGrowTimes({ 0: { objectType: "plant", species, slots: [{ species, startTime: 1000, endTime: 1000 + sec * 1000 }] } });
const snapshot = (o: object) => ({ tiles: {}, owned: [0, 1, 2], players: 1, coins: 1e6, seeds: {}, seedOffers: [], ...o }) as never;

describe("plantCandidates", () => {
  const seeds = { Apple: 2, Carrot: 2, Strawberry: 2, Nope: 2, PineTree: 2 };
  beforeEach(() => { S.plantOrder = []; S.plantDisabled = []; S.plantSkipMulti = false; });
  it("allows everything by default", () => {
    expect(plantCandidates(seeds)).toEqual(["Apple", "Carrot", "Strawberry", "Nope", "PineTree"]);
  });
  it("skips multi-harvest and unknown plants when asked", () => {
    S.plantSkipMulti = true;
    expect(plantCandidates(seeds)).toEqual(["Carrot", "PineTree"]);
  });
});

describe("by profit, end to end", () => {
  beforeEach(() => {
    vi.clearAllMocks(); resetGrowTimes();
    Object.assign(S, { plantOrder: ["Carrot", "Squash", "Aloe"], plantDisabled: [], plantSkipMulti: true, plantMode: "profit", seedReserve: 0, buyBest: true, buyBestCount: 1, buyTarget: 10 });
    learn("Carrot", 60); learn("Aloe", 60); learn("Squash", 60);
  });
  it("plants the most profitable seeds and skips multi-harvest ones", async () => {
    await doPlant(snapshot({ seeds: { Carrot: 5, Squash: 5, Aloe: 2 } }), true);
    expect(vi.mocked(cmdPlant).mock.calls).toEqual([[0, "Aloe"], [1, "Aloe"], [2, "Carrot"]]);
  });
  it("buys only the best seed, or everything with the option off", async () => {
    const game = snapshot({ seedOffers: ["Carrot", "Aloe", "Squash"].map((species) => ({ species, remaining: 3 })) });
    await doBuy(game, true);
    expect(vi.mocked(cmdBuySeed).mock.calls).toEqual([["Aloe", 3]]);
    vi.mocked(cmdBuySeed).mockClear();
    S.buyBest = false;
    await doBuy(game, true);
    expect(vi.mocked(cmdBuySeed).mock.calls).toEqual([["Carrot", 3], ["Aloe", 3]]);
  });
  it("buys a trial piece only for species that may be planted", async () => {
    const game = snapshot({ seedOffers: [{ species: "Beet", remaining: 3 }] });
    await doBuy(game, true);
    expect(vi.mocked(cmdBuySeed).mock.calls).toEqual([["Beet", 1]]);
    vi.mocked(cmdBuySeed).mockClear();
    S.plantDisabled = ["Beet"];
    await doBuy(game, true);
    expect(cmdBuySeed).not.toHaveBeenCalled();
  });
});

describe("planting in rows, end to end", () => {
  // zahrada 2 × (5+5) políček na mapě široké 50, začíná na x = 10, y = 3, ulička na x = 15
  const map = { cols: 50, globalTileIdxToDirtTile: {} as Record<string, { userSlotIdx: number; dirtTileIdx: number }> };
  for (let i = 0; i < 20; i++) {
    const x = i % 10;
    map.globalTileIdxToDirtTile[(3 + Math.floor(i / 10)) * 50 + 10 + x + (x >= 5 ? 1 : 0)] = { userSlotIdx: 2, dirtTileIdx: i };
  }
  const dirt = ownedDirtTiles(map, 2);
  const rowsPlanted = () => {
    const at = new Map(vi.mocked(cmdPlant).mock.calls);
    return [0, 5, 10, 15].map((s) => [0, 1, 2, 3, 4].map((i) => at.get(s + i)?.[0] ?? ".").join(""));
  };
  beforeEach(() => {
    vi.clearAllMocks(); resetGrowTimes();
    Object.assign(S, { plantOrder: ["Carrot", "Beet", "Aloe"], plantDisabled: [], plantSkipMulti: false, plantRows: true, seedReserve: 0, maxPerCycle: 40 });
    learn("Carrot", 60); learn("Aloe", 60); learn("Beet", 600);
  });
  const seeds = { Carrot: 10, Aloe: 5, Beet: 5 };
  it("reads tile positions from the map", () => {
    expect(dirt.positions?.get(0)).toEqual({ x: 10, y: 3 });
    expect(dirt.positions?.get(15)).toEqual({ x: 16, y: 4 });
  });
  it("fills rows by profit", async () => {
    S.plantMode = "profit";
    await doPlant(snapshot({ ...dirt, seeds }), true);
    expect(rowsPlanted()).toEqual(["AAAAA", "BBBBB", "CCCCC", "CCCCC"]);
  });
  it("rotates species by row, not by tile", async () => {
    S.plantMode = "rotate";
    await doPlant(snapshot({ ...dirt, seeds }), true);
    for (const r of rowsPlanted()) expect(r).toMatch(/^(A{5}|B{5}|C{5})$/);
  });
  it("falls back to tile order without the map width", async () => {
    S.plantMode = "priority";
    await doPlant(snapshot({ ...dirt, positions: null, seeds: { Carrot: 2 } }), true);
    expect(vi.mocked(cmdPlant).mock.calls).toEqual([[0, "Carrot"], [1, "Carrot"]]);
  });
});
