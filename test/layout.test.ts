import { describe, expect, it } from "vitest";
import { gardenRows, planRows } from "../src/game/layout";

/** Dvě poloviny 4×3 s uličkou uprostřed; čísla políček jdou po řádcích přes obě poloviny. */
const pos = new Map<number, { x: number; y: number }>();
for (let y = 0; y < 3; y++) for (let x = 0; x < 8; x++) pos.set(y * 8 + x, { x: x < 4 ? x : x + 1, y });
const all = [...pos.keys()];
const rows = gardenRows(all, pos);
const first = (order: string[]) => (left: ReadonlyMap<string, number>) => order.find((sp) => left.get(sp)) ?? null;
const run = (o: { free?: number[]; planted?: Record<number, string>; left: Record<string, number>; order: string[]; trials?: string[] }) => {
  const planted = o.planted ?? {};
  return planRows({
    rows, free: o.free ?? all.filter((t) => !planted[t]), speciesAt: (t) => planted[t] ?? null,
    left: new Map(Object.entries(o.left)), trials: o.trials ?? [], pick: first(o.order),
  });
};
const at = (plan: { tile: number; sp: string }[]) => Object.fromEntries(plan.map((p) => [p.tile, p.sp]));

describe("gardenRows", () => {
  it("splits rows at the path", () => {
    expect(rows).toHaveLength(6);
    expect(rows.slice(0, 2)).toEqual([[0, 1, 2, 3], [4, 5, 6, 7]]);
  });
});

describe("planRows", () => {
  it("gives each row one species", () => {
    const m = at(run({ left: { A: 8, B: 16 }, order: ["A", "B"] }));
    for (const row of rows) expect(new Set(row.map((t) => m[t])).size).toBe(1);
    expect(Object.values(m).filter((s) => s === "A")).toHaveLength(8);
  });
  it("completes a row with the species already growing there, even over a better one", () => {
    const planted = { 0: "B", 1: "B", 2: "B" };
    expect(at(run({ planted, free: [3], left: { A: 5, B: 1 }, order: ["A", "B"] }))).toEqual({ 3: "B" });
  });
  it("uses the best species when the row's own seeds ran out", () => {
    expect(at(run({ planted: { 0: "B", 1: "B" }, free: [2, 3], left: { A: 5 }, order: ["A"] }))).toEqual({ 2: "A", 3: "A" });
  });
  it("puts trial pieces at the very end of the garden but plants them first", () => {
    const plan = run({ left: { A: 30, T: 1 }, order: ["A", "T"], trials: ["T"] });
    expect(plan[0]).toEqual({ tile: 23, sp: "T" });
    expect(plan).toHaveLength(24);
  });
  it("never uses more seeds than available or a tile twice", () => {
    const plan = run({ left: { A: 3, B: 2 }, order: ["A", "B"] });
    expect(plan.map((p) => p.sp)).toEqual(["A", "A", "A", "B", "B"]);
    expect(new Set(plan.map((p) => p.tile)).size).toBe(5);
  });
});
