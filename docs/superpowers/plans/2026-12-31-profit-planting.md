# Sázení a nákup podle zisku – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Režim sázení podle zisku, přepínač „nesázet rostliny na víc sklizní“ a nákup jen nejvýnosnějších semínek.

**Architecture:** Čistá logika v `src/game/planting.ts` a `src/game/shop.ts`, napojení ve `farm/plant.ts` a `farm/buy.ts`, UI v záložce Sázení.

**Tech Stack:** TypeScript, esbuild, vitest.

**Spec:** [2026-12-31-profit-planting-design.md](../specs/2026-12-31-profit-planting-design.md)

## Global Constraints

- Žádné nové závislosti, `./build.sh` musí projít; `game/` neimportuje UI ani `state.ts`.
- Výchozí: `plantSkipMulti: false`, `buyBest: true`, `buyBestCount: 3`.

## Review Focus

1. Nic se ještě nenaučilo → zkušební kusy, ne prázdný plán.
2. Nejlepší druh má plný cíl → nekupuje se místo něj horší.
3. Zkušební druh už roste → další zkušební kus se nesází ani nekupuje.
4. Neznámý druh při `plantSkipMulti` → nezasadit.
5. Rezerva semínek platí i pro zkušební kus.

### Task 1: Logika zisku a plánu sázení
- [x] Testy `test/planting.test.ts`, pak `src/game/planting.ts`: `profitRate`, `orderByProfit`, `needsTrial`, `planByProfit`.

### Task 2: Nákup nejlepších druhů
- [x] Testy v `test/shop.test.ts`, pak `BuyOptions.best?: { count, rate, trial, trialTarget }` v `planSeedPurchases`.

### Task 3: Nastavení, napojení, UI, dokumentace
- [x] Testy nastavení a `plantCandidates`; `config.ts`, `farm/plant.ts`, `farm/buy.ts`, `ui/tabs/plant.ts`, README, ARCHITECTURE; `./build.sh`.
