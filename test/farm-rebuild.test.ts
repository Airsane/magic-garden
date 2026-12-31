import { beforeEach, describe, expect, it, vi } from "vitest";

// env.ts čte `window` (okno stránky) už při načtení
vi.hoisted(() => { (globalThis as Record<string, unknown>).window ??= globalThis; });

type Any = Record<string, any>;
const FUTURE = Date.now() + 3_600_000;
const COLS = 5; // políček ve sloupci
const world = { tiles: {} as Any, seeds: {} as Record<string, number>, pets: [] as Any[] | null, shovel: true, coins: 1e6, offers: [] as Any[] };
const plant = (species: string, slot: Any = {}): Any => ({ objectType: "plant", species, slots: [{ species, startTime: 1, endTime: FUTURE, mutations: [], ...slot }] });
const tileCount = 10;
const snap = (): any => structuredClone({
  tiles: world.tiles, seeds: world.seeds, pets: world.pets, coins: world.coins, players: 1, cropItems: [], favorites: new Set(), seedOffers: world.offers, journal: null,
  owned: Array.from({ length: tileCount }, (_, i) => i),
  positions: new Map(Array.from({ length: tileCount }, (_, i) => [i, { x: Math.floor(i / COLS), y: i % COLS }])),
});

vi.mock("../src/game/reader", () => ({ readGame: vi.fn(async () => snap()) }));
vi.mock("../src/util/misc", async (orig) => ({ ...(await orig<object>()), sleep: vi.fn(async () => {}) }));
vi.mock("../src/net/commands", () => ({
  cmdDig: vi.fn((t: number) => { if (world.shovel) delete world.tiles[t]; return true; }),
  cmdPlant: vi.fn((t: number, sp: string) => {
    if (world.tiles[t] || !(world.seeds[sp]! > 0)) throw new Error(`bad plant ${t} ${sp}`);
    world.seeds[sp]!--; world.tiles[t] = plant(sp); return true;
  }),
  cmdHarvest: vi.fn((t: number) => { delete world.tiles[t]; return true; }),
  cmdBuySeed: vi.fn(() => true), cmdLogItem: vi.fn(), cmdFeed: vi.fn(), cmdSellAll: vi.fn(),
}));

const { DEFAULTS, S } = await import("../src/config");
const { state } = await import("../src/state");
const { rebuildFarm } = await import("../src/farm/rebuild");
const { doHarvest } = await import("../src/farm/harvest");
const { doBuy } = await import("../src/farm/buy");
const { doPlant } = await import("../src/farm/plant");
const { cmdBuySeed, cmdDig, cmdHarvest } = await import("../src/net/commands");

const columns = () => [0, 1].map((r) => Array.from({ length: COLS }, (_, i) => world.tiles[r * COLS + i]?.species?.[0] ?? ".").join(""));
const setup = (list: (Any | string)[]) => { world.tiles = Object.fromEntries(list.map((p, i) => [i, typeof p === "string" ? plant(p) : p])); };
const yes = vi.fn((_: string) => true);

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(S, structuredClone(DEFAULTS), { petReserve: 0 });
  Object.assign(state, { running: false, rebuilding: false, backoffHarvest: 0, backoffPlant: 0, backoffBuy: 0 });
  Object.assign(world, { seeds: {}, pets: [], shovel: true, offers: [] });
});

