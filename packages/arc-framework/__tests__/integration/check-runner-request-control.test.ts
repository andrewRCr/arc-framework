/** Request-wide exceptional cleanup owns concurrent local capture and adapter preparation. */
import { afterEach, expect, it, vi } from "vitest";
import { access, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createCheckRunnerRequestControl } from "../../src/lib/checks/runner/request-control.js";
import { selectedExecutionFixture, preparedAdapterScript } from "../fixtures/checks/prepared-execution.js";
import { waitForRunnerObservation } from "../fixtures/checks/runner-cli.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import { timeLimit } from "../helpers/time-limit.js";

const directories: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await removeGitBackedDirs(directories.splice(0));
});

it("cancels and awaits all owned preparations on an exceptional request exit", async () => {
  const fixture = await selectedExecutionFixture(directories);
  const control = createCheckRunnerRequestControl();
  const gate = join(fixture.stateRoot, "settle");
  let enterCapture: () => void = () => undefined;
  let releaseCapture: () => void = () => undefined;
  const captured = new Promise<void>(resolve => { enterCapture = resolve; });
  const allowed = new Promise<void>(resolve => { releaseCapture = resolve; });
  const capturing = control.prepare(fixture.input, { ...fixture.io, source: { ...fixture.io.source,
    files: { ...fixture.io.source.files, createDirectory: async () => {
      const directory = await fixture.io.source.files.createDirectory();
      enterCapture(); await allowed; return directory;
    } } } });
  const attached = control.prepare({ ...fixture.input, configuration: { ...fixture.input.configuration,
    argv: [process.execPath, "-e", preparedAdapterScript("wait-prepare", gate, fixture.stateRoot)] } }, fixture.io);
  await captured;
  await waitForRunnerObservation(join(fixture.stateRoot, "preparing"));
  const retained = attached.retained;
  if (retained === undefined) throw new Error("Expected an owned adapter preparation");
  let finished = false;
  const finishing = control.finish(true).then(result => { finished = true; return result; });
  try {
    const cancellation = JSON.parse(await waitForRunnerObservation(join(fixture.stateRoot, "cancel"))) as { planId: string };
    expect(cancellation.planId).toBe(attached.planId);
    expect(control.interrupted).toBe(true);
    expect(finished).toBe(false);
    await expect(access(retained.sourceRoot)).resolves.toBeUndefined();
    releaseCapture();
    expect((await capturing).status).toBe("unavailable");
    expect(finished).toBe(false);
    await expect(access(retained.sourceRoot)).resolves.toBeUndefined();
    await writeFile(gate, "settle");
    expect((await attached).status).toBe("unavailable");
    await expect(finishing).resolves.toEqual([]);
    expect(() => control.prepare(fixture.input, fixture.io)).toThrow("closed");
    expect(capturing.retained).toBeUndefined();
    expect(attached.retained).toBeUndefined();
    for (const directory of fixture.captures) await expect(access(directory)).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    releaseCapture();
    await writeFile(gate, "settle");
    await Promise.allSettled([capturing.cancel(), attached.cancel()]);
    for (const result of await Promise.all([capturing, attached])) if (result.status === "ready") await result.execution.close();
    await finishing;
  }
}, timeLimit("derived43790ms"));

it("names a plan that already closed uncertain when a third interrupt exits without waiting", async () => {
  const fixture = await selectedExecutionFixture(directories);
  const clock = { now: 0 };
  const control = createCheckRunnerRequestControl({ now: () => clock.now, sweep: async () => undefined });
  const before = new Set(process.listeners("SIGINT"));
  const attempt = control.prepare({ ...fixture.input, configuration: { ...fixture.input.configuration,
    argv: [process.execPath, "-e", preparedAdapterScript("wait-prepare", join(fixture.stateRoot, "settle"), fixture.stateRoot)] } }, fixture.io);
  const interrupt = process.listeners("SIGINT").find(listener => !before.has(listener));
  if (interrupt === undefined) throw new Error("Expected the request's interrupt listener");
  const original = process.kill.bind(process);
  const raised: unknown[] = [];
  vi.spyOn(process, "kill").mockImplementation((pid, signal) => {
    if (pid !== process.pid) return original(pid, signal);
    raised.push(signal);
    return true;
  });
  const messages: string[] = [];
  vi.spyOn(process.stderr, "write").mockImplementation(chunk => { messages.push(String(chunk)); return true; });
  await waitForRunnerObservation(join(fixture.stateRoot, "preparing"));
  interrupt("SIGINT");
  await waitForRunnerObservation(join(fixture.stateRoot, "cancel"));
  clock.now += 1000;
  interrupt("SIGINT");
  const prepared = await attempt;
  if (prepared.status !== "uncertain") throw new Error(`Expected an uncertain closure, got ${prepared.status}`);
  directories.push(dirname(prepared.retained.manifest));
  clock.now += 1000;
  interrupt("SIGINT");
  expect(messages.at(-1)).toContain(`inspect and settle retained plans before retrying: ${attempt.planId}.`);
  expect(raised).toEqual(["SIGINT"]);
  expect(process.listeners("SIGINT")).not.toContain(interrupt);
  await expect(control.finish(false)).resolves.toMatchObject([{ planId: attempt.planId }]);
}, timeLimit("derived43790ms"));

