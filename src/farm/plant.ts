// Sázení semínek do prázdných vlastních políček.

import { S, save } from "../config";
import { plantInfo } from "../data/catalog";
import { allSlots, emptyTiles } from "../game/garden";
import { defaultTimes } from "../game/growtimes";
import { gardenColumns, planColumns, planTreeColumn, type Positions } from "../game/layout";
import { investments, needsTrial, orderByProfit, planByProfit, profitRate, type ProfitContext } from "../game/planting";
import { readGame, type GameSnapshot } from "../game/reader";
import { addLog } from "../log";
import { cmdPlant } from "../net/commands";
import { renderLive, state } from "../state";
import { allTime, saveAll, session } from "../stats";
import { countBy, sleep } from "../util/misc";
import { foodToPlant } from "./petfood";

let rotateIdx = 0;

/** Podklady pro výpočet zisku z aktuálního stavu hry. */
export const profitContext = (game: Pick<GameSnapshot, "tiles" | "players" | "owned">): ProfitContext => ({
  players: game.players,
  growing: new Set(allSlots(game.tiles).map((c) => c.species)),
  timesOf: defaultTimes,
  // každé kolo stojí navíc ověření (0,8 s) a v průměru půl intervalu čekání
  pace: {
    tiles: game.owned?.length ?? 0,
    actionSec: S.gapMs / 1000 + (S.intervalSec / 2 + 0.8) / S.maxPerCycle,
    waitSec: S.intervalSec / 2,
  },
});

/** Zakazuje druh přepínač "nesázet rostliny na víc sklizní"? (neznámý druh pro jistotu taky) */
export const skippedAsMulti = (species: string): boolean =>
  S.plantSkipMulti && plantInfo(species)?.harvest !== "Single";

/** Smí se druh podle nastavení sázet? */
export const mayPlant = (species: string): boolean => !S.plantDisabled.includes(species) && !skippedAsMulti(species);

/**
 * Seřazený seznam druhů, které se smí sázet (pořadí = priorita).
 * Vedlejší efekt: nově objevené druhy přidá na konec `S.plantOrder`.
 */
export function plantCandidates(seeds: Record<string, number>): string[] {
  for (const sp of Object.keys(seeds)) if (!S.plantOrder.includes(sp)) S.plantOrder.push(sp);
  return S.plantOrder.filter((sp) => mayPlant(sp) && (seeds[sp] || 0) > S.seedReserve);
}

type Plan = { tile: number; sp: string }[];

/** Další druh v režimu střídání. */
const nextRotated = (cands: readonly string[]): string => cands[rotateIdx++ % cands.length]!;

/** Kolik nejvýdělečnějších stromů a keřů smí mít vlastní sloupec. */
const TOP_TREES = 10;

/** Stromy, pro které platí výjimka „jeden sloupec“, od nejvýdělečnějšího (bez výjimky žádné). */
export const topTrees = (game: Pick<GameSnapshot, "tiles" | "players" | "owned">): string[] =>
  S.plantSkipMulti && S.treeColumn && S.plantRows
    ? investments(null, profitContext(game)).slice(0, TOP_TREES).map((x) => x.species).filter((sp) => !S.plantDisabled.includes(sp))
    : [];

/** Co zasadit do sloupce stromů. `usable` = políčka, která jde osázet hned. */
export function treePlan(game: GameSnapshot, positions: Positions, usable: (tile: number) => boolean): Plan {
  const trees = topTrees(game);
  if (!trees.length) return [];
  const speciesAt = (t: number) => { const o = game.tiles?.[t]; return o?.objectType === "plant" ? o.species || null : null; };
  return planTreeColumn({
    columns: gardenColumns(game.owned || [], positions),
    speciesAt, usable, trees,
    temporary: (t) => plantInfo(speciesAt(t) || "")?.harvest === "Single",
    left: new Map(trees.map((sp) => [sp, (game.seeds[sp] || 0) - S.seedReserve])),
  });
}

/** O kolik víc musí vynášet druh, na který nejsou semínka pro celý sloupec, aby dostal přednost. */
const PARTIAL_BONUS = 2;

