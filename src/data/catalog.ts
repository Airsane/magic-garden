// Katalog rostlin, mutací a mazlíčků – snímek veřejného API přibalený do skriptu.
// Obnovení: node scripts/update-catalog.mjs (za běhu hry se nic nestahuje).

import data from "./catalog-data.json";

export type HarvestType = "Single" | "Multiple";
export type MutationGroup = "Growth" | "Hydro" | "Lunar";

export interface PlantInfo {
  /** klíč katalogu, např. "Carrot" */
  species: string;
  name: string;
  /** cena semínka v obchodě; null = nedá se koupit / neznámá */
  seedPrice: number | null;
  /** základní prodejní cena plodu (velikost 50, bez mutací) */
  sellPrice: number;
  /** násobitel ceny při velikosti 100 */
  maxSize: number;
  harvest: HarvestType;
  /** plodů na jednu sklizeň (Single = 1, záhony průměr) */
  slots: number;
  /** od zasazení do první sklizně (s) */
  growSeconds: number | null;
  /** mezi dalšími sklizněmi (s); null = jednorázová */
  regrowSeconds: number | null;
}

export interface MutationInfo {
  key: string;
  name: string;
  group: MutationGroup;
  mult: number;
}

export interface PetInfo {
  species: string;
  name: string;
  /** plodiny, které mazlíček jí */
  diet: string[];
  /** plná sytost (coinsToFullyReplenishHunger) */
  max: number;
}

export interface WeatherInfo {
  name: string;
  /** klíč mutace, kterou počasí dává */
  mutation: string;
  /** šance na plod za minutu (%) */
  chance: number;
}

const plants = Object.values(data.plants as Record<string, PlantInfo>);
const mutations = Object.values(data.mutations as Record<string, MutationInfo>);

const plantIdx = new Map(plants.map((p) => [p.species.toLowerCase(), p]));
const mutationIdx = new Map<string, MutationInfo>();
for (const m of mutations) {
  mutationIdx.set(m.key.toLowerCase(), m);
  mutationIdx.set(m.name.toLowerCase(), m);
}
const petIdx = new Map(Object.values(data.pets as Record<string, PetInfo>).map((p) => [p.species.toLowerCase(), p]));
const sorted = [...plants].sort((a, b) => a.name.localeCompare(b.name));

export const plantInfo = (species: string): PlantInfo | null =>
  plantIdx.get(String(species).trim().toLowerCase()) ?? null;

export const allPlants = (): PlantInfo[] => sorted;

export const petInfo = (species: string): PetInfo | null =>
  petIdx.get(String(species).trim().toLowerCase()) ?? null;

export const mutationInfo = (keyOrName: string): MutationInfo | null =>
  mutationIdx.get(String(keyOrName).trim().toLowerCase()) ?? null;

/** Počasí podle klíče hry (Rain, Frost, Thunderstorm, Dawn, AmberMoon). */
export const weatherInfo = (key: string): WeatherInfo | null =>
  (data.weathers as Record<string, WeatherInfo>)[key] ?? null;
