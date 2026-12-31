// Předělání farmy lopatou: vykope, co ruší sloupce, a hned osází prázdná místa.
//
// Vykopání nejde vrátit, proto se spouští jen ručně, po potvrzení přesného seznamu,
// a každá rostlina se těsně před vykopáním znovu zkontroluje. Nikdy se nekope
// rostlina se zralým, zmutovaným nebo preserved plodem, druh, jehož semínko nejde
// koupit, ani jídlo pro mazlíčky.

import { S } from "../config";
import { plantInfo } from "../data/catalog";
import type { TileObject } from "../game/garden";
import { gardenColumns } from "../game/layout";
import { orderByProfit } from "../game/planting";
import { planRebuild } from "../game/rebuild";
import { readGame, type GameSnapshot } from "../game/reader";
import { addLog } from "../log";
import { cmdDig } from "../net/commands";
import { renderLive, state } from "../state";
import { fmtShort } from "../util/format";
import { countBy, sleep } from "../util/misc";
import { foodToPlant, plantsKeptForPets } from "./petfood";
import { doPlant, mayPlant, plantCandidates, plantSeeds, profitContext, topTrees, treePlan } from "./plant";

/** Smí se rostlina vykopat (bez ohledu na mazlíčky)? */
export function isDiggable(o: TileObject | null | undefined, now: number): boolean {
  if (o?.objectType !== "plant" || !o.species || S.digProtected.includes(o.species)) return false;
  const p = plantInfo(o.species);
  if (!p || p.seedPrice == null || (p.harvest === "Multiple" && !S.digMulti)) return false;
  // bez načtených plodů nevíme, co by se zničilo
  if (!Array.isArray(o.slots)) return false;
  return o.slots.every((s) => !s || (
    (!s.species || plantInfo(s.species)?.seedPrice != null) &&
    !(Array.isArray(s.mutations) && s.mutations.length) && s.preserved !== true && Number(s.endTime) > now));
}

/** Políčka, na kterých se smí kopat. */
function diggableTiles(game: GameSnapshot): Set<number> {
  const now = Date.now();
  // stromy s výjimkou se nekopou nikdy
  const trees = new Set(topTrees(game));
  const can = (t: number) => isDiggable(game.tiles?.[t], now) && !trees.has(game.tiles![t]!.species!);
  const kept = plantsKeptForPets(game, (t) => !can(t));
  return new Set((game.owned || []).filter((t) => can(t) && !kept.has(t)));
}

function makePlan(game: GameSnapshot) {
  const cands = plantCandidates(game.seeds);
  const order = S.plantMode === "profit" ? orderByProfit(cands, profitContext(game)) : cands;
  const left = new Map(order.map((sp) => [sp, game.seeds[sp]! - S.seedReserve]));
  // semínka na jídlo, které na poli chybí, nechat na závěrečné sázení
  for (const sp of foodToPlant(game, left)) left.set(sp, left.get(sp)! - 1);
  const can = diggableTiles(game);
  const trees = treePlan(game, game.positions!, (t) => !game.tiles?.[t] || can.has(t));
  const treeTiles = new Set(trees.map((p) => p.tile));
  const plan = planRebuild({
    columns: gardenColumns(game.owned!, game.positions!).map((column) => column.filter((t) => !treeTiles.has(t))),
    speciesAt: (t) => { const o = game.tiles?.[t]; return o?.objectType === "plant" ? o.species || "?" : null; },
    occupied: (t) => !!game.tiles?.[t],
    diggable: (t) => can.has(t),
    wanted: mayPlant,
    left,
  });
  // sloupec stromů má přednost
  plan.dig.unshift(...trees.filter((p) => game.tiles?.[p.tile]).map((p) => ({ tile: p.tile, sp: game.tiles![p.tile]!.species! })));
  plan.plant.unshift(...trees);
  return plan;
}

const list = (items: { sp: string }[]) =>
  Object.entries(countBy(items, (x) => x.sp)).sort((a, b) => b[1] - a[1]).map(([sp, n]) => `${n}× ${sp}`).join(", ");

