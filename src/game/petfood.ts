// Jídlo pro mazlíčky: kolik kusů si musí farma nechat, aby měl každý co jíst.
//
// Čistá logika. Každý mazlíček potřebuje `perPet` kusů; jeden kus počítáme jen
// jednomu mazlíčkovi, i když ho jí víc z nich.

import type { Pet } from "./pets";

/** Jeden požadovaný kus = množina plodin, kterými ho jde splnit. */
export type FoodNeed = ReadonlySet<string>;

export function foodNeeds(pets: readonly Pick<Pet, "diet">[] | null, perPet: number, banned: readonly string[]): FoodNeed[] {
  return (pets || [])
    .map((p) => new Set(p.diet.filter((sp) => !banned.includes(sp))))
    .filter((diet) => diet.size)
    .flatMap((diet) => Array.from({ length: Math.max(0, Math.floor(perPet)) }, () => diet));
}

/**
 * Přiřadí kusy potřebám (párování v grafu). Dřívější položky `items` mají přednost.
 * `missing` = potřeby, na které nic nezbylo.
 */
export function claimFood<T extends { species: string }>(needs: readonly FoodNeed[], items: readonly T[]): { claimed: Set<T>; missing: FoodNeed[] } {
  const owner = new Map<T, number>();
  const assign = (need: number, seen: Set<T>): boolean => {
    for (const it of items) {
      if (seen.has(it) || !needs[need]!.has(it.species)) continue;
      seen.add(it);
      const other = owner.get(it);
      if (other === undefined || assign(other, seen)) { owner.set(it, need); return true; }
    }
    return false;
  };
  const missing = needs.filter((_, i) => !assign(i, new Set()));
  return { claimed: new Set(owner.keys()), missing };
}

/**
 * Čím doplnit chybějící potřeby. `options` = druh → dostupných kusů, od nejvhodnějšího.
 */
export function chooseFood(missing: readonly FoodNeed[], options: readonly (readonly [string, number])[]): string[] {
  const units = options.flatMap(([species, n]) => Array.from({ length: Math.min(n, missing.length) }, () => ({ species })));
  return [...claimFood(missing, units).claimed].map((u) => u.species);
}
