/** schema and writer for a whole-suite portability shard's evidence */
import { writeFile } from "node:fs/promises";
import type { Vitest, TestModule, TestSuite } from "vitest/node";

/** name of the record in a shard's artifact archive */
export const PORTABILITY_RECORD_FILE = "full-portability-record.json";

/** environment variable carrying the destination to the owning runner */
export const PORTABILITY_RECORD_ENV = "ARC_PORTABILITY_RECORD";

/** a shard's one-based index and the total number of shards */
export interface PortabilityShard {
  readonly index: number;
  readonly count: number;
}

/** an error's name and message, independent of its Vitest or native representation */
export interface PortabilityErrorDetail {
  readonly name: string;
  readonly message: string;
}

/** an error and its causes, ordered from its immediate cause inward */
export interface PortabilityError extends PortabilityErrorDetail {
  readonly causes: readonly PortabilityErrorDetail[];
}

const TASK_STATES = ["passed", "failed", "skipped", "pending", "queued"] as const;

/** a test, suite, or module state as reported by Vitest */
export type PortabilityTaskState = typeof TASK_STATES[number];

/** a reported file, describe block, or test case with its own errors */
export interface PortabilityTask {
  readonly id: string;
  readonly parentId: string | null;
  readonly kind: "test" | "suite" | "file";
  readonly file: string;
  readonly name: string;
  readonly state: PortabilityTaskState;
  readonly errors: readonly PortabilityError[];
}

const RUN_ERROR_SOURCES = ["unhandled", "completion", "launch-floor", "close", "thrown", "exit"] as const;

/** the boundary at which the runner observed an error outside the task tree */
export type PortabilityRunErrorSource = typeof RUN_ERROR_SOURCES[number];

/** an error belonging to the run rather than a reported task */
export interface PortabilityRunError {
  readonly source: PortabilityRunErrorSource;
  readonly error: PortabilityError;
}