describe("rebuildFarm", () => {
  const mixed = ["Carrot", "Carrot", "Beet", "Carrot", "Aloe", "Beet", "Aloe", "Beet", "Beet", "Beet"];
  it("turns a mixed garden into columns after confirmation", async () => {
    setup(mixed); world.seeds = { Carrot: 2, Beet: 1 };
    await rebuildFarm(yes);
    expect(yes.mock.calls[0]![0]).toContain("Vykopat 3 rostlin");
    expect(columns()).toEqual(["CCCCC", "BBBBB"]);
    expect(state.running).toBe(false);
  });
  it("digs nothing when refused, when seeds are missing or a cycle runs", async () => {
    setup(mixed); world.seeds = { Carrot: 2, Beet: 1 };
    await rebuildFarm(() => false);
    world.seeds = {};
    await rebuildFarm(yes);
    world.seeds = { Carrot: 9 }; state.running = true;
    await rebuildFarm(yes);
    expect(cmdDig).not.toHaveBeenCalled();
  });
  it("stops after the first failed dig (no shovel)", async () => {
    setup(mixed); world.seeds = { Carrot: 2, Beet: 1 }; world.shovel = false;
    await rebuildFarm(yes);
    expect(cmdDig).toHaveBeenCalledTimes(1);
  });
  it("protects ripe, mutated, preserved, rare, unknown, listed and multi-harvest plants", async () => {
    setup([plant("Beet", { endTime: 5 }), plant("Beet", { mutations: ["Gold"] }), plant("Beet", { preserved: true }), "PurpleDaisy", "Nope",
      "Apple", "Aloe", "Carrot", "Carrot", "Carrot"]);
    S.digProtected = ["Aloe"]; world.seeds = { Carrot: 20 };
    await rebuildFarm(yes);
    expect(cmdDig).not.toHaveBeenCalled();
  });
  it("digs trees only when allowed, all of them when they are not wanted", async () => {
    setup(Array(10).fill("Apple")); world.seeds = { Carrot: 20 };
    S.plantSkipMulti = true;
    await rebuildFarm(yes);
    expect(cmdDig).not.toHaveBeenCalled();
    S.digMulti = true;
    await rebuildFarm(yes);
    expect(columns()).toEqual(["CCCCC", "CCCCC"]);
  });
  it("makes room for one tree column and never digs those trees", async () => {
    setup(Array(10).fill("Beet")); world.tiles[7] = plant("DragonFruit");
    world.seeds = { DragonFruit: 9, Beet: 9 };
    Object.assign(S, { plantSkipMulti: true, treeColumn: true, digMulti: true });
    await rebuildFarm(yes);
    expect(cmdDig).toHaveBeenCalledTimes(4);
    expect(columns()).toEqual(["DDDDB", "BBDBB"]);
  });
  it("keeps plants the pets eat", async () => {
    setup(Array(10).fill("Apple")); world.seeds = { Carrot: 20 };
    Object.assign(S, { plantSkipMulti: true, digMulti: true, petReserve: 2 });
    world.pets = [{ id: "p", name: "P", diet: ["Apple"] }];
    await rebuildFarm(yes);
    expect(Object.values(world.tiles).filter((t) => t.species === "Apple")).toHaveLength(2);
    expect(cmdDig).toHaveBeenCalledTimes(8);
  });
  it("refuses to dig while pets are not loaded", async () => {
    setup(mixed); world.seeds = { Carrot: 2, Beet: 1 }; S.petReserve = 2; world.pets = null;
    await rebuildFarm(yes);
    expect(yes).not.toHaveBeenCalled();
  });
  it("skips a plant that mutated while digging", async () => {
    setup(mixed); world.seeds = { Carrot: 2, Beet: 1 };
    await rebuildFarm(() => { world.tiles[4].slots[0].mutations = ["Gold"]; return true; });
    expect(world.tiles[4].species).toBe("Aloe");
    expect(world.tiles[2].species).toBe("Carrot");
  });
});

describe("pet reserve", () => {
  const pet = { id: "p", name: "P", diet: ["Carrot"] };
  beforeEach(() => Object.assign(S, { petReserve: 2, feedOn: true, harvestOn: true, plantOn: true, buyOn: true }));
  it("leaves ripe food on the field, only when feeding is on", async () => {
    setup(Array(5).fill(null).map(() => plant("Carrot", { endTime: 5 }))); world.pets = [pet];
    await doHarvest(snap(), false);
    expect(cmdHarvest).toHaveBeenCalledTimes(3);
    S.feedOn = false;
    await doHarvest(snap(), false);
    expect(cmdHarvest).toHaveBeenCalledTimes(5);
  });
  it("plants missing food first", async () => {
    setup([]); world.pets = [pet]; world.seeds = { Aloe: 20, Carrot: 9 }; S.plantOrder = ["Aloe", "Carrot"];
    await doPlant(snap(), false);
    expect(columns()).toEqual(["AAAAA", "AAACC"]);
  });
  it("buys missing food even when it is not among the most profitable, but only once", async () => {
    setup([]); world.pets = [pet]; S.buyBestCount = 1;
    world.seeds = { Aloe: 10 }; world.offers = [{ species: "Aloe", remaining: 9, shop: "seed" }, { species: "Carrot", remaining: 9, shop: "seed" }];
    S.plantSkipMulti = true;
    await doBuy(snap(), false);
    expect(vi.mocked(cmdBuySeed).mock.calls).toEqual([["Carrot", 2, "seed"]]);
    world.seeds = { Aloe: 10, Carrot: 2 };
    vi.mocked(cmdBuySeed).mockClear(); state.backoffBuy = 0;
    await doBuy(snap(), false);
    expect(cmdBuySeed).not.toHaveBeenCalled();
  });
});
