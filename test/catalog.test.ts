import { describe, expect, it } from "vitest";
import { allPlants, mutationInfo, plantInfo, weatherInfo } from "../src/data/catalog";

describe("catalog", () => {
  it("reads a single-harvest plant", () => {
    expect(plantInfo("Carrot")).toEqual({ species: "Carrot", name: "Carrot", seedPrice: 10, sellPrice: 20, maxSize: 3, harvest: "Single", slots: 1, growSeconds: 4, regrowSeconds: null });
  });
  it("reads a multi-harvest plant", () => {
    expect(plantInfo("Apple")).toMatchObject({ seedPrice: 500, sellPrice: 800, maxSize: 2, harvest: "Multiple", slots: 7, growSeconds: 81000, regrowSeconds: 1800 });
  });
  it("counts the average number of crops of a patch", () => {
    expect(plantInfo("Snowdrop")).toMatchObject({ harvest: "Single", slots: 5, growSeconds: 150, regrowSeconds: null });
  });
  it("knows every plant's grow time and what weather gives", () => {
    expect(allPlants().filter((p) => p.growSeconds == null || (p.harvest === "Multiple") !== (p.regrowSeconds != null))).toEqual([]);
    expect(weatherInfo("Frost")).toEqual({ name: "Snow", mutation: "Chilled", chance: 7 });
    for (const w of ["Rain", "Frost", "Thunderstorm", "Dawn", "AmberMoon"]) expect(mutationInfo(weatherInfo(w)!.mutation)).not.toBeNull();
    expect(weatherInfo("Sunny")).toBeNull();
  });
  it("is case-insensitive and returns null for unknown", () => {
    expect(plantInfo("carrot")?.species).toBe("Carrot");
    expect(plantInfo("Nope")).toBeNull();
  });
  it("finds mutations by key and by name", () => {
    expect(mutationInfo("Ambershine")).toEqual({ key: "Ambershine", name: "Amberlit", group: "Lunar", mult: 6 });
    expect(mutationInfo("amberlit")?.key).toBe("Ambershine");
    expect(mutationInfo("Gold")).toMatchObject({ group: "Growth", mult: 25 });
    expect(mutationInfo("Foo")).toBeNull();
  });
  it("lists plants sorted by name", () => {
    const names = allPlants().map((p) => p.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
});
