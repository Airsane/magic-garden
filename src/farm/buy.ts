// Nákup semínek jednorázových rostlin do cíle v batohu (keře a stromy nikdy).

import { S } from "../config";
import { plantInfo } from "../data/catalog";
import { chooseFood, claimFood } from "../game/petfood";
import { needsTrial, profitRate } from "../game/planting";
import { readGame, type GameSnapshot } from "../game/reader";
import { confirmPurchases, planSeedPurchases } from "../game/shop";
import { addLog } from "../log";
import { cmdBuySeed } from "../net/commands";
import { renderLive, state } from "../state";
import { session } from "../stats";
import { countBy, sleep } from "../util/misc";
import { foodToPlant, missingFood } from "./petfood";
import { mayPlant, profitContext } from "./plant";

/** Koupí semínka podle plánu. Vrací počet kusů, které opravdu přibyly do batohu. */
export async function doBuy(game: GameSnapshot, force: boolean): Promise<number> {
  if (!force && (!S.buyOn || Date.now() < state.backoffBuy)) return 0;
  const ctx = profitContext(game);
  // jídlo pro mazlíčky, které neroste ani na něj není semínko v batohu
  const planted = foodToPlant(game, new Map(Object.entries(game.seeds)
    .filter(([sp, n]) => mayPlant(sp) && n > S.seedReserve).map(([sp, n]) => [sp, n - S.seedReserve])));
  const missing = missingFood(game);
  const stillMissing = claimFood(missing, planted.map((species) => ({ species }))).missing;
  const food = countBy(chooseFood(stillMissing, game.seedOffers
    .filter((x) => plantInfo(x.species)?.harvest === "Single" && !S.buyDisabled.includes(x.species) && mayPlant(x.species))
    .sort((a, b) => (plantInfo(a.species)?.seedPrice ?? Infinity) - (plantInfo(b.species)?.seedPrice ?? Infinity))
    .map((x) => [x.species, x.remaining] as const)), (sp) => sp);
  // rezerva semínek se nesází, takže se musí dokoupit i ta
  for (const sp of Object.keys(food)) food[sp]! += Math.max(0, S.seedReserve - (game.seeds[sp] ?? 0));
  const plan = planSeedPurchases(game.seedOffers, {
    coins: game.coins, coinReserve: S.buyCoinReserve, bag: game.seeds,
    target: S.buyTarget, disabled: S.buyDisabled, order: S.plantOrder, food,
    best: S.buyBest ? {
      count: S.buyBestCount,
      rate: (sp) => profitRate(sp, ctx),
      // co se nesmí sázet, to by se nikdy nenaučilo
      trial: (sp) => needsTrial(sp, ctx) && mayPlant(sp),
      trialTarget: S.seedReserve + 1,
    } : undefined,
  });
  if (!plan.length) {
    if (force) addLog("Nic ke koupi – obchod nemá vhodná semínka, v batohu jich je dost nebo chybí mince", "warn");
    return 0;
  }

  state.status = `Kupuji ${plan.length} druhů…`; renderLive();
  let sent = 0;
  for (const p of plan) {
    if (!cmdBuySeed(p.species, p.quantity)) { state.status = "Není spojení se hrou"; break; }
    sent++;
    await sleep(S.gapMs);
  }
  if (!sent) return 0;

  // Ověření: co opravdu přibylo do batohu.
  await sleep(800);
  const after = await readGame();
  const got = confirmPurchases(plan.slice(0, sent), game.seeds, after.seeds);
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