/** `ask` dostane text s přesným seznamem; bez souhlasu se nic nevykope. */
export async function rebuildFarm(ask: (text: string) => boolean): Promise<void> {
  if (state.running) { addLog("Farma zrovna pracuje, zkus to za chvilku", "warn"); return; }
  state.running = true;
  try {
    let game = await readGame();
    if (!game.tiles || !game.owned || !game.positions) { addLog("Mapa zahrady se ještě nenačetla", "warn"); return; }
    if (S.petReserve > 0 && !game.pets) { addLog("Mazlíčci se ještě nenačetli – nevím, jaké jídlo jim nechat", "warn"); return; }

    const plan = makePlan(game);
    if (!plan.dig.length) {
      addLog(plan.skippedColumns
        ? `⛏ Nekopu – na srovnání ${plan.skippedColumns} sloupců chybí semínka jednoho druhu`
        : "⛏ Není co předělat – zbylé rostliny jsou chráněné nebo už tvoří sloupce", "warn");
      return;
    }
    const cost = plan.dig.reduce((a, d) => a + (plantInfo(d.sp)?.seedPrice ?? 0), 0);
    const unknown = (game.pets || []).filter((p) => !p.diet.length).map((p) => p.name);
    const ok = ask(
      `Vykopat ${plan.dig.length} rostlin? Nejde to vrátit.\n\n${list(plan.dig)}\n(semínka za ${fmtShort(cost)} mincí)\n\n` +
      `Místo nich a na volná políčka zasadím: ${list(plan.plant)}` +
      (plan.skippedColumns ? `\n\n${plan.skippedColumns} sloupců nechám být, chybí na ně semínka.` : "") +
      (unknown.length ? `\n\nPozor: nevím, co jí ${unknown.join(", ")}, jejich jídlo nemůžu ohlídat.` : ""));
    if (!ok) { addLog("⛏ Předělání zrušeno"); return; }

    state.rebuilding = true;
    const sent: typeof plan.dig = [];
    for (const d of plan.dig) {
      if (!state.rebuilding) { addLog("⛏ Kopání zastaveno", "warn"); break; }
      // mezitím mohl plod dozrát, zmutovat nebo se změnit mazlíčci
      game = await readGame();
      if (S.petReserve > 0 && !game.pets) { addLog("⛏ Zastaveno – vypadla data mazlíčků", "warn"); break; }
      if (game.tiles?.[d.tile]?.species !== d.sp || !diggableTiles(game).has(d.tile)) continue;
      state.status = `Kopu ${sent.length + 1}/${plan.dig.length}…`; renderLive();
      if (!cmdDig(d.tile)) { state.status = "Není spojení se hrou"; break; }
      sent.push(d);
      await sleep(S.gapMs);
      if (sent.length === 1) {
        // první kus ověřit, než se pošle zbytek
        await sleep(800);
        if ((await readGame()).tiles?.[d.tile]) { addLog("⛏ Vykopání neprošlo – máš lopatu?", "warn"); return; }
      }
    }
    await sleep(800);
    game = await readGame();
    if (!game.tiles) return;
    const dug = sent.filter((d) => !game.tiles![d.tile]);
    if (dug.length) addLog(`⛏ Vykopáno: ${list(dug)}`);
    if (!state.rebuilding) return;

    const seeds = { ...game.seeds };
    await plantSeeds(plan.plant.filter((p) => !game.tiles![p.tile] && (seeds[p.sp] || 0) > S.seedReserve && seeds[p.sp]!-- > 0), () => state.rebuilding);
    if (state.rebuilding) await doPlant(await readGame(), true);
    state.status = `Hotovo: ${dug.length} vykopáno`;
  } catch (e) {
    console.error("[AutoFarm]", e);
    state.status = "Chyba – viz konzole (F12)";
  } finally {
    state.rebuilding = false;
    state.running = false;
    renderLive();
  }
}
