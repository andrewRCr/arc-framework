import { expect, it } from "vitest";

import { runWithPath } from "../../helpers/process-path.js";

it("starts a run only once the one an abandoned test left going has ended", async () => {
  const before = process.env.PATH;
  const seen: (string | undefined)[] = [];
  let finish = (): void => {};
  const held = new Promise<void>((resolve) => { finish = resolve; });
  const abandoned = runWithPath("abandoned", async () => {
    await held;
    seen.push(process.env.PATH);
  });
  const next = runWithPath("next", async () => {
    seen.push(process.env.PATH);
    await abandoned;
    seen.push(process.env.PATH);
  });
  finish();
  await next;
  expect(seen).toEqual(["abandoned", "next", "next"]);
  expect(process.env.PATH).toBe(before);
});

it("restores PATH and starts the next run after one that fails", async () => {
  const before = process.env.PATH;
  await expect(runWithPath("failing", async () => { throw new Error("run failed"); })).rejects.toThrow("run failed");
  expect(process.env.PATH).toBe(before);
  await expect(runWithPath("next", async () => process.env.PATH)).resolves.toBe("next");
});

it("leaves PATH alone for a run whose case was cut while it waited", async () => {
  const before = process.env.PATH;
  let finish = (): void => {};
  const held = new Promise<void>((resolve) => { finish = resolve; });
  const abandoned = runWithPath("abandoned", async () => { await held; });
  const cut = new AbortController();
  let ran = false;
  const late = runWithPath("late", async () => { ran = true; }, cut.signal);
  cut.abort(new Error("case cut"));
  finish();
  await abandoned;
  await expect(late).rejects.toThrow("case cut");
  expect(ran).toBe(false);
  expect(process.env.PATH).toBe(before);
});
