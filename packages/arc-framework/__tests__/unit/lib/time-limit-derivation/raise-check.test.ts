import { describe, expect, it } from "vitest";
import type { TimeLimitTable } from "../../../../src/lib/test-cost/time-limit.js";
import type { TimeLimitFitSettings } from "../../../../src/lib/time-limit-derivation/arithmetic.js";
import type { DeclarationKind, LimitDeclaration } from "../../../../src/lib/time-limit-derivation/classes.js";
import type { RaiseInput, RaisePlan } from "../../../../src/lib/time-limit-derivation/plan.js";
import { checkRaisePlan } from "../../../../src/lib/time-limit-derivation/raise-check.js";
import type { CaseSamples } from "../../../../src/lib/time-limit-derivation/samples.js";

const file = "__tests__/integration/sample.test.ts";
const settings: TimeLimitFitSettings = { linuxFloorMs: 500, percentile: 1, margin: 1.2, classRatio: 2, ceilingMs: 100_000 };
const current = { linux: 1, win32: 1.5, darwin: 1.25 };
const table: TimeLimitTable = { classes: { small: 1000, medium: 2000, large: 4000 }, factors: current };
const medium = { name: "medium", linuxMs: 2000, added: false };
const large = { name: "large", linuxMs: 4000, added: false };
const linuxSample = { runId: "104", platform: "Linux", artifactName: "full-portability-report-Linux-3-1" } as const;

function linux(fullName: string, durationMs: number): CaseSamples {
  return { platform: "Linux", file, fullName, failures: [], samples: [{ ...linuxSample, durationMs }] };
}

function declaration(id: string, kind: DeclarationKind, className: string, ...fullNames: readonly string[]): LimitDeclaration {
  return { id, kind, className, cases: fullNames.map(fullName => ({ file, fullName })) };
}

function input(changes: Partial<RaiseInput> = {}): RaiseInput {
  return { cases: [], table, settings, declarations: [], pairs: [], nameClass: linuxMs => `derived${linuxMs}ms`, ...changes };
}

function plan(changes: Partial<RaisePlan> = {}): RaisePlan {
  return { factors: current, added: [], raises: [], listed: [], ...changes };
}

const zero: TimeLimitTable = { classes: { nano: 2e-7, micro: 6e-7, small: 1000 }, factors: { linux: 1, win32: 0.5, darwin: 1 } };
const needsLarge = { cases: [linux("needs large", 3000)], declarations: [declaration("rises", "case", "small", "needs large")] };

describe("the final check of a raise plan", () => {
  it.each([
    ["a raise short of its slowest pass with the margin", input(needsLarge),
      plan({ raises: [{ id: "rises", from: "small", to: medium }] }),
      "The time-limit raise plan gives rises 2000 ms on linux, short of its 3000 ms pass with the 1.2 margin."],
    ["a raise past the ceiling", input({ settings: { ...settings, ceilingMs: 5000 },
      declarations: [declaration("rises", "case", "small")] }), plan({ raises: [{ id: "rises", from: "small", to: large }] }),
    "The time-limit raise plan gives rises 6000 ms on win32, past the 5000 ms ceiling."],
    ["a raise to a limit that is not a whole millisecond above 0", input({ table: zero,
      declarations: [declaration("rounds", "case", "nano")] }), plan({ factors: zero.factors,
      raises: [{ id: "rounds", from: "nano", to: { name: "micro", linuxMs: 6e-7, added: false } }] }),
    "The time-limit raise plan gives rounds 0 ms on win32, which is not a whole millisecond above 0."],
    ["a changed factor taking a class past the ceiling", input({ settings: { ...settings, ceilingMs: 6000 } }),
      plan({ factors: { ...current, win32: 2 } }),
      "The time-limit raise plan gives class large 8000 ms on win32, past the 6000 ms ceiling."],
    ["a changed factor rounding a class to 0 ms", input(), plan({ factors: { ...current, win32: 1e-10 } }),
      "The time-limit raise plan gives class small 0 ms on win32, which is not a whole millisecond above 0."],
    ["an added class past the ceiling", input({ settings: { ...settings, ceilingMs: 9000 } }),
      plan({ added: [{ name: "derived8000ms", linuxMs: 8000, added: true }] }),
      "The time-limit raise plan gives class derived8000ms 12000 ms on win32, past the 9000 ms ceiling."],
    ["an in-order pair put out of order", input({ declarations: [declaration("sweep hook", "hook", "large"),
      declaration("sweep", "case", "small")], pairs: [{ outer: "sweep hook", inner: "sweep" }] }),
    plan({ raises: [{ id: "sweep", from: "small", to: large }] }),
    "The time-limit raise plan puts sweep at 4000 ms on linux, not below sweep hook's 4000 ms."],
    ["a met floor broken", input({ declarations: [{ ...declaration("floored", "case", "small"), floors: { win32: 1500 } }] }),
      plan({ factors: { ...current, win32: 1 } }),
      "The time-limit raise plan puts floored at 1000 ms on win32, below its 1500 ms floor."],
  ] as const)("refuses %s, naming the declaration or class and the platform", (_, checked, planned, message) => {
    expect(() => checkRaisePlan(checked, planned)).toThrow(`${message} This is a defect in the fit, not in its input.`);
  });

  it("refuses settings the fit would refuse, before it checks the plan", () => {
    expect(() => checkRaisePlan(input({ settings: { ...settings, margin: 1.100000004 } }), plan()))
      .toThrow("Invalid time-limit fit setting margin: 1.100000004.");
  });

  it("lets a raise the plan lists as too slow fall short of its samples, and no other", () => {
    const tooSlow = input({ settings: { ...settings, ceilingMs: 9000 }, cases: [linux("too slow", 5000)],
      declarations: [declaration("below", "case", "small", "too slow")] });
    const raised = plan({ raises: [{ id: "below", from: "small", to: large }] });
    const listed = { kind: "too-slow", id: "below", className: "small", highest: large, raised: true,
      case: { file, fullName: "too slow" }, margin: 1.2,
      platforms: [{ platform: "linux", limitMs: 4000, samples: [{ ...linuxSample, durationMs: 5000 }] }] } as const;

    expect(() => checkRaisePlan(tooSlow, { ...raised, listed: [listed] })).not.toThrow();
    expect(() => checkRaisePlan(tooSlow, raised)).toThrow("gives below 4000 ms on linux, short of its 5000 ms pass");
  });
});
