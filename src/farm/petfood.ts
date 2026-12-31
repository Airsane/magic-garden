// Zásoba jídla pro mazlíčky (`S.petReserve` kusů na každého) – napojení na stav hry.

import { S } from "../config";
import { plantInfo } from "../data/catalog";
import { allSlots, cropKey, harvestable, isRipe, type Crop } from "../game/garden";
import { chooseFood, claimFood, foodNeeds, type FoodNeed } from "../game/petfood";
import { cropValue } from "../game/pricing";
import type { GameSnapshot } from "../game/reader";
import { isHeldForJournal } from "./journal";

const needs = (game: GameSnapshot): FoodNeed[] => foodNeeds(game.pets, S.petReserve, S.feedBanned);

export interface GardenPlant { tile: number; species: string }

export const gardenPlants = (game: GameSnapshot): GardenPlant[] =>
  Object.entries(game.tiles || {}).flatMap(([t, o]) => (o?.objectType === "plant" && o.species ? [{ tile: Number(t), species: o.species }] : []));

/** Zralé plody (cropKey), které zůstanou na poli jako jídlo. Bez krmení ze zahrady se nic nenechává. */
export function cropsKeptForPets(game: GameSnapshot): Set<string> {
  if (!S.feedOn || !S.feedFromGarden) return new Set();
  const now = Date.now();
  const edible = (muts: unknown) => S.feedMutated || !Array.isArray(muts) || !muts.length;
  // jídlo v batohu stačí, jen když se po sklizni neprodá
  const bag = S.sellAfter ? [] : game.cropItems
    .filter((it) => edible(it?.mutations) && !game.favorites.has(String(it?.id || "")))
    .map((it) => ({ species: String(it?.species || ""), crop: null as Crop | null }));
  const ripe = allSlots(game.tiles)
    .filter((c) => isRipe(c, now) && edible(c.mutations) && !c.preserved && !isHeldForJournal(c))
    // nejdřív plody, které by se stejně nesklidily, pak nejlevnější
    .sort((a, b) => Number(harvestable(a)) - Number(harvestable(b)) ||
      cropValue(a.species, a.size, a.mutations) - cropValue(b.species, b.size, b.mutations))
    .map((crop) => ({ species: crop.species, crop: crop as Crop | null }));
  const { claimed } = claimFood(needs(game), [...bag, ...ripe]);
  return new Set([...claimed].flatMap((x) => (x.crop ? [cropKey(x.crop)] : [])));
}

/** Rostliny, které se kvůli mazlíčkům nesmí vykopat; přednost mají ty, co plodí opakovaně. */
export function plantsKeptForPets(game: GameSnapshot, protectedAnyway: (tile: number) => boolean): Set<number> {
  const rank = (p: GardenPlant) => (protectedAnyway(p.tile) ? 0 : plantInfo(p.species)?.harvest === "Multiple" ? 1 : 2);
  const plants = gardenPlants(game).sort((a, b) => rank(a) - rank(b));
  return new Set([...claimFood(needs(game), plants).claimed].map((p) => p.tile));
}

/** Potřeby, na které na poli neroste žádná rostlina. */
export const missingFood = (game: GameSnapshot): FoodNeed[] =>
  S.feedOn ? claimFood(needs(game), gardenPlants(game)).missing : [];

/** Semínka (jedno = jedna položka), která se mají zasadit jako jídlo. `left` = druh → počet k použití. */
export function foodToPlant(game: GameSnapshot, left: ReadonlyMap<string, number>): string[] {
  const cheap = [...left].sort((a, b) => cropValue(a[0], 50) - cropValue(b[0], 50));
  return chooseFood(missingFood(game), cheap);
}