/** the versioned record written by the top-level test runner */
export interface PortabilityRecord {
  readonly schemaVersion: 1;
  readonly platform: string;
  readonly shard: PortabilityShard | null;
  readonly tasks: readonly PortabilityTask[];
  readonly runErrors: readonly PortabilityRunError[];
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function list<T>(value: unknown, check: (entry: unknown) => entry is T): value is T[] {
  return Array.isArray(value) && value.every(check);
}

function positiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isShard(value: unknown): value is PortabilityShard {
  return object(value) && positiveInteger(value.index) && positiveInteger(value.count) && value.index <= value.count;
}

function isErrorDetail(value: unknown): value is PortabilityErrorDetail {
  return object(value) && typeof value.name === "string" && typeof value.message === "string";
}

function isRecordedError(value: unknown): value is PortabilityError {
  return object(value) && list(value.causes, isErrorDetail) && isErrorDetail(value);
}

function nonemptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isPackageFile(value: unknown): value is string {
  return typeof value === "string" && !/^[A-Za-z]:|\\/u.test(value)
    && value.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

function isTask(value: unknown): value is PortabilityTask {
  if (!object(value) || !nonemptyString(value.id) || !isPackageFile(value.file)
    || typeof value.name !== "string" || !TASK_STATES.some((state) => state === value.state)
    || !list(value.errors, isRecordedError)) {
    return false;
  }
  if (value.kind === "file") return value.parentId === null && value.name === "";
  return (value.kind === "test" || value.kind === "suite") && nonemptyString(value.parentId);
}

function isRunError(value: unknown): value is PortabilityRunError {
  return object(value) && RUN_ERROR_SOURCES.some((source) => source === value.source) && isRecordedError(value.error);
}

/** read a decoded JSON record, returning null when its shape or version is unsupported */
export function parsePortabilityRecord(value: unknown): PortabilityRecord | null {
  if (!object(value) || value.schemaVersion !== 1 || typeof value.platform !== "string"
    || !(value.shard === null || isShard(value.shard)) || !list(value.tasks, isTask)
    || !list(value.runErrors, isRunError)) return null;
  return { schemaVersion: 1, platform: value.platform, shard: value.shard,
    tasks: value.tasks, runErrors: value.runErrors };
}

const MAX_CAUSE_DEPTH = 16;

function errorProperty(error: unknown, key: string): unknown {
  if (typeof error !== "object" || error === null) return undefined;
  try { return Reflect.get(error, key) as unknown; }
  catch { return undefined; }
}

function errorMessage(error: unknown): string {
  try { return String(error); }
  catch { return "<unprintable>"; }
}

function errorDetail(error: unknown): PortabilityErrorDetail {
  const name = errorProperty(error, "name");
  const message = errorProperty(error, "message");
  return { name: typeof name === "string" ? name : typeof error,
    message: typeof message === "string" ? message : errorMessage(error) };
}

function recordError(error: unknown, reported = false): PortabilityError {
  const causes: PortabilityErrorDetail[] = [];
  const seen = new Set([error]);
  let cause = errorProperty(error, "cause");
  while (cause !== undefined && causes.length < MAX_CAUSE_DEPTH && !seen.has(cause)) {
    const detail = errorDetail(cause);
    // Vitest's reporters prefix cause names in place, sometimes more than once
    causes.push(reported ? { ...detail, name: detail.name.replace(/^(?:Caused by: )+/u, "") } : detail);
    seen.add(cause);
    cause = errorProperty(cause, "cause");
  }
  return { ...errorDetail(error), causes };
}

function reportedError(error: unknown): PortabilityError {
  return recordError(error, true);
}

function collectTasks(modules: readonly TestModule[]): PortabilityTask[] {
  const tasks: PortabilityTask[] = [];
  for (const module of modules) {
    const file = module.relativeModuleId;
    tasks.push({ id: module.id, parentId: null, kind: "file", file, name: "", state: module.state(),
      errors: module.errors().map(reportedError) });
    collectChildren(tasks, file, module, []);
  }
  return tasks;
}

function collectChildren(tasks: PortabilityTask[], file: string, parent: TestModule | TestSuite,
  ancestors: readonly string[]): void {
  for (const child of parent.children) {
    const titles = [...ancestors, child.name];
    const result = child.type === "test" ? child.result() : { state: child.state(), errors: child.errors() };
    tasks.push({ id: child.id, parentId: parent.id, kind: child.type, file, name: titles.join(" "),
      state: result.state, errors: (result.errors ?? []).map(reportedError) });
    if (child.type === "suite") collectChildren(tasks, file, child, titles);
  }
}

function requestedShard(args: readonly string[]): PortabilityShard | null {
  let value: string | undefined;
  for (const [index, argument] of args.entries()) {
    if (argument === "--") break;
    const option = argument === "--shard" ? args[index + 1] : /^--shard=(.*)$/u.exec(argument)?.[1];
    if (option === undefined) continue;
    if (value !== undefined) return null;
    value = option;
  }
  if (value === undefined) return null;
  const match = /^(\d+)\/(\d+)$/u.exec(value);
  const shard = { index: Number(match?.[1]), count: Number(match?.[2]) };
  return isShard(shard) ? shard : null;
}

/** collect one run and write its evidence after execution and cleanup */
export class PortabilityRecordWriter {
  #state: Vitest["state"] | undefined;
  readonly #shard: PortabilityShard | null;
  #inFlight: { error: unknown } | undefined;
  readonly #runErrors: PortabilityRunError[] = [];

  constructor(private readonly path: string, args: readonly string[]) {
    this.#shard = requestedShard(args);
  }

  /** retain reported state through discovery, worker execution, and closing */
  track(state: Vitest["state"]): void {
    this.#state = state;
  }

  /** capture a run-level error before subsequent cleanup can obscure it */
  addError(source: PortabilityRunErrorSource, error: unknown): void {
    this.#runErrors.push({ source, error: recordError(error, source === "unhandled") });
  }

  /** capture an escaping error once as it crosses enclosing cleanup boundaries */
  captureThrown(error: unknown, stage: "action" | "release" | "close" = "action"): void {
    // a cleanup failure is a separate occurrence even if it reuses the same thrown value
    if (stage === "action" && this.#inFlight !== undefined && Object.is(this.#inFlight.error, error)) return;
    this.#inFlight = { error };
    this.addError(stage === "close" ? "close" : "thrown", error);
  }

  /** write the final record, preserving any failure of the run itself */
  async write(runThrew: boolean): Promise<void> {
    try {
      for (const error of this.#state?.getUnhandledErrors() ?? []) this.addError("unhandled", error);
      const tasks = collectTasks(this.#state?.getTestModules() ?? []);
      // a failing exit status with nothing recorded would otherwise leave a failed run a clean record
      const { exitCode } = process;
      if (!runThrew && exitCode !== undefined && exitCode !== null && Number(exitCode) !== 0
        && this.#runErrors.length === 0 && !tasks.some(task => task.state === "failed")) {
        this.addError("exit", new Error(`The run exited ${String(exitCode)} with no recorded failure`));
      }
      const record: PortabilityRecord = {
        schemaVersion: 1, platform: process.platform, shard: this.#shard, tasks, runErrors: this.#runErrors,
      };
      await writeFile(this.path, JSON.stringify(record) + "\n", "utf8");
    } catch (error) {
      console.error("Unable to write the portability record:", error);
      if (!runThrew) process.exitCode ||= 1;
    }
  }
}
