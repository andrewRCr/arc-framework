import type { ChildProcess, SpawnOptions } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

import { beforeEach, expect, it, vi } from "vitest";

import { ProjectionProcessJobSchema } from "../../fixtures/store/projection-process-protocol.js";
import { expectedRejection } from "../../helpers/expected-rejection.js";
import { startProjectionWriter } from "../../helpers/store/projection-process.js";
import { startRefWriter } from "../../helpers/store/ref-process.js";
import { TestTimeLimitError } from "../../helpers/test-time-limit-error.js";
import { timeLimit, unscaledTimeLimit, type TimeLimit } from "../../helpers/time-limit.js";

const REF_WRITER_LIMIT = timeLimit("derived65685ms");
const MALFORMED_REPORT_BOUND = timeLimit("derived5767ms");

const launch = vi.hoisted(() => vi.fn<(file: string, args: readonly string[], options: SpawnOptions) => ChildProcess>());
vi.mock("node:child_process", async (importOriginal) => ({
  ...await importOriginal<typeof import("node:child_process")>(),
  spawn: launch,
}));
const { spawn } = await vi.importActual<typeof import("node:child_process")>("node:child_process");
const launchProgram = (source: string) => {
  launch.mockImplementation((_file, _args, options) => spawn(process.execPath, ["-e", source], options));
};
const refWriter = (limit: TimeLimit) => startRefWriter(".", {
  mode: "burst", identity: "andrew", writer: 0, iterations: 1,
}, limit);
// eslint-disable-next-line arc/time-limit-class -- the writers' errors name the limit they reached
const limit = unscaledTimeLimit(300);

beforeEach(() => vi.resetAllMocks());

it("rejects both ref writer promises at its limit before readiness", async () => {
  launchProgram("setInterval(() => {}, 1000)");
  const { ready, result } = refWriter(limit);
  for (const error of await Promise.allSettled([ready, result])) {
    expect(error).toEqual({ status: "rejected", reason: expect.any(TestTimeLimitError) });
    if (error.status === "rejected") expect(error.reason).toHaveProperty("message", "Writer exceeded 300ms: ");
  }
});

it("rejects the ref writer result at its limit after readiness", async () => {
  launchProgram('console.log("READY"); setInterval(() => {}, 1000)');
  // eslint-disable-next-line arc/time-limit-class -- the writer's error names the limit it reached
  const { ready, result } = refWriter(unscaledTimeLimit(2_000));
  await expect(ready).resolves.toBeUndefined();
  await expect(result).rejects.toThrow(TestTimeLimitError);
  await expect(result).rejects.toThrow("Writer exceeded 2000ms: ");
});

const projectionWriter = (limitMs: TimeLimit) => startProjectionWriter(ProjectionProcessJobSchema.parse({
  root: ".", editorRoot: ".", path: "file.md", reference: { kind: "work-item/meta", owner: { type: "work-item", name: "example" } },
}), limitMs);

it("rejects projection readiness and a pending request at its limit", async () => {
  launchProgram("setInterval(() => {}, 1000)");
  const { ready, send } = projectionWriter(limit);
  const pending = send({ action: "open" });
  await expect(ready).rejects.toThrow(TestTimeLimitError);
  await expect(pending).rejects.toThrow(TestTimeLimitError);
  await expect(pending).rejects.toThrow("Projection writer exceeded 300ms: ");
});

// eslint-disable-next-line arc/time-limit-class -- the cases check that a writer returns at this limit while the holder runs on, and wait past it
const exitLimit = unscaledTimeLimit(2_000);
// detached, or Windows ends the holder with its parent and the output closes at once
const holdOutput = `
  require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 6000)"],
    { stdio: ["ignore", "inherit", "inherit"], detached: true }).unref();
`;
const refReport = { outcomes: [], retries: [], refusals: [] };
const closeProjection = `
  require("node:readline").createInterface({ input: process.stdin }).once("line", line => {
    console.log(JSON.stringify({ kind: "done", id: JSON.parse(line).id }));
    process.stdin.pause();
  });
`;

it.each([false, true])("hands back a clean ref writer exit (output held open: %s)", async (held) => {
  launchProgram(`${held ? holdOutput : ""} console.log(${JSON.stringify(JSON.stringify(refReport))});`);
  const started = performance.now();
  await expect(refWriter(exitLimit).result).resolves.toEqual(refReport);
  expect(performance.now() - started).toBeLessThan(4_000);
});

it.each([false, true])("hands back a failed ref writer exit (output held open: %s)", async (held) => {
  launchProgram(`${held ? holdOutput : ""} console.error("diagnostic"); process.exitCode = 7;`);
  const started = performance.now();
  expect(await expectedRejection(refWriter(exitLimit).result))
    .toHaveProperty("message", expect.stringContaining("Writer exited 7: diagnostic"));
  expect(performance.now() - started).toBeLessThan(4_000);
});

it.each([false, true])("hands back a clean projection writer exit (output held open: %s)", async (held) => {
  launchProgram(`${held ? holdOutput : ""} ${closeProjection}`);
  const started = performance.now();
  await expect(projectionWriter(exitLimit).close()).resolves.toBeUndefined();
  expect(performance.now() - started).toBeLessThan(4_000);
}, timeLimit("derived12975ms"));

it.each([false, true])("hands back a failed projection writer exit (output held open: %s)", async (held) => {
  launchProgram(`${held ? holdOutput : ""} console.error("diagnostic"); process.exitCode = 7;`);
  const started = performance.now();
  expect(await expectedRejection(projectionWriter(exitLimit).ready))
    .toHaveProperty("message", expect.stringContaining("Projection writer exited 7: diagnostic"));
  expect(performance.now() - started).toBeLessThan(4_000);
}, timeLimit("derived12975ms"));

it("rejects both ref writer promises with its first malformed report long before its limit", async () => {
  launchProgram('console.log("{"); console.log("]"); console.log("READY"); setInterval(() => {}, 1000)');
  const { ready, result } = refWriter(REF_WRITER_LIMIT);
  const bounded = (settling: Promise<unknown>) => Promise.race([settling, delay(MALFORMED_REPORT_BOUND, "still pending")]);
  const reasons = await Promise.allSettled([ready, result].map(bounded));
  for (const reason of reasons) {
    expect(reason).toEqual({ status: "rejected", reason: expect.any(Error) });
    if (reason.status === "rejected") {
      expect(reason.reason).not.toBeInstanceOf(TestTimeLimitError);
      expect(reason.reason).toHaveProperty("cause", expect.any(SyntaxError));
      expect(reason.reason).toHaveProperty("message", expect.stringContaining("SyntaxError"));
      expect(reason.reason).not.toHaveProperty("message", expect.stringContaining("Unexpected token"));
    }
  }
});

it("rejects later projection requests with the first protocol failure after the limit", async () => {
  launchProgram(`${holdOutput} console.log("{"); setInterval(() => {}, 1000);`);
  const writer = projectionWriter(exitLimit);
  const first = await expectedRejection(writer.ready);
  expect(first).toBeInstanceOf(SyntaxError);
  await delay(exitLimit + 100);
  expect(await expectedRejection(writer.send({ action: "open" }))).toBe(first);
  expect(await expectedRejection(writer.hook(Promise.resolve()))).toBe(first);
}, timeLimit("derived12975ms"));
