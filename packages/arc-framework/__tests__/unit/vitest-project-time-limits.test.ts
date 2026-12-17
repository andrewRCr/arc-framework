/** every Vitest project declares its case and hook limits through the class function, which lint does not check */
import { expect, it, vi } from "vitest";
import { timeLimit } from "../helpers/time-limit.js";

const { execFileSync } = vi.hoisted(() => ({ execFileSync: vi.fn() }));

// loading the config probes the memory-backed temp root with a child process, which the unit tier never starts
vi.mock("node:child_process", async (importOriginal) => ({ ...await importOriginal<object>(), execFileSync }));

interface ProjectLimits { name?: string; testTimeout?: number; hookTimeout?: number }

it("declares each project's case and hook limits as its named classes", async () => {
  const { default: config } = await import("../../vitest.config.js");
  const projects = (config.test?.projects ?? []) as { test?: ProjectLimits }[];
  const limits = Object.fromEntries(projects.map(({ test }) =>
    [test?.name, { testTimeout: test?.testTimeout, hookTimeout: test?.hookTimeout }]));
  const unit = { testTimeout: timeLimit("interim5s"), hookTimeout: timeLimit("interim10s") };
  const integration = { testTimeout: timeLimit("interim30s"), hookTimeout: timeLimit("interim10s") };
  expect(limits).toEqual({
    unit, "unit-mocks": unit,
    integration, "integration-timing": integration, "integration-bursts": integration,
    e2e: { testTimeout: timeLimit("interim30s"), hookTimeout: timeLimit("interim60s") },
  });
});
