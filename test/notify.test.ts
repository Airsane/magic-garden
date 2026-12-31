import { expect, it, vi } from "vitest";

// záložka na pozadí, anti-AFK přitom hře hlásí document.hidden = false
const notes = vi.hoisted(() => {
  const g = globalThis as Record<string, any>;
  g.window ??= globalThis;
  const el = { style: {} };
  g.document = { hidden: false, getElementById: () => el };
  const notes: string[] = [];
  g.Notification = class { static permission = "granted"; constructor(_: string, o: { body: string }) { notes.push(o.body); } };
  return notes;
});
vi.mock("../src/net/visibility", () => ({ realHidden: () => true }));

const { S } = await import("../src/config");
const { checkMutations } = await import("../src/notify");

it("sends a system notification from a background tab even with anti-AFK", () => {
  Object.assign(S, { notifyMutation: true, notifySound: false });
  const game = { tiles: { 0: { objectType: "plant", species: "Aloe", slots: [{ endTime: 1, mutations: ["Gold"] }] } } } as never;
  checkMutations(game); checkMutations(game);
  expect(notes).toEqual(["✨ Dozrálo: Aloe (Gold)"]);
});
