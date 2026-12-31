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
    vi.clearAllMocks();
    Object.assign(S, { plantOrder: ["Carrot", "Squash", "Aloe"], plantDisabled: [], plantSkipMulti: true, plantMode: "profit", seedReserve: 0, buyBest: true, buyBestCount: 1, buyTarget: 10 });
  });
  it("plants the most profitable seeds and skips multi-harvest ones", async () => {
    await doPlant(snapshot({ seeds: { Carrot: 5, Squash: 5, Aloe: 2 } }), true);
    expect(vi.mocked(cmdPlant).mock.calls).toEqual([[0, "Aloe"], [1, "Aloe"], [2, "Carrot"]]);
  });
  it("buys only the best seed, or everything with the option off", async () => {
    const game = snapshot({ seedOffers: ["Carrot", "Aloe", "Squash"].map((species) => ({ species, remaining: 3, shop: "seed" })) });
    await doBuy(game, true);
    expect(vi.mocked(cmdBuySeed).mock.calls).toEqual([["Aloe", 3, "seed"]]);
    vi.mocked(cmdBuySeed).mockClear();
    S.buyBest = false;
    await doBuy(game, true);
    expect(vi.mocked(cmdBuySeed).mock.calls).toEqual([["Carrot", 3, "seed"], ["Aloe", 3, "seed"]]);
  });
  it("does not buy seeds that grow too long, unless allowed", async () => {
    const game = snapshot({ coins: 1e9, seedOffers: [{ species: "Bamboo", remaining: 3, shop: "seed" }] });
    S.buyMaxGrowH = 6;
    await doBuy(game, true);
    expect(cmdBuySeed).not.toHaveBeenCalled();
    S.buyMaxGrowH = 0;
    await doBuy(game, true);
    expect(vi.mocked(cmdBuySeed).mock.calls).toEqual([["Bamboo", 3, "seed"]]);
  });
});

describe("planting in columns, end to end", () => {
  // zahrada 4 sloupce × 5 políček na mapě široké 50, začíná na x = 10, y = 3, ulička na x = 12
  const map = { cols: 50, globalTileIdxToDirtTile: {} as Record<string, { userSlotIdx: number; dirtTileIdx: number }> };
  for (let i = 0; i < 20; i++) {
    const x = i % 4;
    map.globalTileIdxToDirtTile[(3 + Math.floor(i / 4)) * 50 + 10 + x + (x >= 2 ? 1 : 0)] = { userSlotIdx: 2, dirtTileIdx: i };
  }
  const dirt = ownedDirtTiles(map, 2);
  const columnsPlanted = () => {
    const at = new Map(vi.mocked(cmdPlant).mock.calls);
    return [0, 1, 2, 3].map((x) => [0, 1, 2, 3, 4].map((y) => at.get(y * 4 + x)?.[0] ?? ".").join(""));
  };
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(S, { plantOrder: ["Carrot", "Beet", "Aloe"], plantDisabled: [], plantSkipMulti: false, treeColumn: false, plantRows: true, seedReserve: 0, maxPerCycle: 40 });
  });
  const seeds = { Carrot: 10, Aloe: 5, Beet: 5 };
  it("reads tile positions from the map", () => {
    expect(dirt.positions?.get(0)).toEqual({ x: 10, y: 3 });
    expect(dirt.positions?.get(6)).toEqual({ x: 13, y: 4 });
  });
  it("fills columns by profit", async () => {
    S.plantMode = "profit";
    await doPlant(snapshot({ ...dirt, seeds }), true);
    expect(columnsPlanted()).toEqual(["AAAAA", "BBBBB", "CCCCC", "CCCCC"]);
  });
  it("rotates species by column, not by tile", async () => {
    S.plantMode = "rotate";
    await doPlant(snapshot({ ...dirt, seeds }), true);
    for (const r of columnsPlanted()) expect(r).toMatch(/^(A{5}|B{5}|C{5})$/);
  });
  it("does not mix species in a column when another fills it whole", async () => {
    Object.assign(S, { plantMode: "priority", plantOrder: ["Aloe", "Beet", "Carrot"] });
    await doPlant(snapshot({ ...dirt, seeds: { Aloe: 7, Beet: 6, Carrot: 10 } }), true);
    expect(columnsPlanted()).toEqual(["AAAAA", "BBBBB", "CCCCC", "CCCCC"]);
  });
  it("plants a much better species even when it does not fill a column", async () => {
    S.plantMode = "profit";
    await doPlant(snapshot({ ...dirt, seeds: { Leek: 3, Carrot: 30 } }), true);
    expect(columnsPlanted()[0]).toBe("LLLCC");
  });
  it("makes one column of the best tree when multi-harvest plants are skipped", async () => {
    Object.assign(S, { plantMode: "profit", plantSkipMulti: true, treeColumn: true });
    const seeds = { DragonFruit: 12, Pepper: 12, Apple: 12, Carrot: 30 };
    await doPlant(snapshot({ ...dirt, seeds }), true);
    expect(columnsPlanted()).toEqual(["DDDDD", "CCCCC", "CCCCC", "CCCCC"]);
    vi.mocked(cmdPlant).mockClear(); S.treeColumn = false;
    await doPlant(snapshot({ ...dirt, seeds }), true);
    expect(columnsPlanted()).toEqual(Array(4).fill("CCCCC"));
  });
  it("falls back to tile order without the map width", async () => {
    S.plantMode = "priority";
    await doPlant(snapshot({ ...dirt, positions: null, seeds: { Carrot: 2 } }), true);
    expect(vi.mocked(cmdPlant).mock.calls).toEqual([[0, "Carrot"], [1, "Carrot"]]);
  });
});
