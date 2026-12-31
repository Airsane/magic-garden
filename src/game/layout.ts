// Úhledná zahrada: v jednom řádku políček roste jeden druh.
//
// Čistá logika bez socketu a DOM. Řádek = souvislá vodorovná řada políček, ulička
// uprostřed zahrady ho dělí na dva.

/** index políčka hlíny → souřadnice na mapě */
export type Positions = ReadonlyMap<number, { x: number; y: number }>;

/** Řádky políček shora dolů a zleva doprava. */
export function gardenRows(tiles: readonly number[], pos: Positions): number[][] {
  const known = tiles.filter((t) => pos.has(t)).map((tile) => ({ tile, ...pos.get(tile)! }));
  known.sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: number[][] = [];
  known.forEach((c, i) => {
    const prev = known[i - 1];
    if (prev && prev.y === c.y && prev.x + 1 === c.x) rows[rows.length - 1]!.push(c.tile);
    else rows.push([c.tile]);
  });
  return rows;
}

export interface RowOptions {
  rows: readonly (readonly number[])[];
  free: readonly number[];
  /** co na políčku roste */
  speciesAt: (tile: number) => string | null;
  /** povolené druhy → kolik kusů se smí zasadit */
  left: ReadonlyMap<string, number>;
  /** kusy, které se zasadí jako první, na konec zahrady (jídlo pro mazlíčky, zkušební kusy) */
  trials: readonly string[];
  /** další druh pro prázdný řádek; null = už není co sázet */
  pick: (left: ReadonlyMap<string, number>) => string | null;
}

/**
 * Které semínko na které políčko:
 *  1. jídlo pro mazlíčky a zkušební kusy na konec zahrady,
 *  2. načaté řádky doplnit druhem, který v nich už roste,
 *  3. zbylé řádky od shora, každý jedním druhem podle `pick`.
 */
export function planRows(o: RowOptions): { tile: number; sp: string }[] {
  const left = new Map(o.left);
  const free = new Set(o.free);
  const plan: { tile: number; sp: string }[] = [];
  const put = (tile: number, sp: string) => {
    plan.push({ tile, sp }); free.delete(tile); left.set(sp, left.get(sp)! - 1);
  };
  const freeIn = (row: readonly number[]) => row.filter((t) => free.has(t));

  const fromEnd = o.rows.flat().filter((t) => free.has(t)).reverse();
  for (const sp of o.trials) {
    if (!fromEnd.length) break;
    if ((left.get(sp) || 0) > 0) put(fromEnd.shift()!, sp);
  }

  // nejplnější řádky první, ať poslední semínka druhu dokončí, co je skoro hotové
  const started = o.rows.flatMap((row) => {
    const counts = new Map<string, number>();
    for (const t of row) { const sp = o.speciesAt(t); if (sp) counts.set(sp, (counts.get(sp) || 0) + 1); }
    return [...counts].map(([sp, n]) => ({ row, sp, n }));
  }).sort((a, b) => b.n - a.n);
  for (const { row, sp } of started) {
    for (const tile of freeIn(row)) if ((left.get(sp) || 0) > 0) put(tile, sp);
  }

  for (const row of o.rows) {
    let sp: string | null = null;
    for (const tile of freeIn(row)) {
      if (!sp || !left.get(sp)) sp = o.pick(left);
      if (!sp) return plan;
      put(tile, sp);
    }
  }
  return plan;
}
