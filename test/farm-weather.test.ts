import { beforeEach, describe, expect, it, vi } from "vitest";

// env.ts čte `window` (okno stránky) už při načtení
vi.hoisted(() => { (globalThis as Record<string, unknown>).window ??= globalThis; });

type Any = Record<string, any>;
const world = { seeds: {} as Record<string, number>, works: true };
vi.mock("../src/net/commands", () => ({
  cmdBuySeed: vi.fn((sp: string, n: number) => { if (world.works) world.seeds[sp] = (world.seeds[sp] ?? 0) + n; return true; }),
  cmdHarvest: vi.fn(() => true), cmdPlant: vi.fn(() => true), cmdLogItem: vi.fn(),
}));
vi.mock("../src/game/reader", () => ({ readGame: vi.fn(async () => ({ tiles: {}, seeds: { ...world.seeds } })) }));
vi.mock("../src/util/misc", async (orig) => ({ ...(await orig<object>()), sleep: vi.fn(async () => {}) }));

const { DEFAULTS, S } = await import("../src/config");
const { state } = await import("../src/state");
const { doBuy } = await import("../src/farm/buy");
const { doHarvest } = await import("../src/farm/harvest");
const { cmdBuySeed, cmdHarvest } = await import("../src/net/commands");

const snap = (o: Any): any => ({ tiles: {}, owned: [0], players: 1, coins: 1e8, seeds: { ...world.seeds }, seedOffers: [], cropItems: [], favorites: new Set(), pets: [], weather: null, ...o });
const buys = () => vi.mocked(cmdBuySeed).mock.calls;

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(S, structuredClone(DEFAULTS));
  Object.assign(state, { backoffHarvest: 0, backoffBuy: 0 });
  Object.assign(world, { seeds: {}, works: true });
});

describe("weather shops", () => {
  const offer = (species: string, shop: string, remaining = 50) => ({ species, shop, remaining });
  it("tries one seed first, then stocks up on the best ones", async () => {
    const seedOffers = [offer("Potato", "snow"), offer("BlackTruffle", "snow"), offer("DouglasFir", "snow"), offer("Aloe", "seed")];
    await doBuy(snap({ seedOffers }), true);
    expect(buys()).toEqual([["BlackTruffle", 1, "snow"], ["Aloe", 10, "seed"]]);
    vi.mocked(cmdBuySeed).mockClear();
    await doBuy(snap({ seedOffers }), true);
    expect(buys()).toEqual([["BlackTruffle", 29, "snow"], ["Potato", 30, "snow"]]); // DouglasFir roste 22 h
  });
  it("keeps the coin reserve across shops", async () => {
    S.buyCoinReserve = 1e6;
    await doBuy(snap({ coins: 1e6 + 45_100, seedOffers: [offer("BlackTruffle", "snow"), offer("Aloe", "seed")] }), true);
    expect(buys()).toEqual([["BlackTruffle", 1, "snow"]]);
  });
  it("respects the switch, planting and buying exclusions", async () => {
    const seedOffers = [offer("Leek", "snow")];
    S.buyWeather = false; await doBuy(snap({ seedOffers }), true);
    S.buyWeather = true; S.plantDisabled = ["Leek"]; await doBuy(snap({ seedOffers }), true);
    S.plantDisabled = []; S.buyDisabled = ["Leek"]; await doBuy(snap({ seedOffers }), true);
    expect(buys()).toEqual([]);
  });
  it("gives up on a shop after three failed purchases", async () => {
    world.works = false;
    for (let i = 0; i < 5; i++) await doBuy(snap({ seedOffers: [offer("Lavender", "dawn")] }), true);
    expect(buys()).toEqual(Array(3).fill(["Lavender", 1, "dawn"]));
  });
});

describe("waiting for a weather mutation", () => {
  const ripe = (species: string, mutations: string[] = []) => ({ objectType: "plant", species, slots: [{ species, startTime: 1, endTime: Date.now() - 1000, size: 75, mutations }] });
  const rain = () => ({ name: "Rain", mutation: "Wet", chance: 7, endsAt: Date.now() + 60_000 });
  const harvested = () => vi.mocked(cmdHarvest).mock.calls.map((c) => c[0]);
  beforeEach(() => { S.harvestOn = true; });
  // Ube roste hodinu (čekat se vyplatí), Leek 90 s (nevyplatí)
  const tiles = () => ({ 0: ripe("Ube"), 1: ripe("Leek"), 2: ripe("Ube", ["Wet"]) });
  it("leaves slow crops and harvests fast or mutated ones", async () => {
    await doHarvest(snap({ tiles: tiles(), weather: rain() }), false);
    expect(harvested()).toEqual([1, 2]);
  });
  it("does not wait when planting something better, off, forced or after the weather", async () => {
    S.plantOn = true;
    await doHarvest(snap({ tiles: { 0: ripe("Cactus") }, seeds: { BlackTruffle: 5 }, weather: rain() }), false);
    expect(harvested()).toEqual([0]);
    S.plantOn = false;
    for (const [weather, force, on] of [[rain(), true, true], [rain(), false, false], [{ ...rain(), endsAt: 1 }, false, true], [null, false, true]] as const) {
      vi.mocked(cmdHarvest).mockClear(); S.waitWeather = on;
      await doHarvest(snap({ tiles: tiles(), weather }), force);
      expect(harvested()).toEqual([0, 1, 2]);
    }
  });
});
