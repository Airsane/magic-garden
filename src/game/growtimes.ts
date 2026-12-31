// Doby růstu plodin.
//
// Platí doby z katalogu. Naučené z `endTime − startTime` plodů na poli jsou jen záloha
// pro druh, u kterého je katalog nezná (poslední pozorování vyhrává, localStorage).

import { plantInfo } from "../data/catalog";
import { readLS, writeLS } from "../config";
import { allSlots, type Tiles } from "./garden";

const KEY = "mg-autofarm-growtimes";
/** delší doba je nesmysl – typicky plod bez startTime (start = 0) */
const MAX_SECONDS = 7 * 24 * 3600;

/** druh → sekundy */
let times: Record<string, number> = readLS<Record<string, number>>(KEY, {});

export function observeGrowTimes(tiles: Tiles | null): void {
  let changed = false;
  for (const c of allSlots(tiles)) {
    if (!(c.end > c.start)) continue;
    const sec = Math.round((c.end - c.start) / 1000);
    if (sec > 0 && sec <= MAX_SECONDS && times[c.species] !== sec) { times[c.species] = sec; changed = true; }
  }
  if (changed) writeLS(KEY, times);
}

export const observedSeconds = (species: string): number | null => times[species] ?? null;

export function defaultTimes(species: string): { grow: number | null; regrow: number | null } {
  const p = plantInfo(species);
  if (!p) return { grow: null, regrow: null };
  const seen = observedSeconds(p.species);
  return { grow: p.growSeconds ?? seen, regrow: p.harvest === "Multiple" ? p.regrowSeconds ?? seen : null };
}

export function resetGrowTimes(): void {
  times = {};
  try { localStorage.removeItem(KEY); } catch {}
}
