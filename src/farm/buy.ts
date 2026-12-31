// Nákup semínek jednorázových rostlin do cíle v batohu (keře a stromy nikdy).

import { S } from "../config";
import { plantInfo } from "../data/catalog";
import { chooseFood, claimFood } from "../game/petfood";
import { needsTrial, profitRate } from "../game/planting";
import { readGame, type GameSnapshot } from "../game/reader";
import { confirmPurchases, planSeedPurchases, SEED_SHOPS, type SeedPurchase, type SeedShop } from "../game/shop";
import { addLog } from "../log";
import { cmdBuySeed } from "../net/commands";
import { renderLive, state } from "../state";
import { session } from "../stats";
import { countBy, sleep } from "../util/misc";
import { foodToPlant, missingFood } from "./petfood";
import { mayPlant, profitContext } from "./plant";

/** Po kolika neúspěšných nákupech se obchod podle počasí do obnovení stránky vynechá. */
const MAX_SHOP_FAILS = 3;
/** Obchody podle počasí, ve kterých už nákup prošel (do té doby se kupuje jen jeden kus na zkoušku). */
const provenShops = new Set<SeedShop>();
const shopFails = new Map<SeedShop, number>();

type ShopPurchase = SeedPurchase & { shop: SeedShop };

/** Zásoba z obchodů podle počasí: otevřené jsou jen pár minut, proto vlastní (vyšší) cíl. */
function planWeatherShops(game: GameSnapshot, rate: (sp: string) => number | null): ShopPurchase[] {
  if (!S.buyWeather) return [];
  const out: ShopPurchase[] = [];
  let coins = game.coins;
  for (const shop of SEED_SHOPS) {
    if (shop === "seed" || (shopFails.get(shop) ?? 0) >= MAX_SHOP_FAILS) continue;
    let plan = planSeedPurchases(game.seedOffers.filter((x) => x.shop === shop && mayPlant(x.species)), {
      coins, coinReserve: S.buyCoinReserve, bag: game.seeds, target: S.weatherTarget, disabled: S.buyDisabled, order: [],
      best: { count: S.buyBestCount, rate, trial: () => false, trialTarget: 0 },
    });
    if (!provenShops.has(shop)) plan = plan.slice(0, 1).map((p) => ({ ...p, quantity: 1, cost: p.cost / p.quantity }));
    if (coins != null) coins -= plan.reduce((a, p) => a + p.cost, 0);
    out.push(...plan.map((p) => ({ ...p, shop })));
  }
  return out;
}

/** Zapamatuje si, ve kterých obchodech podle počasí nákup prošel. */
function noteWeatherShops(plan: readonly ShopPurchase[], got: Record<string, number>): void {
  for (const shop of new Set(plan.map((p) => p.shop))) {
    if (shop === "seed") continue;
    if (plan.some((p) => p.shop === shop && got[p.species]! > 0)) { provenShops.add(shop); shopFails.delete(shop); continue; }
    const n = (shopFails.get(shop) ?? 0) + 1;
    shopFails.set(shop, n);
    if (n === MAX_SHOP_FAILS) addLog(`Nákup v obchodě „${shop}“ neprochází, do obnovení stránky ho vynechám`, "warn");
  }
}

/** Koupí semínka podle plánu. Vrací počet kusů, které opravdu přibyly do batohu. */
export async function doBuy(game: GameSnapshot, force: boolean): Promise<number> {
  if (!force && (!S.buyOn || Date.now() < state.backoffBuy)) return 0;
  const ctx = profitContext(game);
  const seedShop = game.seedOffers.filter((x) => x.shop === "seed");
  // jídlo pro mazlíčky, které neroste ani na něj není semínko v batohu
  const planted = foodToPlant(game, new Map(Object.entries(game.seeds)
    .filter(([sp, n]) => mayPlant(sp) && n > S.seedReserve).map(([sp, n]) => [sp, n - S.seedReserve])));
  const missing = missingFood(game);
  const stillMissing = claimFood(missing, planted.map((species) => ({ species }))).missing;
  const food = countBy(chooseFood(stillMissing, seedShop
    .filter((x) => plantInfo(x.species)?.harvest === "Single" && !S.buyDisabled.includes(x.species) && mayPlant(x.species))
    .sort((a, b) => (plantInfo(a.species)?.seedPrice ?? Infinity) - (plantInfo(b.species)?.seedPrice ?? Infinity))
    .map((x) => [x.species, x.remaining] as const)), (sp) => sp);
  // rezerva semínek se nesází, takže se musí dokoupit i ta
  for (const sp of Object.keys(food)) food[sp]! += Math.max(0, S.seedReserve - (game.seeds[sp] ?? 0));
  const rate = (sp: string) => {
    const { grow } = ctx.timesOf(sp);
    return S.buyMaxGrowH > 0 && grow != null && grow > S.buyMaxGrowH * 3600 ? null : profitRate(sp, ctx);
  };
  const weatherPlan = planWeatherShops(game, rate);
  const seedPlan = planSeedPurchases(seedShop, {
    coins: game.coins == null ? null : game.coins - weatherPlan.reduce((a, p) => a + p.cost, 0), coinReserve: S.buyCoinReserve, bag: game.seeds,
    target: S.buyTarget, disabled: S.buyDisabled, order: S.plantOrder, food,
    best: S.buyBest ? {
      count: S.buyBestCount,
      rate,
      // co se nesmí sázet, to by se nikdy nenaučilo
      trial: (sp) => needsTrial(sp, ctx) && mayPlant(sp),
      trialTarget: S.seedReserve + 1,
    } : undefined,
  });
  const plan: ShopPurchase[] = [...weatherPlan, ...seedPlan.map((p) => ({ ...p, shop: "seed" as const }))];
  if (!plan.length) {
    if (force) addLog("Nic ke koupi – obchod nemá vhodná semínka, v batohu jich je dost nebo chybí mince", "warn");
    return 0;
  }

  state.status = `Kupuji ${plan.length} druhů…`; renderLive();
  let sent = 0;
  for (const p of plan) {
    if (!cmdBuySeed(p.species, p.quantity, p.shop)) { state.status = "Není spojení se hrou"; break; }
    sent++;
    await sleep(S.gapMs);
  }
  if (!sent) return 0;

  // Ověření: co opravdu přibylo do batohu.
  await sleep(800);
  const after = await readGame();
  const got = confirmPurchases(plan.slice(0, sent), game.seeds, after.seeds);
  noteWeatherShops(plan.slice(0, sent), got);
  const done = Object.entries(got).filter(([, n]) => n > 0);
  const total = done.reduce((a, [, n]) => a + n, 0);
  if (!total) {
    state.backoffBuy = Date.now() + 60_000;
    addLog("Nákup neprošel, pauza 1 min", "warn");
    return 0;
  }
  session.seedsBought += total;
  session.seedCoins += done.reduce((a, [sp, n]) => a + n * (plantInfo(sp)?.seedPrice ?? 0), 0);
  addLog("🛒 " + done.map(([sp, n]) => `${n}× ${sp}`).join(", "));
  return total;
}
