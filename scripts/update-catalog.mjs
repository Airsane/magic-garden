// Stáhne katalog rostlin, mutací, mazlíčků a počasí z veřejného API a uloží ho do src/data/catalog-data.json.
// Ukládají se jen pole, která skript potřebuje (ceny, velikost, sklizeň, doby).
// Použití: node scripts/update-catalog.mjs

import { writeFileSync } from "node:fs";

const API = "https://mg-api.ariedam.fr/data";
const OUT = "src/data/catalog-data.json";
const GROUPS = new Set(["Growth", "Hydro", "Lunar"]);

async function get(path) {
  const res = await fetch(`${API}/${path}`);
  if (!res.ok) throw new Error(`${API}/${path}: HTTP ${res.status}`);
  return res.json();
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

function plant(species, raw) {
  const sellPrice = num(raw?.crop?.baseSellPrice);
  if (sellPrice == null) return null;
  const harvest = raw?.plant?.harvestType === "Multiple" ? "Multiple" : "Single";
  const multi = harvest === "Multiple";
  const growSlots = Array.isArray(raw?.plant?.growSlots) ? raw.plant.growSlots.length : 0;
  // záhon (Snowdrop, Enoki): jedno semínko dá náhodný počet plodů, počítá se průměr
  const patch = num(raw?.plant?.slotCapacity) > 0;
  const patchSlots = patch ? Math.round(((num(raw.plant.slotCountMin) ?? 1) + (num(raw.plant.slotCountMax) ?? 1)) / 2) : 1;
  // stejně jako hra: plody nedozrávají najednou, rozestup prodlužuje dobu
  const base = num(raw?.crop?.baseGrowSeconds);
  const crop = base == null ? null : multi || patch ? base * (1 + (num(raw?.plant?.growStaggerMultiplier) ?? 1) / 2) : base;
  const mature = num(raw?.plant?.secondsToMature);
  const seedPrice = num(raw?.seed?.coinPrice);
  return {
    species,
    name: String(raw?.crop?.name || species),
    seedPrice: seedPrice && seedPrice > 0 ? seedPrice : null,
    sellPrice,
    maxSize: num(raw?.crop?.maxSizeMultiplier) ?? 1,
    harvest,
    slots: Math.max(1, multi ? growSlots : patchSlots),
    growSeconds: crop == null ? null : multi ? (mature == null ? null : mature + crop) : crop,
    regrowSeconds: multi ? crop : null,
  };
}

function pet(species, raw) {
  const diet = Array.isArray(raw?.diet) ? raw.diet.filter((d) => typeof d === "string") : [];
  const max = num(raw?.coinsToFullyReplenishHunger);
  if (max == null || max <= 0) return null;
  return { species, name: String(raw?.name || species), diet, max };
}

function mutation(key, raw) {
  const mult = num(raw?.coinMultiplier);
  if (mult == null || !GROUPS.has(raw?.group)) return null;
  return { key, name: String(raw?.name || key), group: raw.group, mult };
}

function weather(raw) {
  const mutation = raw?.mutator?.mutation;
  const chance = num(raw?.mutator?.chancePerMinutePerCrop);
  return typeof mutation === "string" && chance > 0 ? { name: String(raw?.name || ""), mutation, chance } : null;
}

try {
  const [plantsRaw, mutationsRaw, petsRaw, weathersRaw] = await Promise.all(["plants", "mutations", "pets", "weathers"].map(get));
  const plants = {};
  for (const [k, v] of Object.entries(plantsRaw)) { const p = plant(k, v); if (p) plants[k] = p; }
  const mutations = {};
  for (const [k, v] of Object.entries(mutationsRaw)) { const m = mutation(k, v); if (m) mutations[k] = m; }
  const pets = {};
  for (const [k, v] of Object.entries(petsRaw)) { const p = pet(k, v); if (p) pets[k] = p; }
  const weathers = {};
  for (const [k, v] of Object.entries(weathersRaw)) { const w = weather(v); if (w) weathers[k] = w; }
  const data = { source: API, fetchedAt: new Date().toISOString(), plants, mutations, pets, weathers };
  writeFileSync(OUT, JSON.stringify(data, null, 2) + "\n");
  console.log(`${Object.keys(plants).length} rostlin, ${Object.keys(mutations).length} mutací, ${Object.keys(pets).length} mazlíčků, ${Object.keys(weathers).length} počasí → ${OUT}`);
} catch (e) {
  console.error("Katalog se nepodařilo stáhnout:", e.message);
  process.exit(1);
}