it.each([["SIGINT", "SIGINT"], ["SIGTERM", "SIGTERM"], ["SIGHUP", "SIGTERM"]] as const)(
  "counts %s followed at once by %s as one interrupt, and waits for settlement", async (first, repeat) => {
    const fixture = await selectedExecutionFixture(directories);
    const clock = { now: 0 };
    const control = createCheckRunnerRequestControl({ now: () => clock.now, sweep: async () => undefined });
    const gate = join(fixture.stateRoot, "settle");
    const signals = [first, repeat] as const;
    const before = new Map(signals.map(signal => [signal, new Set(process.listeners(signal))]));
    const attempt = control.prepare({ ...fixture.input, configuration: { ...fixture.input.configuration,
      argv: [process.execPath, "-e", preparedAdapterScript("wait-prepare", gate, fixture.stateRoot)] } }, fixture.io);
    const interrupt = (signal: typeof signals[number]) => {
      const listener = process.listeners(signal).find(candidate => !before.get(signal)?.has(candidate));
      if (listener === undefined) throw new Error(`Expected the request's ${signal} listener`);
      listener(signal);
    };
    const messages: string[] = [];
    vi.spyOn(process.stderr, "write").mockImplementation(chunk => { messages.push(String(chunk)); return true; });
    try {
      await waitForRunnerObservation(join(fixture.stateRoot, "preparing"));
      interrupt(first);
      clock.now += 999;
      interrupt(repeat);
      await waitForRunnerObservation(join(fixture.stateRoot, "cancel"));
      expect(messages.join("")).toContain("Stopping checks");
      expect(messages.join("")).not.toContain("Stopping local adapters");
    } finally {
      await writeFile(gate, "settle");
      await attempt.cancel();
    }
    expect((await attempt).status).toBe("unavailable");
    await expect(control.finish(false)).resolves.toEqual([]);
    for (const directory of fixture.captures) await expect(access(directory)).rejects.toMatchObject({ code: "ENOENT" });
  }, timeLimit("derived43790ms"));

it("looks for abandoned copies once beside its checks, and stops looking before it finishes", async () => {
  const fixture = await selectedExecutionFixture(directories);
  const sweeps: { adapter: readonly string[]; cwd: string; signal: AbortSignal }[] = [];
  let stopped = false;
  const control = createCheckRunnerRequestControl({ sweep: input => {
    sweeps.push(input);
    return new Promise(resolve => { input.signal.addEventListener("abort", () => { stopped = true; resolve(); }, { once: true }); });
  } });
  for (const result of await Promise.all([control.prepare(fixture.input, fixture.io), control.prepare(fixture.input, fixture.io)])) {
    if (result.status !== "ready") throw new Error("Expected a ready preparation");
    await result.execution.close();
  }
  expect(sweeps).toEqual([expect.objectContaining({ adapter: fixture.input.configuration.argv, cwd: fixture.input.callerRoot })]);
  expect(stopped).toBe(false);
  await expect(control.finish(false)).resolves.toEqual([]);
  expect(stopped).toBe(true);
}, timeLimit("derived43790ms"));

it("does not fail a request whose search for abandoned copies fails", async () => {
  const fixture = await selectedExecutionFixture(directories);
  const control = createCheckRunnerRequestControl({ sweep: async () => { throw new Error("temporary folder unavailable"); } });
  const result = await control.prepare(fixture.input, fixture.io);
  if (result.status !== "ready") throw new Error("Expected a ready preparation");
  await result.execution.close();
  await expect(control.finish(false)).resolves.toEqual([]);
}, timeLimit("derived43790ms"));

it.each([[["SIGHUP"], true], [["SIGINT", "SIGHUP"], true], [["SIGHUP", "SIGINT"], true], [["SIGTERM"], false]] as const)("after %j alone, stops a stuck adapter and then exits by itself: %s", async (signals, escalates) => {
  const fixture = await selectedExecutionFixture(directories);
  const control = createCheckRunnerRequestControl({ sweep: async () => undefined });
  const before = new Set(process.listeners(signals[0]));
  // it settles only when released, and outlasts being stopped
  const stuck = `process.on("SIGTERM",()=>require("node:fs").writeFileSync(${JSON.stringify(join(fixture.stateRoot, "terminated"))},"ignored"));`
    + preparedAdapterScript("cancel-ready", undefined, fixture.stateRoot).replace("if(mode==='cancel-ready'&&waitingPreparation)", "if(false)");
  const attempt = control.prepare({ ...fixture.input, configuration: { ...fixture.input.configuration,
    argv: [process.execPath, "-e", stuck] } }, fixture.io);
  const listener = process.listeners(signals[0]).find(candidate => !before.has(candidate));
  if (listener === undefined) throw new Error(`Expected the request's ${signals[0]} listener`);
  const original = process.kill.bind(process);
  const raised: unknown[] = [];
  vi.spyOn(process, "kill").mockImplementation((pid, sent) => {
    if (pid !== process.pid) return original(pid, sent);
    raised.push(sent);
    return true;
  });
  const messages: string[] = [];
  vi.spyOn(process.stderr, "write").mockImplementation(chunk => { messages.push(String(chunk)); return true; });
  const { pid } = JSON.parse(await waitForRunnerObservation(join(fixture.stateRoot, "preparing"))) as { pid: number };
  try {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    for (const signal of signals) listener(signal);
    await waitForRunnerObservation(join(fixture.stateRoot, "cancel"));
    vi.advanceTimersByTime(29_999);
    expect(messages.join("")).not.toContain("Stopping local adapters");
    vi.advanceTimersByTime(1);
    expect(messages.join("").includes("Stopping local adapters")).toBe(escalates);
    vi.advanceTimersByTime(30_000);
    expect(raised).toEqual(escalates ? ["SIGHUP"] : []);
    vi.advanceTimersByTime(300_000);
    expect(raised).toEqual(escalates ? ["SIGHUP"] : []);
  } finally {
    vi.useRealTimers();
    try { original(pid, "SIGKILL"); } catch { /* Windows cannot ignore a stop, so the adapter has already ended there */ }
    await attempt;
    await control.finish(false);
  }
}, timeLimit("derived43790ms"));
