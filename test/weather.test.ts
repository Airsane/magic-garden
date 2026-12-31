import { describe, expect, it } from "vitest";
import { addWeatherMutation, readWeather, worthWaiting, type Weather } from "../src/game/weather";

const state = (weather: unknown, weatherWindow: unknown) => ({ child: { data: { weather, weatherWindow } } });
const rain: Weather = { name: "Rain", mutation: "Wet", chance: 7, endsAt: 1000 };

describe("readWeather", () => {
  it("reads the weather and when it ends", () => {
    expect(readWeather(state("Frost", { startsAtMs: 1, endsAtMs: 5 }))).toEqual({ name: "Snow", mutation: "Chilled", chance: 7, endsAt: 5 });
  });
  it("is null for clear skies, unknown weather or an unknown end", () => {
    for (const s of [state(null, null), state("Tornado", { endsAtMs: 5 }), state("Rain", null), {}, null, undefined]) expect(readWeather(s)).toBeNull();
  });
});

describe("addWeatherMutation", () => {
  it("follows the game's rules", () => {
    expect(addWeatherMutation([], "Wet")).toEqual(["Wet"]);
    expect(addWeatherMutation(["Gold", "Chilled"], "Wet")).toEqual(["Gold", "Frozen"]);
    expect(addWeatherMutation(["Wet", "Dawnlit"], "Chilled")).toEqual(["Dawnlit", "Frozen"]);
    expect(addWeatherMutation(["Wet"], "Ambershine")).toEqual(["Wet", "Ambershine"]);
    for (const [has, gets] of [["Wet", "Wet"], ["Wet", "Thunderstruck"], ["Frozen", "Wet"], ["Dawnlit", "Ambershine"]] as const) expect(addWeatherMutation([has], gets)).toBeNull();
    expect(addWeatherMutation([], "Nope")).toBeNull();
  });
});

describe("worthWaiting", () => {
  const crop = (mutations: string[] = []) => ({ species: "Aloe", size: 50, mutations }); // 310
  it("compares the expected gain with what the tile would earn", () => {
    expect(worthWaiting(crop(), rain, 21, 1, 0)).toBe(true); // 7 % × 310 = 21,7
    expect(worthWaiting(crop(), rain, 22, 1, 0)).toBe(false);
    expect(worthWaiting(crop(["Chilled"]), rain, 80, 1, 0)).toBe(true); // 7 % × (6 − 2) × 310 = 86,8
  });
  it("stops at the end of the weather and once the crop is mutated", () => {
    expect(worthWaiting(crop(), rain, 0, 1, 1000)).toBe(false);
    expect(worthWaiting(crop(["Wet"]), rain, 0, 1, 0)).toBe(false);
  });
});
