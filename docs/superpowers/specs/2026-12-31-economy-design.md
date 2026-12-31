# Lepší vydělávání – návrh a plán

**Proč:** skript nekupuje v obchodech podle počasí (nejlepší jednorázová semínka), má starý
katalog a zisk rychlých plodin přeceňuje, protože nestíhá klikat. Schváleno 2026-12-31.

## Přístupy
1. **Data přibalená v katalogu + živý stav ze hry** (vybráno) – nic se za běhu nestahuje, počasí i obchody má hra v `stateAtom`.
2. Stahovat API za běhu – čerstvější data, ale závislost na cizím serveru.
3. Učit se vše ze zahrady – bez dat zvenku, ale pomalé a zkreslené boosty mazlíčků.

## Úkoly
- [x] **Katalog:** `growSeconds`, `regrowSeconds`, `weathers`; záhony (Snowdrop, Enoki) mají průměrný počet plodů. Doba stejně jako ve hře: dorůstání = základ × (1 + stagger / 2), stagger výchozí 1.
- [x] **Zisk** (`game/planting.ts`): `pace` – doba kola je aspoň tak dlouhá, jak dlouho trvá obsloužit celou zahradu.
- [x] **Obchody podle počasí** (`game/shop.ts`, `farm/buy.ts`): `rain/snow/thunder/dawn/amber/spooky`. První nákup v obchodě = 1 kus, po ověření do `weatherTarget`. Po 3 neúspěších se obchod do obnovení stránky vynechá. Semínka s růstem nad `buyMaxGrowH` se nekupují.
- [x] **Čekání na mutaci** (`game/weather.ts`, `farm/weather.ts`): zralý plod se nechá, když `šance/min × přírůstek ceny > zisk políčka/min`, jen do konce `weatherWindow`. Ruční sklizeň nečeká.
- [x] **Investice** (`investments`): stromy a keře podle zisku, s návratností. Nic se nekupuje.
- [x] **Chyby:** prodej při plném batohu, oznámení o mutacích s anti-AFK.

## Co se nedělá
Automatický nákup stromů, vajec a lektvarů; výměna mazlíčků.

## Na co si dát pozor
Neznámý tvar dat → žádný nákup a žádné čekání. Zavřený obchod má `restockId: null`, ale sklad v datech zůstává.