/** Plán po sloupcích zahrady: jeden sloupec = jeden druh. */
function planInColumns(game: GameSnapshot, free: number[], positions: Positions): Plan {
  const ctx = profitContext(game);
  const byProfit = S.plantMode === "profit";
  const cands = plantCandidates(game.seeds);
  const order = byProfit ? orderByProfit(cands, ctx) : cands;
  const left = new Map(order.map((sp) => [sp, game.seeds[sp]! - S.seedReserve]));
  const food = foodToPlant(game, left);
  const trees = treePlan(game, positions, (t) => free.includes(t));
  const taken = new Set(trees.map((p) => p.tile));
  return trees.concat(planColumns({
    columns: gardenColumns(game.owned || [], positions),
    free: free.filter((t) => !taken.has(t)),
    speciesAt: (t) => { const o = game.tiles?.[t]; return o?.objectType === "plant" ? o.species || null : null; },
    left,
    trials: [...food, ...(byProfit ? order.filter((sp) => needsTrial(sp, ctx) && !food.includes(sp)) : [])],
    pick: (left, need) => {
      const have = order.filter((sp) => left.get(sp)! > 0);
      // přednost má druh na celý sloupec, ať se druhy v jednom sloupci nemíchají
      const whole = have.filter((sp) => left.get(sp)! >= need);
      if (!have.length) return null;
      if (S.plantMode === "rotate") return nextRotated(whole.length ? whole : have);
      const [best, full] = [have[0]!, whole[0]];
      if (!full) return best;
      return byProfit && (profitRate(best, ctx) ?? 0) > PARTIAL_BONUS * (profitRate(full, ctx) ?? 0) ? best : full;
    },
  }));
}

/** Plán podle čísla políčka (vypnuté sloupce nebo neznámá mapa). */
function planByIndex(game: GameSnapshot, free: number[]): Plan {
  const stock = { ...game.seeds };
  const food = foodToPlant(game, new Map(plantCandidates(stock).map((sp) => [sp, stock[sp]! - S.seedReserve])));
  const plan: Plan = food.slice(0, free.length).map((sp, i) => ({ tile: free[i]!, sp }));
  for (const p of plan) stock[p.sp]!--;
  const rest = free.slice(plan.length);
  if (S.plantMode === "profit") return plan.concat(planByProfit(rest, stock, S.seedReserve, plantCandidates(stock), profitContext(game)));
  for (const tile of rest.slice(0, S.maxPerCycle)) {
    const cands = plantCandidates(stock);
    if (!cands.length) break;
    const sp = S.plantMode === "rotate" ? nextRotated(cands) : cands[0]!;
    stock[sp]!--;
    plan.push({ tile, sp });
  }
  return plan;
}

/** Zasadí semínka do volných políček. Vrací počet skutečně zasazených. */
export async function doPlant(game: GameSnapshot, force: boolean): Promise<number> {
  if (!force && (!S.plantOn || Date.now() < state.backoffPlant)) return 0;
  if (!game.owned) { if (force) addLog("Nevím, která políčka jsou tvoje – mapa se ještě nenačetla", "warn"); return 0; }
  const free = emptyTiles(game);
  if (!free.length) return 0;
  const plan = (S.plantRows && game.positions ? planInColumns(game, free, game.positions) : planByIndex(game, free)).slice(0, S.maxPerCycle);
  if (!plan.length) {
    if (force) addLog("Nemám co sázet – žádná povolená semínka", "warn");
    return 0;
  }

  return plantSeeds(plan, () => force || S.plantOn);
}

/** Zasadí plán a ověří ho. `go` = smí se pokračovat? Vrací počet skutečně zasazených. */
export async function plantSeeds(plan: Plan, go: () => boolean): Promise<number> {
  if (!plan.length) return 0;
  state.status = `Sázím ${plan.length}…`; renderLive();
  let sent = 0;
  for (const p of plan) {
    if (!go()) break;
    if (!cmdPlant(p.tile, p.sp)) { state.status = "Není spojení se hrou"; break; }
    sent++;
    await sleep(S.gapMs);
  }
  if (!sent) return 0;

  // Ověření: zasazené políčko už není prázdné.
  await sleep(800);
  const after = await readGame();
  const done = plan.slice(0, sent).filter((p) => after.tiles?.[p.tile]);
  session.planted += done.length; allTime.planted += done.length;
  done.forEach((p) => (session.plantedSpecies[p.sp] = (session.plantedSpecies[p.sp] || 0) + 1));
  session.failedPlant += sent - done.length;
  saveAll(); save();

  if (!done.length) {
    state.backoffPlant = Date.now() + 60_000;
    addLog("Sázení neprošlo, pauza 1 min", "warn");
    return 0;
  }
  const groups = countBy(done, (p) => p.sp);
  addLog("🌱 " + Object.entries(groups).map(([k, v]) => `${v}× ${k}`).join(", "));
  return done.length;
}
