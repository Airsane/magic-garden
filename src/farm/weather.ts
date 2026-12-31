// Zralé plody, které se vyplatí nechat na poli, dokud trvá počasí s mutací.

import { S } from "../config";
import { plantInfo } from "../data/catalog";
import { allSlots, cropKey, harvestable, isRipe } from "../game/garden";
import { profitRate } from "../game/planting";
import type { GameSnapshot } from "../game/reader";
import { worthWaiting } from "../game/weather";
import { plantCandidates, profitContext } from "./plant";

/** cropKey plodů, které čekají na mutaci. */
export function cropsWaitingForWeather(game: GameSnapshot): Set<string> {
  const { weather } = game;
  const now = Date.now();
  if (!S.waitWeather || !weather || now >= weather.endsAt) return new Set();
  const ctx = profitContext(game);
  // uvolněné políčko může dostat i výnosnější druh, než co na něm roste teď
  const next = S.plantOn ? Math.max(0, ...plantCandidates(game.seeds).map((sp) => profitRate(sp, ctx) ?? 0)) : 0;
  const costPerMinute = (species: string): number => {
    const rate = profitRate(species, ctx);
    const p = plantInfo(species);
    if (rate == null || !p) return Infinity;
    return Math.max(0, p.harvest === "Single" ? Math.max(rate, next) : rate) / 60 / p.slots;
  };
  return new Set(allSlots(game.tiles)
    .filter((c) => isRipe(c, now) && harvestable(c) && worthWaiting(c, weather, costPerMinute(c.species), game.players, now))
    .map(cropKey));
}
