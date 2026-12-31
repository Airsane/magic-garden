// Záložka "Sázení": režim, rezerva a pořadí (priorita) semínek.

import { S, save } from "../../config";
import { plantInfo } from "../../data/catalog";
import { plantCandidates, profitContext, skippedAsMulti, topTrees } from "../../farm/plant";
import { gardenPlants } from "../../farm/petfood";
import { rebuildFarm } from "../../farm/rebuild";
import type { GardenSummary } from "../../game/garden";
import { orderByProfit, profitRate } from "../../game/planting";
import { state } from "../../state";
import { session } from "../../stats";
import { esc, fmt, fmtShort } from "../../util/format";
import { toggleIn } from "../../util/misc";
import { drawToggleChips } from "../chips";
import type { TabView } from "../tab";
import { bars, cb, num, row } from "../templates";

function plantLiveHTML(sum: GardenSummary | null): string {
  const game = state.game;
  const total = Object.values(game.seeds || {}).reduce((a, b) => a + b, 0);
  return `
      <h4>Přehled</h4>
      ${row("Volná políčka", sum?.empty != null ? `${fmt(sum.empty)} z ${fmt(sum.owned)}` : game.tiles ? "mapa se načítá…" : "–")}
      ${row("Semínek v batohu", fmt(total))}
      ${row("Zasazeno v relaci", fmt(session.planted))}
      ${row("Koupeno v relaci", `${fmt(session.seedsBought)} ks · ${fmtShort(session.seedCoins)} 🪙`)}
      ${Object.keys(session.plantedSpecies).length ? "<h4>Nejvíc zasazeno</h4>" + bars(session.plantedSpecies, 4) : ""}`;
}

/** Seznam semínek s checkboxem (sázet/nesázet) a šipkami pro pořadí, v režimu podle zisku s mincemi za hodinu. */
function drawSeeds(root: HTMLElement): void {
  const box = root.querySelector<HTMLElement>("[data-seeds]");
  if (!box) return;
  const seeds = state.game.seeds || {};
  plantCandidates(seeds); // doplní nové druhy do pořadí
  const byProfit = S.plantMode === "profit";
  const ctx = profitContext(state.game);
  const order = byProfit ? orderByProfit(S.plantOrder, ctx) : S.plantOrder;
  const rates = byProfit ? order.map((sp) => { const r = profitRate(sp, ctx); return r == null ? "? / h" : fmtShort(r) + " / h"; }) : [];
  const trees = topTrees(state.game);
  const key = [S.plantMode, S.plantSkipMulti, trees.join(","), rates.join("|")].join("#") + "#" + order.join("|") + "#" + S.plantDisabled.join("|") + "#" + order.map((s) => seeds[s] || 0).join(",");
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  if (!order.length) { box.innerHTML = `<div class="muted">V batohu nemáš žádná semínka</div>`; return; }
  box.innerHTML = order.map((sp, i) => {
    const q = seeds[sp] || 0;
    const on = !S.plantDisabled.includes(sp);
    const skipped = skippedAsMulti(sp);
    const right = byProfit
      ? ""
      : `<span class="mv" data-up="${i}" title="Výš">▲</span><span class="mv" data-down="${i}" title="Níž">▼</span>`;
    const note = skipped ? (trees.includes(sp) ? "🌳 1 sloupec" : "nesází se") : rates[i];
    return `<div class="sp">
        <input type="checkbox" data-en="${esc(sp)}"${on ? " checked" : ""}>
        <span class="n"${q && (!skipped || trees.includes(sp)) ? "" : ' style="opacity:.45"'}>${i + 1}. ${esc(sp)}</span>
        ${note ? `<span class="q">${note}</span>` : ""}
        <span class="q">${fmt(q)} ks</span>${right}</div>`;
  }).join("") + `<div class="muted" style="font-size:10.5px;margin-top:4px">Druhy bez semínek se přeskočí.${byProfit ? " Počítá i s tím, jak rychle skript stíhá sklízet a sázet. „?“ = dobu růstu neznám, jednorázový druh nejdřív zkusím v jednom kuse." : ""}</div>`;

  const redraw = () => { save(); box.dataset.key = ""; drawSeeds(root); };
  box.querySelectorAll<HTMLInputElement>("[data-en]").forEach((c) => c.addEventListener("change", () => {
    S.plantDisabled = toggleIn(S.plantDisabled, c.dataset.en!);
    redraw();
  }));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j]!, order[i]!];
    redraw();
  };
  box.querySelectorAll<HTMLElement>("[data-up]").forEach((b) => b.addEventListener("click", () => move(+b.dataset.up!, -1)));
  box.querySelectorAll<HTMLElement>("[data-down]").forEach((b) => b.addEventListener("click", () => move(+b.dataset.down!, 1)));
}

/** Štítky "nekupovat": jednorázová semínka, která má obchod teď skladem. */
function drawBuyChips(root: HTMLElement): void {
  drawToggleChips({
    box: root.querySelector('[data-chips="buyDisabled"]'),
    list: "buyDisabled",
    all: new Set([
      ...state.game.seedOffers.map((o) => o.species).filter((sp) => plantInfo(sp)?.harvest === "Single"),
      ...S.buyDisabled,
    ]),
    emptyText: "Obchod teď nemá jednorázová semínka",
    redraw: () => drawBuyChips(root),
  });
}

