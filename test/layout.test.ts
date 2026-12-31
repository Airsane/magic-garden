import { describe, expect, it } from "vitest";
import { gardenColumns, planColumns, planTreeColumn } from "../src/game/layout";

/** Dvě poloviny 3×4 s vodorovnou uličkou; čísla políček jdou po sloupcích přes obě poloviny. */
const pos = new Map<number, { x: number; y: number }>();
for (let x = 0; x < 3; x++) for (let y = 0; y < 8; y++) pos.set(x * 8 + y, { x, y: y < 4 ? y : y + 1 });
const all = [...pos.keys()];
const columns = gardenColumns(all, pos);
const first = (order: string[]) => (left: ReadonlyMap<string, number>) => order.find((sp) => left.get(sp)) ?? null;
const run = (o: { free?: number[]; planted?: Record<number, string>; left: Record<string, number>; order: string[]; trials?: string[] }) => {
  const planted = o.planted ?? {};
  return planColumns({
    columns, free: o.free ?? all.filter((t) => !planted[t]), speciesAt: (t) => planted[t] ?? null,
    left: new Map(Object.entries(o.left)), trials: o.trials ?? [], pick: first(o.order),
  });
};
const at = (plan: { tile: number; sp: string }[]) => Object.fromEntries(plan.map((p) => [p.tile, p.sp]));

describe("gardenColumns", () => {
  it("splits columns at the path", () => {
    expect(columns).toHaveLength(6);
    expect(columns.slice(0, 2)).toEqual([[0, 1, 2, 3], [4, 5, 6, 7]]);
  });
});

describe("planColumns", () => {
  it("gives each column one species", () => {
    const m = at(run({ left: { A: 8, B: 16 }, order: ["A", "B"] }));
    for (const column of columns) expect(new Set(column.map((t) => m[t])).size).toBe(1);
    expect(Object.values(m).filter((s) => s === "A")).toHaveLength(8);
  });
  it("completes a column with the species already growing there, even over a better one", () => {
    const planted = { 0: "B", 1: "B", 2: "B" };
    expect(at(run({ planted, free: [3], left: { A: 5, B: 1 }, order: ["A", "B"] }))).toEqual({ 3: "B" });
  });
  it("uses the best species when the column's own seeds ran out", () => {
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

describe("planTreeColumn", () => {
  const plan = (planted: Record<number, string>, left: Record<string, number>, dig: number[] = []) => planTreeColumn({
    columns, speciesAt: (t) => planted[t] ?? null, trees: ["D", "L"], left: new Map(Object.entries(left)),
    usable: (t) => !planted[t] || dig.includes(t), temporary: (t) => planted[t] === "A",
  });
  const fill = (tiles: number[], sp: string) => Object.fromEntries(tiles.map((t) => [t, sp]));
  it("plants one column of the best tree and no more", () => {
    expect(at(plan({}, { D: 20, L: 20 }))).toEqual(fill([0, 1, 2, 3], "D"));
    expect(plan(fill([0, 1, 2, 3], "D"), { D: 20, L: 20 })).toEqual([]);
  });
  it("completes a started column, never starts another", () => {
    expect(at(plan(fill([8, 9], "L"), { D: 20, L: 1 }))).toEqual({ 10: "L" });
    expect(plan(fill([8, 9], "L"), { D: 20 })).toEqual([]);
  });
  it("prefers a column that will become free over one blocked for good", () => {
    const planted = { ...fill(all, "X"), ...fill([12, 13, 14, 15], "A"), 0: "" };
    expect(plan(planted, { D: 9 })).toEqual([]);
    delete (planted as Record<number, string>)[13];
    expect(at(plan(planted, { D: 9 }))).toEqual({ 13: "D" });
  });
  it("counts the same trees elsewhere and usable tiles", () => {
    expect(plan({ 0: "D", 4: "D", 8: "D" }, { D: 9 })).toHaveLength(1);
    expect(plan(fill(all, "A"), { D: 9 }, [16, 17, 18, 19]).map((p) => p.tile)).toEqual([16, 17, 18, 19]);
  });
});
