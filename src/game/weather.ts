// Počasí a mutace: vyplatí se nechat zralý plod na poli, dokud počasí trvá?
//
//  stateAtom → child.data.weather = "Rain" | "Frost" | "Thunderstorm" | "Dawn" | "AmberMoon" | null
//              child.data.weatherWindow = { startsAtMs, endsAtMs }

import { mutationInfo, weatherInfo, type WeatherInfo } from "../data/catalog";
import type { Crop } from "./garden";
import { cropValue } from "./pricing";

export interface Weather extends WeatherInfo {
  /** kdy počasí skončí (timestamp) */
  endsAt: number;
}

interface RawState { child?: { data?: { weather?: unknown; weatherWindow?: { endsAtMs?: unknown } | null } } }

/** Počasí, které právě mutuje plody; null = žádné, nebo není jasné, kdy skončí. */
export function readWeather(state: unknown): Weather | null {
  const data = (state as RawState | null | undefined)?.child?.data;
  const info = typeof data?.weather === "string" ? weatherInfo(data.weather) : null;
  const endsAt = Number(data?.weatherWindow?.endsAtMs);
  return info && endsAt > 0 ? { ...info, endsAt } : null;
}

/**
 * Mutace plodu poté, co dostane `mutation`; null = dostat ji nemůže.
 * Pravidla hry: jedna mutace ze skupiny, jen Wet + Chilled se spojí na Frozen.
 */
export function addWeatherMutation(mutations: readonly string[], mutation: string): string[] | null {
  const group = mutationInfo(mutation)?.group;
  if (!group) return null;
  const same = mutations.filter((m) => mutationInfo(m)?.group === group);
  if (!same.length) return [...mutations, mutation];
  const pair = mutation === "Wet" ? "Chilled" : mutation === "Chilled" ? "Wet" : null;
  return same.length === 1 && same[0] === pair ? mutations.filter((m) => m !== pair).concat("Frozen") : null;
}

/** Vynese čekání na mutaci za minutu víc než `costPerMinute` (co by políčko vydělalo po sklizni)? */
export function worthWaiting(c: Pick<Crop, "species" | "size" | "mutations">, w: Weather, costPerMinute: number, players: number, now: number): boolean {
  if (now >= w.endsAt) return false;
  const next = addWeatherMutation(c.mutations, w.mutation);
  if (!next) return false;
  const gain = cropValue(c.species, c.size, next, players) - cropValue(c.species, c.size, c.mutations, players);
  return (w.chance / 100) * gain > costPerMinute;
}