/** Štítky "nikdy nevykopat": druhy, které teď rostou. */
function drawDigChips(root: HTMLElement): void {
  drawToggleChips({
    box: root.querySelector('[data-chips="digProtected"]'),
    list: "digProtected",
    all: new Set([...gardenPlants(state.game).map((p) => p.species), ...S.digProtected]),
    emptyText: "Zahrada je prázdná",
    redraw: () => drawDigChips(root),
  });
}

export const plantTab: TabView = {
  icon: "🌱",
  title: "Sázení",
  form: () => `
        <h4>Jak sázet</h4>
        <label class="f">Režim<select data-k="plantMode">
          <option value="priority">Podle priority</option>
          <option value="rotate">Střídat druhy</option>
          <option value="profit">Podle zisku</option></select></label>
        ${cb("plantSkipMulti", "Nesázet rostliny na víc sklizní (stromy, keře…)")}
        ${cb("treeColumn", "Výjimka: 1 sloupec nejvýdělečnějšího stromu 🌳")}
        <div class="muted" style="font-size:10.5px">Z 10 nejvýdělečnějších stromů a keřů zasadím ten nejlepší, na který máš semínka. Druhý sloupec nezačnu. Semínka stromů si kupuješ sám. Funguje jen se sázením do sloupců.</div>
        ${cb("plantRows", "Sázet do sloupců (jeden sloupec = jeden druh)")}
        <div class="muted" style="font-size:10.5px">Načatý sloupec se doplní stejným druhem, i když je jiný výš v pořadí.</div>
        ${num("seedReserve", "Nechat v batohu (ks)", 0)}
        <h4>Semínka · pořadí sázení</h4>
        <div data-seeds></div>
        <div class="btns"><button class="btn" data-run="plant">🌱 Zasadit teď</button></div>
        <h4>Předělat farmu lopatou</h4>
        ${cb("digMulti", "Smí vykopat i stromy a keře (víc sklizní)")}
        <h4>Nikdy nevykopat <span class="muted" style="text-transform:none;letter-spacing:0">(klikni)</span></h4>
        <div class="chips" data-chips="digProtected"></div>
        <div class="btns"><button class="btn" data-rebuild>⛏ Předělat farmu…</button></div>
        <div class="muted" style="font-size:10.5px">Vykope, co ruší sloupce, a hned osází. Nejdřív ukáže seznam a zeptá se. Zralé, zmutované a preserved plody, rostliny s neprodejným semínkem a jídlo pro mazlíčky nechá být.</div>
        <h4>Nákup semínek</h4>
        ${cb("buyOn", "Kupovat semínka (jen jednorázové rostliny)")}
        ${cb("buyBest", "Kupovat jen nejvýdělečnější")}
        ${num("buyBestCount", "Kolik nejvýdělečnějších druhů", 1)}
        ${num("buyTarget", "Držet v batohu (ks od druhu)", 1)}
        ${num("buyMaxGrowH", "Nekupovat, co roste déle než (h)", 0)}
        ${num("buyCoinReserve", "Nechat si mincí", 0)}
        <div class="muted" style="font-size:10.5px">Limit růstu platí pro nejvýdělečnější semínka, 0 = bez omezení.</div>
        <h4>Obchody podle počasí</h4>
        ${cb("buyWeather", "Kupovat i v nich (sníh, bouřka, úsvit…)")}
        ${num("weatherTarget", "Zásobit se do (ks od druhu)", 1)}
        <div class="muted" style="font-size:10.5px">Otevřené jsou jen, dokud počasí trvá. Vybírám vždy nejvýdělečnější druhy, první nákup je jeden kus na zkoušku. Platí jen se zapnutým nákupem. Aby se zasadily přednostně, nastav režim „Podle zisku“.</div>
        <h4>Nekupovat <span class="muted" style="text-transform:none;letter-spacing:0">(klikni)</span></h4>
        <div class="chips" data-chips="buyDisabled"></div>
        <div class="btns"><button class="btn" data-run="buy">🛒 Koupit teď</button></div>
        <div class="muted" style="font-size:10.5px">Keře a stromy (víc sklizní) se nekupují nikdy.</div>`,
  bindForm(box) {
    box.querySelector("[data-rebuild]")?.addEventListener("click", () => {
      if (state.rebuilding) { state.rebuilding = false; return; }
      rebuildFarm((text) => confirm(text));
    });
  },
  live({ live, root, sum, statusHTML }) {
    const dig = root.querySelector<HTMLElement>("[data-rebuild]");
    const label = state.rebuilding ? "⏹ Zastavit" : "⛏ Předělat farmu…";
    if (dig && dig.textContent !== label) dig.textContent = label;
    drawDigChips(root);
    live.innerHTML = plantLiveHTML(sum) + statusHTML;
    drawSeeds(root);
    drawBuyChips(root);
  },
};
