// Sázení podle zisku: kolik mincí za hodinu vynese políčko s daným druhem.
//
// Čistá logika bez socketu a DOM. Doby růstu se učí ze zahrady, takže druh, který
// hráč ještě nesázel, zisk nezná – jednorázový se proto nejdřív zkusí v jednom kuse.

import { plantInfo } from "../data/catalog";
import { cropValue } from "./pricing";

/** S jakou velikostí plodu se počítá (střed rozsahu 50–100). */
const TYPICAL_SIZE = 75;

export interface ProfitContext {
  /** hráčů v místnosti (bonus za přátele) */
  players: number;
  /** druhy, které už na poli rostou */
  growing: ReadonlySet<string>;
  timesOf: (species: string) => { grow: number | null; regrow: number | null };
}

/** Zisk z jednoho plodu po odečtení semínka. */
const cropMargin = (species: string, players: number): number =>
  cropValue(species, TYPICAL_SIZE, [], players) - (plantInfo(species)?.seedPrice ?? 0);

/**
 * Zisk jednoho políčka za hodinu; null = neznámý druh nebo doba růstu.
 * U rostlin na víc sklizní se semínko nepočítá (hráč ho už má, plodí pořád dál).
 */
export function profitRate(species: string, ctx: Pick<ProfitContext, "players" | "timesOf">): number | null {
  const p = plantInfo(species);
  if (!p) return null;
  const { grow, regrow } = ctx.timesOf(species);
  const multi = p.harvest === "Multiple";
  const seconds = multi ? regrow : grow;
  if (seconds == null || !(seconds > 0)) return null;
  const profit = multi ? p.slots * cropValue(species, TYPICAL_SIZE, [], ctx.players) : cropMargin(species, ctx.players);
  return (profit * 3600) / seconds;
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
