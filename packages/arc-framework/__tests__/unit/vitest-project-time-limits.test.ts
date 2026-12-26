/** every Vitest project declares its case and hook limits through the class function, which lint does not check */
import { expect, it, vi } from "vitest";
import { E2E_CASE_TIMEOUT, E2E_HOOK_TIMEOUT, INTEGRATION_CASE_TIMEOUT, INTEGRATION_HOOK_TIMEOUT, UNIT_CASE_TIMEOUT,
  UNIT_HOOK_TIMEOUT } from "../helpers/project-time-limits.js";

const { execFileSync } = vi.hoisted(() => ({ execFileSync: vi.fn() }));

// loading the config probes the memory-backed temp root with a child process, which the unit tier never starts
vi.mock("node:child_process", async (importOriginal) => ({ ...await importOriginal<object>(), execFileSync }));

interface ProjectLimits { name?: string; testTimeout?: number; hookTimeout?: number }

it("declares each project's case and hook limits as its named classes", async () => {
  const { default: config } = await import("../../vitest.config.js");
  const projects = (config.test?.projects ?? []) as { test?: ProjectLimits }[];
  const limits = Object.fromEntries(projects.map(({ test }) =>
    [test?.name, { testTimeout: test?.testTimeout, hookTimeout: test?.hookTimeout }]));
  const unit = { testTimeout: UNIT_CASE_TIMEOUT, hookTimeout: UNIT_HOOK_TIMEOUT };
  const integration = { testTimeout: INTEGRATION_CASE_TIMEOUT, hookTimeout: INTEGRATION_HOOK_TIMEOUT };
  expect(limits).toEqual({
    unit, "unit-mocks": unit,
    integration, "integration-timing": integration, "integration-bursts": integration,
    e2e: { testTimeout: E2E_CASE_TIMEOUT, hookTimeout: E2E_HOOK_TIMEOUT },
  });
});
