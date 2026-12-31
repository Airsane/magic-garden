// Úhledná zahrada: v jednom sloupci políček roste jeden druh.
//
// Čistá logika bez socketu a DOM. Sloupec = souvislá svislá řada políček; ulička,
// která ho protíná, ho dělí na dva.

/** index políčka hlíny → souřadnice na mapě */
export type Positions = ReadonlyMap<number, { x: number; y: number }>;

/** Sloupce políček zleva doprava, každý shora dolů. */
export function gardenColumns(tiles: readonly number[], pos: Positions): number[][] {
  const known = tiles.filter((t) => pos.has(t)).map((tile) => ({ tile, ...pos.get(tile)! }));
  known.sort((a, b) => a.x - b.x || a.y - b.y);
  const columns: number[][] = [];
  known.forEach((c, i) => {
    const prev = known[i - 1];
    if (prev && prev.x === c.x && prev.y + 1 === c.y) columns[columns.length - 1]!.push(c.tile);
    else columns.push([c.tile]);
  });
  return columns;
}

export interface ColumnOptions {
  columns: readonly (readonly number[])[];
  free: readonly number[];
  /** co na políčku roste */
  speciesAt: (tile: number) => string | null;
  /** povolené druhy → kolik kusů se smí zasadit */
  left: ReadonlyMap<string, number>;
  /** kusy, které se zasadí jako první, na konec zahrady (jídlo pro mazlíčky, zkušební kusy) */
  trials: readonly string[];
  /** další druh pro sloupec, ve kterém zbývá `need` políček; null = už není co sázet */
  pick: (left: ReadonlyMap<string, number>, need: number) => string | null;
}

/**
 * Které semínko na které políčko:
 *  1. jídlo pro mazlíčky a zkušební kusy na konec zahrady,
 *  2. načaté sloupce doplnit druhem, který v nich už roste,
 *  3. zbylé sloupce zleva, každý jedním druhem podle `pick`.
 */
export function planColumns(o: ColumnOptions): { tile: number; sp: string }[] {
  const left = new Map(o.left);
  const free = new Set(o.free);
  const plan: { tile: number; sp: string }[] = [];
  const put = (tile: number, sp: string) => {
    plan.push({ tile, sp }); free.delete(tile); left.set(sp, left.get(sp)! - 1);
  };
  const freeIn = (column: readonly number[]) => column.filter((t) => free.has(t));

  const fromEnd = o.columns.flat().filter((t) => free.has(t)).reverse();
  for (const sp of o.trials) {
    if (!fromEnd.length) break;
    if ((left.get(sp) || 0) > 0) put(fromEnd.shift()!, sp);
  }

  // nejplnější sloupce první, ať poslední semínka druhu dokončí, co je skoro hotové
  const started = o.columns.flatMap((column) => {
    const counts = new Map<string, number>();
    for (const t of column) { const sp = o.speciesAt(t); if (sp) counts.set(sp, (counts.get(sp) || 0) + 1); }
    return [...counts].map(([sp, n]) => ({ column, sp, n }));
  }).sort((a, b) => b.n - a.n);
  for (const { column, sp } of started) {
    for (const tile of freeIn(column)) if ((left.get(sp) || 0) > 0) put(tile, sp);
  }

  for (const column of o.columns) {
    let sp: string | null = null;
    const tiles = freeIn(column);
    for (const [i, tile] of tiles.entries()) {
      if (!sp || !left.get(sp)) sp = o.pick(left, tiles.length - i);
      if (!sp) return plan;
      put(tile, sp);
    }
  }
  return plan;
}

export interface TreeOptions {
  columns: readonly (readonly number[])[];
  speciesAt: (tile: number) => string | null;
  /** políčka, která jde osázet hned (volná, při předělávání i vykopatelná) */
  usable: (tile: number) => boolean;
  /** políčka, která se časem uvolní sama (jednorázová rostlina) */
  temporary: (tile: number) => boolean;
  /** nejvýdělečnější stromy a keře, od nejlepšího */
  trees: readonly string[];
  left: ReadonlyMap<string, number>;
}

/**
 * Jediný sloupec stromů: která políčka osázet kterým stromem.
 * Rozestavěný sloupec (aspoň dva stejné stromy) se jen doplňuje, druhý se nikdy nezačne,
 * a jednoho druhu nebude v celé zahradě víc, než se vejde do sloupce.
 */
export function planTreeColumn(o: TreeOptions): { tile: number; sp: string }[] {
  const count = (tiles: readonly number[], sp: string) => tiles.filter((t) => o.speciesAt(t) === sp).length;
  const started = o.columns
    .flatMap((column) => o.trees.map((sp) => ({ column, sp, n: count(column, sp) })))
    .filter((x) => x.n >= 2)
    .sort((a, b) => b.n - a.n)[0];
  const sp = started?.sp ?? o.trees.find((x) => (o.left.get(x) || 0) > 0);
  if (!sp) return [];
  const now = (column: readonly number[]) => column.filter(o.usable);
  const room = (column: readonly number[]) => column.filter((t) => o.usable(t) || o.temporary(t) || o.speciesAt(t) === sp).length;
  // řazení je stabilní, takže při shodě vyhraje sloupec nejvíc vlevo
  const column = started?.column ?? [...o.columns].sort((a, b) => room(b) - room(a) || now(b).length - now(a).length)[0];
  if (!column) return [];
  const limit = Math.min(o.left.get(sp) || 0, column.length - count(o.columns.flat(), sp));
  return now(column).slice(0, Math.max(0, limit)).map((tile) => ({ tile, sp }));
}
