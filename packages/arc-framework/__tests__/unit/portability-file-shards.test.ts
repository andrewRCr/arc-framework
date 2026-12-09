import { describe, expect, it } from "vitest";
import { excludedShards, fileWeight, planPlatformShards, PORTABILITY_SHARDS, SHARD_BUDGET_MS } from "../helpers/portability-file-shards.js";

const store = "packages/arc-framework/__tests__/integration/store-ref-a.test.ts";
const unit = "packages/arc-framework/__tests__/unit/a.test.ts";

describe("named-file portability shards", () => {
  it("weighs a file by its recording under any project, scaling a serial project, and by its tier's estimate otherwise", () => {
    const recorded = new Map<string, unknown>([["integration:__tests__/integration/store-ref-a.test.ts", 60_000],
      ["integration-timing:__tests__/integration/store-ref-timing.test.ts", 10_000], ["unit:__tests__/unit/b.test.ts", "x"]]);
    expect(fileWeight("__tests__/integration/store-ref-a.test.ts", recorded)).toBe(60_000);
    expect(fileWeight("__tests__/integration/store-ref-timing.test.ts", recorded)).toBe(30_000);
    expect(fileWeight("__tests__/unit/b.test.ts", recorded)).toBe(7);
    expect(fileWeight("__tests__/e2e/c.test.ts", recorded)).toBe(12_739);
  });

  it("gives a light selection one shard per platform and excludes the rest", () => {
    const plan = planPlatformShards([unit, store], new Map(), "Windows");
    expect(plan.shards).toBe(1);
    expect(excludedShards([plan, { ...plan, platform: "macOS" }])).toEqual([
      ...[2, 3, 4, 5, 6, 7].map((shard) => ({ os: "windows-latest", shard })),
      ...[2, 3, 4, 5, 6, 7].map((shard) => ({ os: "macos-latest", shard })),
    ]);
  });

  it("adds shards as recorded time grows, never past the job's count or the number of files", () => {
    const heavy = (count: number) => Array.from({ length: count }, (_, index) => `packages/arc-framework/__tests__/integration/h${String(index)}.test.ts`);
    const recording = (files: readonly string[], each: number) =>
      new Map<string, unknown>(files.map((file) => [`integration:${file.slice("packages/arc-framework/".length)}`, each]));
    const three = heavy(3);
    expect(planPlatformShards(three, recording(three, SHARD_BUDGET_MS * 0.9), "macOS").shards).toBe(3);
    const two = heavy(2);
    expect(planPlatformShards(two, recording(two, SHARD_BUDGET_MS * 5), "macOS").shards).toBe(2);
    const many = heavy(40);
    const plan = planPlatformShards(many, recording(many, SHARD_BUDGET_MS), "Windows");
    expect(plan).toMatchObject({ shards: PORTABILITY_SHARDS, estimateMs: 40 * SHARD_BUDGET_MS });
    expect(excludedShards([plan])).toEqual([]);
  });
});
