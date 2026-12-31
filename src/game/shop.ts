// Obchod se semínky: co je skladem, co koupit, co opravdu dorazilo.
//
//  • Obchod místnosti: stateAtom → child.data.shops.seed =
//    { restockId, startedAtMs, inventory: [{ species, initialStock }] };
//    restockId null = zavřeno (sklad v datech zůstává).
//  • Obchody podle počasí (rain, snow, thunder, dawn, amber) a sezónní spooky mají stejný
//    tvar, otevřené jsou jen po dobu počasí a prodávají i jiné věci než semínka.
//  • Už koupeno: myUserSlotAtom → data.shopPurchases[obchod] =
//    { restockId, purchases: { [species]: počet } } – platí jen pro stejný
//    restockId (záznam bez restockId je starý formát a platí vždy).
//  • Příkaz: { type: "PurchaseShopItem", shop, viewMode,
//    item: { itemType: "Seed", species }, quantity? } – quantity jen když > 1.

import { plantInfo } from "../data/catalog";

/** Obchody, kde se dají koupit semínka. */
export const SEED_SHOPS = ["seed", "rain", "snow", "thunder", "dawn", "amber", "spooky"] as const;
export type SeedShop = (typeof SEED_SHOPS)[number];

export interface SeedOffer {
  species: string;
  /** zbývá v obchodě pro aktuální restock */
  remaining: number;
  shop: SeedShop;
}

export interface SeedPurchase {
  species: string;
  quantity: number;
  cost: number;
}

export interface BuyOptions {
  coins: number | null;
  coinReserve: number;
  /** semínka v batohu: druh → počet */
  bag: Record<string, number>;
  /** cíl v batohu od každého druhu */
  target: number;
  disabled: readonly string[];
  /** priorita (pořadí sázení) */
  order: readonly string[];
  /** kupovat jen nejvýnosnější druhy (místo `order`) */
  best?: BestOptions;
  /** kolik kusů navíc koupit přednostně (jídlo pro mazlíčky): druh → počet */
  food?: Record<string, number>;
}

export interface BestOptions {
  /** kolik druhů */
  count: number;
  /** zisk za hodinu; null = neznámá doba růstu */
  rate: (species: string) => number | null;
  /** koupit na zkoušku, aby se naučila doba růstu? */
  trial: (species: string) => boolean;
  /** kolik kusů mít v batohu pro zkoušku (rezerva semínek + 1) */
  trialTarget: number;
}

export type ShopViewMode = "list" | "grid";

interface RawShop { restockId?: string | null; inventory?: unknown }
interface RawPurchases { restockId?: string; purchases?: Record<string, unknown> }

export function seedOffers(state: unknown, mySlot: unknown): SeedOffer[] {
  const shops = (state as { child?: { data?: { shops?: Partial<Record<SeedShop, RawShop>> } } } | null)?.child?.data?.shops;
  const purchases = (mySlot as { data?: { shopPurchases?: Partial<Record<SeedShop, RawPurchases>> } } | null)?.data?.shopPurchases;
  const out: SeedOffer[] = [];
  for (const key of SEED_SHOPS) {
    const shop = shops?.[key];
    if (!shop || shop.restockId == null || !Array.isArray(shop.inventory)) continue;
    const entry = purchases?.[key];
    const current = entry && (!("restockId" in entry) || entry.restockId === shop.restockId);
    const bought = (current && entry.purchases) || {};
    for (const it of shop.inventory as { species?: unknown; initialStock?: unknown }[]) {
      const species = typeof it?.species === "string" ? it.species : "";
      const stock = Number(it?.initialStock);
      if (!species || !Number.isFinite(stock)) continue;
      const remaining = Math.max(0, stock - (Number(bought[species]) || 0));
      if (remaining > 0) out.push({ species, remaining, shop: key });
    }
  }
  return out;
}

export function planSeedPurchases(offers: readonly Pick<SeedOffer, "species" | "remaining">[], o: BuyOptions): SeedPurchase[] {
  if (o.coins == null || !Number.isFinite(o.coins)) return [];
  const rank = (sp: string) => { const i = o.order.indexOf(sp); return i < 0 ? Infinity : i; };
  const candidates = offers
    .filter((x) => !o.disabled.includes(x.species))
    .map((x, i) => ({ ...x, i, info: plantInfo(x.species) }))
    .filter((x) => x.info?.harvest === "Single" && x.info.seedPrice != null)
    .sort((a, b) => rank(a.species) - rank(b.species) || a.i - b.i);
  let budget = o.coins - o.coinReserve;
  let wanted = candidates.map((x) => ({ ...x, target: o.target }));
  const { best } = o;
  if (best) {
    const affordable = wanted.filter((x) => x.info!.seedPrice! <= budget);
    // druh s plným cílem v batohu své místo drží, jinak by ho nahradil horší
    const top = affordable
      .map((x) => ({ ...x, rate: best.rate(x.species) ?? 0 }))
      .filter((x) => x.rate > 0)
      .sort((a, b) => b.rate - a.rate)
      .slice(0, best.count);
    const trials = affordable
      .filter((x) => best.trial(x.species))
      .map((x) => ({ ...x, target: Math.min(o.target, best.trialTarget) }));
    wanted = [...top, ...trials];
  }
  const bought = new Map<string, SeedPurchase>();
  const buy = (x: (typeof candidates)[number], want: number) => {
    const price = x.info!.seedPrice!;
    const have = bought.get(x.species)?.quantity ?? 0;
    const quantity = Math.min(x.remaining - have, want - have, Math.floor(budget / price));
    if (quantity <= 0) return;
    bought.set(x.species, { species: x.species, quantity: have + quantity, cost: (have + quantity) * price });
    budget -= quantity * price;
  };
  for (const x of candidates) buy(x, o.food?.[x.species] ?? 0);
  for (const x of wanted) buy(x, x.target - (o.bag[x.species] ?? 0));
  return [...bought.values()];
}

/** Kolik od každého druhu opravdu přibylo (nejvýš tolik, kolik se kupovalo). */
export function confirmPurchases(plan: readonly SeedPurchase[], before: Record<string, number>, after: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of plan) {
    const gained = Math.max(0, (after[p.species] ?? 0) - (before[p.species] ?? 0));
    out[p.species] = Math.min(p.quantity, gained);
  }
  return out;
}

const VIEW_MODE_KEY = /^shop:.*:([^:]+):viewMode$/;

/** Zobrazení obchodu, které si hráč zvolil (hra ho drží v localStorage); jinak "list". */
export function readViewMode(storage: Pick<Storage, "length" | "key" | "getItem"> | null, shop: SeedShop = "seed"): ShopViewMode {
  if (!storage) return "list";
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key || VIEW_MODE_KEY.exec(key)?.[1] !== shop) continue;
      const raw = storage.getItem(key);
      let v: unknown = raw;
      try { v = JSON.parse(raw ?? ""); } catch {}
      if (v === "list" || v === "grid") return v;
    }
  } catch {}
  return "list";
}

export function purchaseCommand(species: string, quantity: number, viewMode: ShopViewMode, shop: SeedShop = "seed"): { type: string } & Record<string, unknown> {
  return {
    type: "PurchaseShopItem",
    shop,
    viewMode,
    item: { itemType: "Seed", species },
    ...(quantity > 1 ? { quantity } : {}),
  };
}
