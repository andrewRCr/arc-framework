/** Attach setup timings and Git starts to the selected store cases' Vitest metadata. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { aroundAll, aroundEach, type WorkerGlobalState } from "vitest";
import { getHooks, type Suite, type Test } from "@vitest/runner";
import { getTests } from "@vitest/runner/utils";
import { readGitStarts } from "./profile-git.js";
import { mergeSetup, timeStoreAround, timeStoreSetup, withStoreTiming, type StoreTiming } from "./profile-timing.js";

const target = /^store-ref-(follow|withdraw|projection|conformance|separate|remote|cohort)(?:-.*)?\.test\.ts$/u;
const worker = (globalThis as typeof globalThis & { __vitest_worker__: WorkerGlobalState }).__vitest_worker__;

function emptyProfile() {
  return { platform: process.platform, setupMs: 0, behaviorMs: 0, setupGitStarts: 0, behaviorGitStarts: 0 };
}

function seedCollectedProfiles(): void {
  // Vitest bypasses every hook when all cases are skipped; give those rows their zeroes at collection
  const rpc = worker.rpc;
  worker.rpc = new Proxy(rpc, {
    get(original, method, receiver) {
      if (method !== "onCollected") return Reflect.get(original, method, receiver) as unknown;
      return (files: Parameters<typeof rpc.onCollected>[0]) => {
        if (worker.rpc === receiver) worker.rpc = rpc;
        for (const file of files) {
          if (!target.test(basename(file.filepath))) continue;
          for (const { meta } of getTests(file)) Object.assign(meta, { storeProfile: emptyProfile() });
        }
        return rpc.onCollected(files);
      };
    },
  });
}

interface Attempt extends StoreTiming {
  task: Test;
}

function profileHooks(suite: Suite, root = false): void {
  const hooks = getHooks(suite);
  hooks.beforeAll = hooks.beforeAll.map(hook => wrapHook(hook));
  hooks.afterAll = hooks.afterAll.map(hook => wrapHook(hook));
  hooks.beforeEach = hooks.beforeEach.map(hook => wrapHook(hook));
  hooks.afterEach = hooks.afterEach.map(hook => wrapHook(hook));
  const aroundAllHooks = hooks.aroundAll.map((hook, index) => root && index === 0 ? hook : wrapAround(hook));
  // the file's outer aroundAll is already using this array to run the remaining hooks
  hooks.aroundAll.splice(0, hooks.aroundAll.length, ...aroundAllHooks);
  hooks.aroundEach = hooks.aroundEach.map((hook, index) => root && index === 0 ? hook : wrapAround(hook));
  for (const task of suite.tasks) if (task.type === "suite") profileHooks(task);
}

function wrapHook<A extends unknown[]>(hook: (...args: A) => unknown): typeof hook {
  // Vitest reads timeout and stack trace symbols off the original hook
  return Object.assign(async (...args: A) => {
    const cleanup = await timeStoreSetup(() => hook(...args));
    return typeof cleanup === "function" ? () => timeStoreSetup((): unknown => cleanup()) : cleanup;
  }, hook);
}

function wrapAround<A extends unknown[]>(hook: (run: () => Promise<void>, ...args: A) => unknown): typeof hook {
  return Object.assign((run: () => Promise<void>, ...args: A) => timeStoreAround(next => hook(next, ...args), run), hook);
}

function setupMs(timing: StoreTiming): number {
  return timing.setup.reduce((ms, { start, end }) => ms + Math.max(0, Math.min(end, timing.end) - start), 0);
}

function isSetup(timing: StoreTiming, time: number): boolean {
  return timing.setup.some(({ start, end }) => start <= time && time < end);
}

async function publishProfiles(suite: Suite, suiteTiming: StoreTiming, attempts: Attempt[], starts: readonly number[]): Promise<void> {
  suiteTiming.setup = mergeSetup(suiteTiming.setup);
  const cases = getTests(suite);
  const suiteOwner = attempts[0]?.task ?? cases[0];
  const rows = new Map(cases.map(task => [task, {
    ...emptyProfile(),
  }]));
  for (const attempt of attempts) {
    attempt.setup = mergeSetup(attempt.setup);
    rows.get(attempt.task)!.setupMs += setupMs(attempt);
  }
  let index = 0;
  let suiteSetupGitStarts = 0;
  for (const time of starts) {
    while (attempts[index] !== undefined && attempts[index]!.end <= time) index++;
    const attempt = attempts[index];
    if (attempt !== undefined && attempt.start <= time) {
      const row = rows.get(attempt.task)!;
      if (isSetup(attempt, time)) row.setupGitStarts++;
      else row.behaviorGitStarts++;
    } else if (isSetup(suiteTiming, time)) suiteSetupGitStarts++;
  }
  const packs: Parameters<WorkerGlobalState["rpc"]["onTaskUpdate"]>[0] = [];
  for (const [task, row] of rows) {
    row.behaviorMs = Math.max(0, (task.result?.duration ?? 0) - row.setupMs);
    Object.assign(task.meta, { storeProfile: {
      ...row, ...(task === suiteOwner ? { suiteSetupMs: setupMs(suiteTiming), suiteSetupGitStarts } : {}),
    } });
    packs.push([task.id, task.result, task.meta]);
  }
  // earlier cases have already reported; publish their final metadata before the file finishes
  await worker.rpc.onTaskUpdate(packs, []);
}

if (process.env.ARC_TEST_STORE_PROFILE === "1" && target.test(basename(worker.filepath ?? ""))) {
  seedCollectedProfiles();
  const attempts: Attempt[] = [];
  aroundEach(async (run, { task }) => {
    const attempt = { task, start: 0, end: 0, setup: [] };
    attempts.push(attempt);
    await withStoreTiming(attempt, run);
  });
  aroundAll(async run => {
    const file = worker.current?.file;
    if (file === undefined) throw new Error("Store profiling could not find the running file.");
    if (getTests(file).some(task => task.concurrent)) throw new Error("Store profiling requires serial cases.");
    profileHooks(file, true);
    const suiteTiming = { start: 0, end: 0, setup: [] };
    const directory = mkdtempSync(join(tmpdir(), "arc-store-profile-"));
    const previous = process.env.GIT_TRACE2_EVENT;
    process.env.GIT_TRACE2_EVENT = directory;
    try {
      await withStoreTiming(suiteTiming, run);
      await publishProfiles(file, suiteTiming, attempts, readGitStarts(directory));
    } finally {
      if (previous === undefined) delete process.env.GIT_TRACE2_EVENT;
      else process.env.GIT_TRACE2_EVENT = previous;
      rmSync(directory, { recursive: true, force: true });
    }
  });
}
