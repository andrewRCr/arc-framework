/** two helpers' sources at interim classes, for derivation tests whose fixtures name interim classes */

/** the package-relative path the derivation reads the nested-run helper at, the helper a first derivation folds */
export const NESTED_HELPER_PATH = "__tests__/helpers/call-limit.ts";

/** the nested-run helper's source, for derivation tests whose fixtures wrap a class in a nested run */
export const NESTED_HELPER_SOURCE = [
  "import type { TimeLimitLift } from \"../../src/lib/test-cost/time-limit.js\";",
  "import { TIME_LIMIT_LIFT, timeLimit, type TimeLimit } from \"./time-limit.js\";",
  "",
  "/**",
  " * The time limit test helpers give one child-process call, such as an `arc` run.",
  " *",
  " * A case that makes such calls allows itself this limit once per call plus once for its own setup, so on a slow runner",
  " * only a call that is itself too slow fails the case, and a hung call still fails at its own limit. Nested test runs",
  " * take {@link NESTED_CALL_LIMIT} instead, and a case that makes them counts in that limit.",
  " */",
  "export const CALL_LIMIT = timeLimit(\"interim30s\");",
  "",
  "/**",
  " * How many times longer a nested test run may take on Windows.",
  " *",
  " * A nested run starts its own Node, tsx and Vitest processes. On hosted Windows runners, while other heavy test files",
  " * shared the runner, such runs have taken up to eight times as long as they take there alone, outlasting limits that",
  " * allowed them five times that.",
  " */",
  "const WINDOWS_NESTED_RUN_FACTOR = 3;",
  "",
  "/**",
  " * scale a limit that bounds a nested test run, or a case or setup that makes nested runs, for the platform, held under",
  " * a lift's cap",
  " * @param limit - the limit on Linux and macOS",
  " * @param lift - a lifted run's lift, whose cap applies after the Windows allowance",
  " * @returns the limit on the platform",
  " */",
  "export function nestedRunLimit(limit: TimeLimit, platform: string = process.platform,",
  "  lift: TimeLimitLift | undefined = TIME_LIMIT_LIFT): TimeLimit {",
  "  const scaled = platform === \"win32\" ? limit * WINDOWS_NESTED_RUN_FACTOR : limit;",
  "  return (lift === undefined ? scaled : Math.min(scaled, lift.cap)) as TimeLimit;",
  "}",
  "",
  "/** the time limit for one nested test run: a test controller, a test-cost measurement, or a CI preparation step */",
  "export const NESTED_CALL_LIMIT = nestedRunLimit(timeLimit(\"interim30s\"));",
  "",
].join("\n");

/** the package-relative path the derivation reads the named project defaults at */
export const PROJECT_DEFAULTS_PATH = "__tests__/helpers/project-time-limits.ts";

/** the named project defaults' source, each default at an interim class */
export const PROJECT_DEFAULTS_SOURCE = [
  "import { timeLimit } from \"./time-limit.js\";",
  "",
  "/** the default hook limit for integration projects */",
  "export const INTEGRATION_HOOK_TIMEOUT = timeLimit(\"interim10s\");",
  "",
  "/** the default hook limit for unit projects */",
  "export const UNIT_HOOK_TIMEOUT = timeLimit(\"interim10s\");",
  "",
  "/** the default hook limit for the end-to-end project */",
  "export const E2E_HOOK_TIMEOUT = timeLimit(\"interim60s\");",
  "",
  "/** the default case limit for integration projects */",
  "export const INTEGRATION_CASE_TIMEOUT = timeLimit(\"interim30s\");",
  "",
  "/** the default case limit for unit projects */",
  "export const UNIT_CASE_TIMEOUT = timeLimit(\"interim5s\");",
  "",
  "/** the default case limit for the end-to-end project */",
  "export const E2E_CASE_TIMEOUT = timeLimit(\"interim30s\");",
  "",
].join("\n");
