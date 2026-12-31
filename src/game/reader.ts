// Jeden "snímek" stavu hry poskládaný z několika jotai atomů.

import { readAtom } from "./store";
import { readPets, type Pet } from "./pets";
import { clampPlayers } from "./pricing";
import { seedOffers, type SeedOffer } from "./shop";
import { readWeather, type Weather } from "./weather";
import type { Tiles } from "./garden";
import type { Journal } from "./journal";
import type { Positions } from "./layout";

/** Plodina v batohu. */
export interface CropItem {
  id?: string;
  species?: string;
  mutations?: string[];
  size?: number;
  scale?: number;
}

export interface GameSnapshot {
  tiles: Tiles | null;
  coins: number | null;
  /** počet plodin v batohu */
  cropInv: number | null;
  cropItems: CropItem[];
  /** id oblíbených (⭐) předmětů – ty se nikdy nekrmí */
  favorites: Set<string>;
  /** semínka v batohu: druh → počet */
  seeds: Record<string, number>;
  /** indexy políček hlíny, která patří hráči (null = mapa ještě není načtená) */
  owned: number[] | null;
  /** kde políčka hráče leží na mapě (null = nejde zjistit) */
  positions: Positions | null;
  pets: Pet[] | null;
  /** hráčů v místnosti 1–6 (bonus za přátele) */
  players: number;
  /** semínka skladem v otevřených obchodech (aktuální restock) */
  seedOffers: SeedOffer[];
  /** počasí, které právě mutuje plody */
  weather: Weather | null;
  /** sbírka (deník) hráče */
  journal: Journal | null;
}

interface MyData {
  coinsCount?: number;
  coins?: number;
  garden?: { tileObjects?: Tiles };
  journal?: Journal;
}
interface RawSeed { species?: string; quantity?: number }
interface DirtTile { userSlotIdx?: number; dirtTileIdx?: number }
interface GameMap { cols?: number; globalTileIdxToDirtTile?: Record<string, DirtTile | null> }
interface Inventory { favoritedItemIds?: unknown[] }

interface OwnedDirt { owned: number[] | null; positions: Positions | null }

let ownedTileCache: { key: string | null; dirt: OwnedDirt } = { key: null, dirt: { owned: null, positions: null } };

/** Která políčka hlíny patří hráči (podle mapy a jeho slotu ve hře) a kde na mapě leží. */
export function ownedDirtTiles(map: GameMap | undefined, slotIdx: number): OwnedDirt {
  const key = slotIdx + ":" + (map ? Object.keys(map.globalTileIdxToDirtTile || {}).length + ":" + map.cols : 0);
  if (ownedTileCache.key === key) return ownedTileCache.dirt;
  const dirt: OwnedDirt = { owned: null, positions: null };
  if (map && Number.isInteger(slotIdx) && slotIdx >= 0) {
    const cols = Number(map.cols);
    const positions = new Map<number, { x: number; y: number }>();
    const set: number[] = [];
    for (const [global, meta] of Object.entries(map.globalTileIdxToDirtTile || {})) {
      if (meta?.userSlotIdx !== slotIdx || !Number.isInteger(meta.dirtTileIdx)) continue;
      set.push(meta.dirtTileIdx!);
      // globální index = x + y × šířka mapy
      if (cols > 0) positions.set(meta.dirtTileIdx!, { x: Number(global) % cols, y: Math.floor(Number(global) / cols) });
    }
    if (set.length) dirt.owned = set.sort((a, b) => a - b);
    if (positions.size) dirt.positions = positions;
  }
  ownedTileCache = { key, dirt };
  return dirt;
}

export async function readGame(): Promise<GameSnapshot> {
  const [data, crops, seeds, map, slotIdx, inv, petsA, petsB, players, roomState, mySlot] = await Promise.all([
    readAtom<MyData>("myDataAtom"),
    readAtom<CropItem[]>("myCropInventoryAtom"),
    readAtom<RawSeed[]>("mySeedInventoryAtom"),
    readAtom<GameMap>("mapAtom"),
    readAtom<number>("myUserSlotIdxAtom"),
    readAtom<Inventory>("myInventoryAtom"),
    readAtom<unknown>("myPredictedPetSlotsAtom"),
    readAtom<unknown>("myPrimitivePetSlotsAtom"),
    readAtom<number>("numPlayersAtom"),
    readAtom<unknown>("stateAtom"),
    readAtom<unknown>("myUserSlotAtom"),
  ]);
  const coins = Number(data?.coinsCount ?? data?.coins);
  const seedMap: Record<string, number> = {};
  for (const r of Array.isArray(seeds) ? seeds : []) {
    const sp = String(r?.species || "").trim();
    const q = Math.floor(Number(r?.quantity) || 0);
    if (sp && q > 0) seedMap[sp] = (seedMap[sp] || 0) + q;
  }
  return {
    tiles: data?.garden?.tileObjects || null,
    coins: Number.isFinite(coins) ? coins : null,
    cropInv: Array.isArray(crops) ? crops.length : null,
    cropItems: Array.isArray(crops) ? crops : [],
    favorites: new Set(Array.isArray(inv?.favoritedItemIds) ? inv.favoritedItemIds.map(String) : []),
    seeds: seedMap,
    ...ownedDirtTiles(map, Number(slotIdx)),
    pets: readPets(Array.isArray(petsA) ? petsA : petsB),
    players: clampPlayers(players),
    seedOffers: seedOffers(roomState, mySlot),
    weather: readWeather(roomState),
    journal: data?.journal || null,
  };
}
