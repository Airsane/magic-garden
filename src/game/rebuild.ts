// Předělání farmy: co vykopat, aby v každém řádku rostl jeden druh.
//
// Čistá logika. Kope se jen tam, kde je v batohu čím políčka hned osázet.

export interface RebuildOptions {
  rows: readonly (readonly number[])[];
  /** druh rostliny na políčku; null = žádná rostlina */
  speciesAt: (tile: number) => string | null;
  /** je na políčku cokoli (i dekorace, vejce…)? */
  occupied: (tile: number) => boolean;
  /** smí se rostlina vykopat? */
  diggable: (tile: number) => boolean;
  /** smí se druh podle nastavení sázet? */
  wanted: (species: string) => boolean;
  /** semínka k použití: druh → počet, pořadí = přednost */
  left: ReadonlyMap<string, number>;
}

export interface RebuildPlan {
  dig: { tile: number; sp: string }[];
  plant: { tile: number; sp: string }[];
  /** řádky, které by šlo srovnat, ale chybí na ně semínka */
  skippedRows: number;
}

export function planRebuild(o: RebuildOptions): RebuildPlan {
  const left = new Map(o.left);
  const plan: RebuildPlan = { dig: [], plant: [], skippedRows: 0 };

  // nejjednotnější řádky první – stačí jim nejmíň semínek
  const rows = o.rows.map((row) => {
    const counts = new Map<string, number>();
    for (const t of row) { const sp = o.speciesAt(t); if (sp && o.wanted(sp)) counts.set(sp, (counts.get(sp) || 0) + 1); }
    return { row, own: [...counts.keys()], best: Math.max(0, ...counts.values()) };
  }).sort((a, b) => b.best - a.best);

  for (const { row, own } of rows) {
    const candidates = new Set([...left.keys(), ...own].filter(o.wanted));
    let best: { sp: string; dig: number[] } | null = null;
    for (const sp of candidates) {
      const dig = row.filter((t) => { const s = o.speciesAt(t); return !!s && s !== sp && o.diggable(t); });
      if ((left.get(sp) || 0) < dig.length) continue;
      if (!best || dig.length < best.dig.length) best = { sp, dig };
    }
    if (!best) {
      if (row.some((t) => o.speciesAt(t) && o.diggable(t))) plan.skippedRows++;
      continue;
    }
    const { sp, dig } = best;
    for (const tile of dig) plan.dig.push({ tile, sp: o.speciesAt(tile)! });
    const targets = [...dig, ...row.filter((t) => !o.occupied(t))].slice(0, left.get(sp) || 0);
    for (const tile of targets) plan.plant.push({ tile, sp });
    if (targets.length) left.set(sp, left.get(sp)! - targets.length);
  }
  return plan;
}
