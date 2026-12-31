// Sázení podle zisku: kolik mincí za hodinu vynese políčko s daným druhem.
//
// Čistá logika bez socketu a DOM. Doby růstu jsou z katalogu; jednorázový druh, u kterého
// doba chybí, se nejdřív zkusí v jednom kuse a naučí se ze zahrady.

import { allPlants, plantInfo } from "../data/catalog";
import { cropValue } from "./pricing";

/** S jakou velikostí plodu se počítá (střed rozsahu 50–100). */
const TYPICAL_SIZE = 75;

/** Jak rychle skript stíhá zahradu obsloužit. */
export interface Pace {
  /** políček v zahradě */
  tiles: number;
  /** průměrná doba jedné akce (sklizeň plodu, zasazení) i s prodlevami (s) */
  actionSec: number;
  /** průměrné čekání na další kolo po dozrání (s) */
  waitSec: number;
}

export interface ProfitContext {
  /** hráčů v místnosti (bonus za přátele) */
  players: number;
  /** druhy, které už na poli rostou */
  growing: ReadonlySet<string>;
  timesOf: (species: string) => { grow: number | null; regrow: number | null };
  /** bez ní se počítá, jako by skript sklízel okamžitě */
  pace?: Pace;
}

/** Tržba za jednu sklizeň rostliny. */
const harvestValue = (species: string, players: number): number =>
  (plantInfo(species)?.slots ?? 1) * cropValue(species, TYPICAL_SIZE, [], players);

/** Zisk jednorázové rostliny po odečtení semínka. */
const cropMargin = (species: string, players: number): number =>
  harvestValue(species, players) - (plantInfo(species)?.seedPrice ?? 0);

/**
 * Zisk jednoho políčka za hodinu; null = neznámý druh nebo doba růstu.
 * U rostlin na víc sklizní se semínko nepočítá (hráč ho už má, plodí pořád dál).
 * Rychlou plodinu brzdí klikání: kolo trvá aspoň tak dlouho jako obsluha celé zahrady.
 */
export function profitRate(species: string, ctx: Pick<ProfitContext, "players" | "timesOf" | "pace">): number | null {
  const p = plantInfo(species);
  if (!p) return null;
  const { grow, regrow } = ctx.timesOf(species);
  const multi = p.harvest === "Multiple";
  const seconds = multi ? regrow : grow;
  if (seconds == null || !(seconds > 0)) return null;
  const profit = multi ? harvestValue(species, ctx.players) : cropMargin(species, ctx.players);
  const actions = multi ? p.slots : p.slots + 1;
  const { pace } = ctx;
  return (profit * 3600) / (pace ? Math.max(seconds + pace.waitSec, pace.tiles * actions * pace.actionSec) : seconds);
}

/** Má smysl zasadit jeden kus, aby se naučila doba růstu? */
export function needsTrial(species: string, ctx: ProfitContext): boolean {
  return plantInfo(species)?.harvest === "Single" && !ctx.growing.has(species) &&
    profitRate(species, ctx) == null && cropMargin(species, ctx.players) > 0;
}

/** 0 = známý zisk, 1 = jednorázová bez doby, 2 = prodělečná, 3 = víc sklizní bez doby, 4 = neznámý druh */
function group(species: string, ctx: ProfitContext): number {
  const p = plantInfo(species);
  if (!p) return 4;
  if (p.harvest === "Multiple") return profitRate(species, ctx) == null ? 3 : 0;
  if (cropMargin(species, ctx.players) <= 0) return 2;
  return profitRate(species, ctx) == null ? 1 : 0;
}

/** Druhy od nejvýnosnějšího; při shodě zůstává původní pořadí. */
export function orderByProfit(species: readonly string[], ctx: ProfitContext): string[] {
  return species
    .map((sp) => ({ sp, g: group(sp, ctx), rate: profitRate(sp, ctx) ?? 0 }))
    .sort((a, b) => a.g - b.g || b.rate - a.rate)
    .map((x) => x.sp);
}

/** Které semínko na které políčko: nejdřív zkušební kusy, pak od nejvýnosnějšího. */
export function planByProfit(
  tiles: readonly number[], seeds: Record<string, number>, reserve: number, candidates: readonly string[], ctx: ProfitContext,
): { tile: number; sp: string }[] {
  const order = orderByProfit(candidates, ctx);
  const left = new Map(order.map((sp) => [sp, Math.max(0, (seeds[sp] || 0) - reserve)]));
  const queue: string[] = [];
  const take = (sp: string, n: number) => {
    const count = Math.min(n, left.get(sp)!, tiles.length - queue.length);
    for (let i = 0; i < count; i++) queue.push(sp);
    left.set(sp, left.get(sp)! - count);
  };
  for (const sp of order) if (needsTrial(sp, ctx)) take(sp, 1);
  for (const sp of order) take(sp, Infinity);
  return queue.map((sp, i) => ({ tile: tiles[i]!, sp }));
}

export interface Investment {
  species: string;
  name: string;
  price: number;
  /** zisk políčka za hodinu po dozrání */
  rate: number;
  /** za kolik hodin od zasazení se semínko vrátí */
  paybackHours: number;
}

/** Stromy a keře, na které stačí `coins` (null = všechny), od nejvýnosnějšího. */
export function investments(coins: number | null, ctx: ProfitContext): Investment[] {
  const out: Investment[] = [];
  for (const p of allPlants()) {
    if (p.harvest !== "Multiple" || p.seedPrice == null || (coins != null && p.seedPrice > coins)) continue;
    const rate = profitRate(p.species, ctx);
    const { grow } = ctx.timesOf(p.species);
    if (rate == null || rate <= 0 || grow == null) continue;
    out.push({ species: p.species, name: p.name, price: p.seedPrice, rate, paybackHours: grow / 3600 + p.seedPrice / rate });
  }
  return out.sort((a, b) => b.rate - a.rate);
}
