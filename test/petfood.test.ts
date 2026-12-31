import { describe, expect, it } from "vitest";
import { chooseFood, claimFood, foodNeeds } from "../src/game/petfood";

const items = (...sp: string[]) => sp.map((species) => ({ species }));

describe("pet food", () => {
  it("counts pieces per pet without banned crops and unknown diets", () => {
    const needs = foodNeeds([{ diet: ["Carrot", "Aloe"] }, { diet: [] }, { diet: ["Aloe"] }], 2, ["Aloe"]);
    expect(needs.map((n) => [...n])).toEqual([["Carrot"], ["Carrot"]]);
    expect(foodNeeds(null, 2, [])).toEqual([]);
  });
  it("one piece feeds one pet and a picky pet is not robbed", () => {
    const needs = foodNeeds([{ diet: ["Carrot", "Aloe"] }, { diet: ["Carrot"] }], 1, []);
    expect(claimFood(needs, items("Carrot", "Aloe")).missing).toEqual([]);
    expect(claimFood(needs, items("Carrot", "Beet")).missing).toHaveLength(1);
  });
  it("prefers earlier items and leaves the rest", () => {
    const [a, b, c] = items("Carrot", "Carrot", "Carrot");
    expect([...claimFood(foodNeeds([{ diet: ["Carrot"] }], 2, []), [a!, b!, c!]).claimed]).toEqual([a, b]);
  });
  it("chooses seeds for missing food within stock", () => {
    const needs = foodNeeds([{ diet: ["Carrot", "Aloe"] }], 3, []);
    expect(chooseFood(needs, [["Carrot", 2], ["Beet", 9], ["Aloe", 5]])).toEqual(["Carrot", "Carrot", "Aloe"]);
  });
});
