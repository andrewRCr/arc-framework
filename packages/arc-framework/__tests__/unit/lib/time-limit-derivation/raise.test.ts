import { describe, expect, it } from "vitest";
import { timeLimit } from "../../../helpers/time-limit.js";
import type { TimeLimitTable } from "../../../../src/lib/test-cost/time-limit.js";
import type { TimeLimitFitSettings } from "../../../../src/lib/time-limit-derivation/arithmetic.js";
import type { DerivationPlatform } from "../../../../src/lib/time-limit-derivation/artifacts.js";
import type { DeclarationKind, FitClass, LimitDeclaration } from "../../../../src/lib/time-limit-derivation/classes.js";
import type { RaiseInput, RaisePlan } from "../../../../src/lib/time-limit-derivation/plan.js";
import { planRaises } from "../../../../src/lib/time-limit-derivation/raise.js";
import type { CaseSamples, DurationSample } from "../../../../src/lib/time-limit-derivation/samples.js";
import { defaultCaseNeeds, projectDefaultFixture } from "../../../fixtures/time-limit-project-defaults.js";

const file = "__tests__/integration/sample.test.ts";
const archives: Record<DerivationPlatform, string> = {
  Windows: "full-portability-report-Windows-14-1",
  macOS: "full-portability-report-macOS-2-1",
  Linux: "full-portability-report-Linux-3-1",
};
const settings: TimeLimitFitSettings = { linuxFloorMs: 500, percentile: 1, margin: 1.2, classRatio: 2, ceilingMs: 100_000 };
const table: TimeLimitTable = {
  classes: { small: 1000, medium: 2000, large: 4000 },
  factors: { linux: 1, win32: 1.5, darwin: 1.25 },
};
const current = { linux: 1, win32: 1.5, darwin: 1.25 };

// a passing row's sample as the reader records it
function sample(platform: DerivationPlatform, durationMs: number, runId = "104"): DurationSample {
  return { runId, platform, artifactName: archives[platform], durationMs };
}

// the reader's shape: one group per platform, file and full name, with a sample for each passing row of a run read
function observed(platform: DerivationPlatform, fullName: string, durations: readonly number[]): CaseSamples {
  return {
    platform, file, fullName, failures: [],
    samples: durations.map((durationMs, index) => sample(platform, durationMs, String(104 - index))),
  };
}

function declaration(id: string, kind: DeclarationKind, className: string, ...fullNames: readonly string[]): LimitDeclaration {
  return { id, kind, className, cases: fullNames.map(fullName => ({ file, fullName })) };
}

function plan(cases: readonly CaseSamples[], declarations: readonly LimitDeclaration[] = [],
  changes: Partial<RaiseInput> = {}): RaisePlan {
  return planRaises({ cases, table, settings, declarations, pairs: [], nameClass: linuxMs => `derived${linuxMs}ms`,
    ...changes });
}

it("sizes every inheriting case under its mapped project default in a later derivation", () => {
  const { input, mapping, settings: fit } = projectDefaultFixture();
  const result = plan(input.reading.cases, mapping.declarations, { table: input.table, settings: fit });
  const cases = result.listed.filter(({ kind }) => kind === "default-case");

  expect(cases).toHaveLength(6);
  expect(cases).toEqual(expect.arrayContaining(defaultCaseNeeds(mapping, "laterMs").map(item => expect.objectContaining({
    ...item, needs: expect.objectContaining(item.needs),
  }))));
  expect(result.raises).toEqual([]);
});

describe("factors", () => {
  it("writes a platform's fitted factor where it rose and keeps the current one where it fell", () => {
    // Windows' ratio of 2 rises from 1.5, and macOS's 1.1 falls from 1.25
    const cases = [
      observed("Linux", "measured", [1000]), observed("Windows", "measured", [2000]), observed("macOS", "measured", [1100]),
    ];

    expect(plan(cases)).toEqual({ factors: { linux: 1, win32: 2, darwin: 1.25 }, added: [], raises: [], listed: [] });
  });

  it("keeps the current factor where the fitted one is rejected, and lists the computed value", () => {
    // the reader keeps a passing row's duration of 0, whose ratio of 0 is no factor
    const cases = [observed("Linux", "passes in no time", [1000]), observed("Windows", "passes in no time", [0])];

    expect(plan(cases)).toEqual({ factors: current, added: [], raises: [],
      listed: [{ kind: "factor-rejected", platform: "win32", computed: 0, kept: 1.5 }] });
  });

  it("withholds a factor raise that would take a table class above the ceiling, keeping the current factor", () => {
    // at 2, the top class would be 8,000 ms on Windows, past the 6,000 ms ceiling it meets at 1.5
    const cases = [observed("Linux", "measured", [1000]), observed("Windows", "measured", [2000])];

    expect(plan(cases, [], { settings: { ...settings, ceilingMs: 6000 } })).toEqual({ factors: current, added: [],
      raises: [], listed: [{ kind: "factor-withheld", platform: "win32", fitted: 2, kept: 1.5,
        breaches: [{ check: "ceiling", className: "large", platform: "win32", limitMs: 8000, ceilingMs: 6000 }] }] });
  });

  it("withholds a factor raise that would put an ordered pair out of order on its platform", () => {
    // at 0.34 on Windows, 3 and 2 ms round up to 2 and 1 ms; at 0.6, both round up to 2 ms
    const tiny: TimeLimitTable = { classes: { two: 2, three: 3, small: 1000 }, factors: { linux: 1, win32: 0.34, darwin: 1 } };
    const cases = [observed("Linux", "measured", [1000]), observed("Windows", "measured", [600])];
    const declarations = [declaration("waits", "helper", "three"), declaration("waited on", "case", "two")];

    expect(plan(cases, declarations, { table: tiny, pairs: [{ outer: "waits", inner: "waited on" }] })).toEqual({
      factors: tiny.factors, added: [], raises: [], listed: [{ kind: "factor-withheld", platform: "win32", fitted: 0.6,
        kept: 0.34, breaches: [{ check: "pair", outer: "waits", inner: "waited on", platform: "win32", outerMs: 2,
          innerMs: 2 }] }],
    });
  });

  it("withholds a factor raise above a fixed outer on the pair's platform", () => {
    const cases = [
      observed("Linux", "measured", [1000]), observed("Windows", "measured", [2000]), observed("macOS", "measured", [2000]),
    ];
    const declarations = [declaration("poll", "helper", "small")];
    const outer = { fixed: `${file}#DEADLINE`, ms: 1800 };
    const result = plan(cases, declarations, { pairs: [{ outer, inner: "poll", platforms: ["win32"] }] });

    expect(result).toEqual({
      factors: { linux: 1, win32: 1.5, darwin: 2 }, added: [], raises: [],
      listed: [{ kind: "factor-withheld", platform: "win32", fitted: 2, kept: 1.5,
        breaches: [{ check: "pair", outer: `${file}#DEADLINE`, inner: "poll", platform: "win32",
          outerMs: 1800, innerMs: 2000 }] }],
    });
  });
});

describe("the ceiling", () => {
  it("lists a table class already above the ceiling, with its platform and effective limit", () => {
    // large is 6,000 ms on Windows and 5,000 on macOS, where the ceiling allows 5,000
    expect(plan([], [], { settings: { ...settings, ceilingMs: 5000 } })).toEqual({ factors: current, added: [], raises: [],
      listed: [{ kind: "class-over-ceiling", className: "large", platform: "win32", limitMs: 6000, ceilingMs: 5000 }] });
  });

  it("withholds a factor raise on a platform where a table class is already above the ceiling", () => {
    // a raise to 2 would write large's 8,000 ms on Windows, further past the ceiling
    const cases = [observed("Linux", "measured", [1000]), observed("Windows", "measured", [2000])];

    expect(plan(cases, [], { settings: { ...settings, ceilingMs: 5000 } })).toEqual({ factors: current, added: [],
      raises: [], listed: [
        { kind: "class-over-ceiling", className: "large", platform: "win32", limitMs: 6000, ceilingMs: 5000 },
        { kind: "factor-withheld", platform: "win32", fitted: 2, kept: 1.5,
          breaches: [{ check: "ceiling", className: "large", platform: "win32", limitMs: 8000, ceilingMs: 5000 }] },
      ] });
  });
});

describe("classes", () => {
  it("raises a case or suite declaration to the class its samples need when that is above its own, and keeps it otherwise", () => {
    const cases = [
      observed("Linux", "needs medium", [1500]), observed("Linux", "needs small", [100]),
      observed("Linux", "also needs medium", [1500]),
    ];
    const declarations = [
      declaration("rises", "case", "small", "needs medium"), declaration("falls", "suite", "large", "needs small"),
      declaration("holds", "suite", "medium", "also needs medium"),
    ];

    expect(plan(cases, declarations)).toEqual({ factors: current, added: [], listed: [],
      raises: [{ id: "rises", from: "small", to: { name: "medium", linuxMs: 2000, added: false } }] });
  });

  it("writes a class above the table's top one when a raised declaration takes it", () => {
    // 4,000 ms needs 4,800, above the top class, so the ladder's next class, 1,000 × 2³, is added
    const derived = { name: "derived8000ms", linuxMs: 8000, added: true };

    expect(plan([observed("Linux", "needs more", [4000])], [declaration("rises", "case", "large", "needs more")]))
      .toEqual({ factors: current, added: [derived], listed: [], raises: [{ id: "rises", from: "large", to: derived }] });
  });

  it("never sizes or raises a helper or hook declaration, whatever its samples", () => {
    const cases = [observed("Linux", "waits on a helper", [3000]), observed("Linux", "runs a hook", [3000])];
    const declarations = [
      declaration("helper limit", "helper", "small", "waits on a helper"), declaration("hook limit", "hook", "small", "runs a hook"),
    ];

    expect(plan(cases, declarations)).toEqual({ factors: current, added: [], raises: [], listed: [] });
  });

  it("keeps a project default's class and reports each of its cases whose own samples need a higher one", () => {
    const cases = [
      observed("Linux", "fits the default", [1000]), observed("Linux", "needs large", [3000]),
      observed("Linux", "needs an added class", [4000]),
    ];
    const declarations = [
      declaration("unit default", "default", "medium", "fits the default", "needs large", "needs an added class", "never passes"),
    ];
    const reported = (fullName: string, needs: FitClass, durationMs: number) => ({
      kind: "default-case", id: "unit default", case: { file, fullName }, className: "medium", outcome: "fits", needs,
      decidedBy: { platform: "linux", file, fullName, sample: sample("Linux", durationMs), limitMs: needs.linuxMs },
    });

    // the class only a default's case needs is reported, never added
    expect(plan(cases, declarations)).toEqual({ factors: current, added: [], raises: [], listed: [
      reported("needs an added class", { name: "derived8000ms", linuxMs: 8000, added: true }, 4000),
      reported("needs large", { name: "large", linuxMs: 4000, added: false }, 3000),
    ] });
  });

  it("lists every case that misses the highest class, with each over-ceiling platform and run", () => {
    const cases = [
      observed("Linux", "first", [5000, 3400, 100]), observed("Windows", "first", [7500]),
      observed("macOS", "second", [4900]), observed("Linux", "fits", [1000]),
    ];
    const raised = plan(cases, [declaration("suite", "suite", "small", "second", "fits", "first")],
      { settings: { ...settings, ceilingMs: 9000 } });

    expect(raised.raises).toEqual([{ id: "suite", from: "small", to: { name: "large", linuxMs: 4000, added: false } }]);
    expect(raised.listed.filter(({ kind }) => kind === "too-slow")).toEqual([
      { kind: "too-slow", id: "suite", className: "small", raised: true, highest: { name: "large", linuxMs: 4000, added: false },
        case: { file, fullName: "first" }, margin: 1.2, platforms: [
          { platform: "linux", limitMs: 4000, samples: [sample("Linux", 3400, "103"), sample("Linux", 5000)] },
          { platform: "win32", limitMs: 6000, samples: [sample("Windows", 7500)] },
        ] },
      { kind: "too-slow", id: "suite", className: "small", raised: true, highest: { name: "large", linuxMs: 4000, added: false },
        case: { file, fullName: "second" }, margin: 1.2,
        platforms: [{ platform: "darwin", limitMs: 5000, samples: [sample("macOS", 4900)] }] },
    ]);
  });

  it("raises a declaration too slow for the ceiling to the highest class it allows, and lists it raised or not", () => {
    // the ladder's next class, 8,000 ms, would be 12,000 on Windows, past the 9,000 ms ceiling, so large is the highest
    const cases = [observed("Linux", "too slow below large", [5000]), observed("Linux", "too slow at large", [5000])];
    const declarations = [
      declaration("below", "case", "small", "too slow below large"), declaration("at", "suite", "large", "too slow at large"),
    ];
    const large = { name: "large", linuxMs: 4000, added: false };
    const tooSlow = (id: string, className: string, fullName: string, raised: boolean) => ({ kind: "too-slow", id,
      className, highest: large, case: { file, fullName }, margin: 1.2,
      platforms: [{ platform: "linux", limitMs: 4000, samples: [sample("Linux", 5000)] }],
      raised });

    expect(plan(cases, declarations, { settings: { ...settings, ceilingMs: 9000 } })).toEqual({ factors: current, added: [],
      raises: [{ id: "below", from: "small", to: large }],
      listed: [tooSlow("at", "large", "too slow at large", false), tooSlow("below", "small", "too slow below large", true)],
    });
  });

  it("reports a default's case too slow for the ceiling with the highest class it allows, above the default's or not", () => {
    const cases = [observed("Linux", "too slow under medium", [5000]), observed("Linux", "too slow under large", [5000])];
    const declarations = [
      declaration("medium default", "default", "medium", "too slow under medium"),
      declaration("large default", "default", "large", "too slow under large"),
    ];
    const large = { name: "large", linuxMs: 4000, added: false };
    const reported = (id: string, className: string, fullName: string) => ({ kind: "default-case", id,
      case: { file, fullName }, className, outcome: "too-slow", needs: large,
      ceiling: { margin: 1.2, platforms: [{ platform: "linux", limitMs: 4000, samples: [sample("Linux", 5000)] }] },
      decidedBy: { platform: "linux", file, fullName, sample: sample("Linux", 5000), limitMs: 4000 } });

    expect(plan(cases, declarations, { settings: { ...settings, ceilingMs: 9000 } })).toEqual({ factors: current,
      added: [], raises: [], listed: [reported("large default", "large", "too slow under large"),
        reported("medium default", "medium", "too slow under medium")] });
  });

  it("decides each class under the factors to be written", () => {
    // Windows' factor rises from 1.5 to 2.5, where 3,500 ms needs medium's 5,000 ms, not the 6,000 large has at 1.5
    const cases = [
      observed("Linux", "measured", [1000]), observed("Windows", "measured", [2500]),
      observed("Windows", "slow on Windows", [3500]),
    ];

    expect(plan(cases, [declaration("rises", "case", "small", "slow on Windows")])).toEqual({
      factors: { ...current, win32: 2.5 }, added: [], listed: [],
      raises: [{ id: "rises", from: "small", to: { name: "medium", linuxMs: 2000, added: false } }],
    });
  });
});

describe("ordered pairs", () => {
  it("withholds a class raise that would meet or exceed a fixed outer", () => {
    const cases = [observed("Linux", "needs large", [3000])];
    const declarations = [declaration("poll", "case", "small", "needs large")];
    const outer = { fixed: `${file}#DEADLINE`, ms: 4000 };

    expect(plan(cases, declarations, { pairs: [{ outer, inner: "poll", platforms: ["linux", "darwin"] }] })).toEqual({
      factors: current, added: [], raises: [],
      listed: [{ kind: "raise-withheld", id: "poll", from: "small", to: { name: "large", linuxMs: 4000, added: false },
        breaches: [
          { check: "pair", outer: `${file}#DEADLINE`, inner: "poll", platform: "linux", outerMs: 4000, innerMs: 4000 },
          { check: "pair", outer: `${file}#DEADLINE`, inner: "poll", platform: "darwin", outerMs: 4000, innerMs: 5000 },
        ] }],
    });
  });

  it("writes a classed outer's raise above a fixed inner", () => {
    const cases = [observed("Linux", "needs medium", [1500])];
    const declarations = [declaration("waits", "case", "small", "needs medium")];
    const inner = { fixed: `${file}#DEADLINE`, ms: 900 };

    expect(plan(cases, declarations, { pairs: [{ outer: "waits", inner }] })).toEqual({
      factors: current, added: [], listed: [],
      raises: [{ id: "waits", from: "small", to: { name: "medium", linuxMs: 2000, added: false } }],
    });
  });

  it("lists fixed pairs already out of order by ID and lets the factor rise", () => {
    const cases = [observed("Linux", "measured", [1000]), observed("Windows", "measured", [2000])];
    const a = { fixed: `${file}#A`, ms: 1000 };
    const b = { fixed: `${file}#B`, ms: 1000 };
    const c = { fixed: `${file}#C`, ms: 2000 };

    expect(plan(cases, [], { pairs: [
      { outer: b, inner: c, platforms: ["win32"] },
      { outer: a, inner: c, platforms: ["win32"] },
      { outer: c, inner: a, platforms: ["win32"] },
      { outer: a, inner: b, platforms: ["win32"] },
    ] })).toEqual({
      factors: { linux: 1, win32: 2, darwin: 1.25 }, added: [], raises: [],
      listed: [
        { kind: "pair-out-of-order", outer: `${file}#A`, inner: `${file}#B`, platform: "win32", outerMs: 1000, innerMs: 1000 },
        { kind: "pair-out-of-order", outer: `${file}#A`, inner: `${file}#C`, platform: "win32", outerMs: 1000, innerMs: 2000 },
        { kind: "pair-out-of-order", outer: `${file}#B`, inner: `${file}#C`, platform: "win32", outerMs: 1000, innerMs: 2000 },
      ],
    });
  });

  it("lists a pair already out of order on each platform, and lets it block nothing", () => {
    const cases = [observed("Linux", "needs large", [3000])];
    const declarations = [declaration("outer", "helper", "small"), declaration("inner", "case", "medium", "needs large")];
    const outOfOrder = (platform: string, outerMs: number, innerMs: number) => ({ kind: "pair-out-of-order",
      outer: "outer", inner: "inner", platform, outerMs, innerMs });

    expect(plan(cases, declarations, { pairs: [{ outer: "outer", inner: "inner" }] })).toEqual({ factors: current,
      added: [], raises: [{ id: "inner", from: "medium", to: { name: "large", linuxMs: 4000, added: false } }],
      listed: [outOfOrder("linux", 1000, 2000), outOfOrder("win32", 1500, 3000), outOfOrder("darwin", 1250, 2500)] });
  });

  it("withholds an inner's raise that would put an in-order pair out of order, beside one that keeps its pair in order", () => {
    const cases = [observed("Linux", "needs large", [3000]), observed("Linux", "needs medium", [1500])];
    const declarations = [
      declaration("sweep hook", "hook", "large"), declaration("sweep", "case", "small", "needs large"),
      declaration("ready hook", "hook", "large"), declaration("ready", "case", "small", "needs medium"),
    ];
    const pairs = [{ outer: "sweep hook", inner: "sweep" }, { outer: "ready hook", inner: "ready" }];
    const level = (platform: string, limitMs: number) => ({ check: "pair", outer: "sweep hook", inner: "sweep", platform,
      outerMs: limitMs, innerMs: limitMs });

    expect(plan(cases, declarations, { pairs })).toEqual({ factors: current, added: [],
      raises: [{ id: "ready", from: "small", to: { name: "medium", linuxMs: 2000, added: false } }],
      listed: [{ kind: "raise-withheld", id: "sweep", from: "small", to: { name: "large", linuxMs: 4000, added: false },
        breaches: [level("linux", 4000), level("win32", 6000), level("darwin", 5000)] }] });
  });

  it("withholds again where a withheld raise leaves another raise breaking a pair, until none does", () => {
    // the middle's raise to large meets the top's 4,000 ms, and once withheld, its medium no longer clears the bottom's
    const cases = [observed("Linux", "needs large", [3000]), observed("Linux", "needs medium", [1500])];
    const declarations = [
      declaration("z top", "hook", "large"), declaration("m middle", "suite", "medium", "needs large"),
      declaration("a bottom", "case", "small", "needs medium"),
    ];
    const pairs = [{ outer: "z top", inner: "m middle" }, { outer: "m middle", inner: "a bottom" }];
    const level = (outer: string, inner: string, [linux, win32, darwin]: readonly number[]) =>
      [["linux", linux], ["win32", win32], ["darwin", darwin]].map(([platform, limitMs]) => ({ check: "pair", outer, inner,
        platform, outerMs: limitMs, innerMs: limitMs }));
    const medium = { name: "medium", linuxMs: 2000, added: false };
    const large = { name: "large", linuxMs: 4000, added: false };

    expect(plan(cases, declarations, { pairs })).toEqual({ factors: current, added: [], raises: [], listed: [
      { kind: "raise-withheld", id: "a bottom", from: "small", to: medium,
        breaches: level("m middle", "a bottom", [2000, 3000, 2500]) },
      { kind: "raise-withheld", id: "m middle", from: "medium", to: large,
        breaches: level("z top", "m middle", [4000, 6000, 5000]) },
    ] });
  }, timeLimit("derived1140ms"));
});

describe("floors", () => {
  it("lists a declaration whose effective limit stays below its floor, and never writes it down", () => {
    const cases = [observed("Linux", "needs medium", [1500])];
    const declarations = [
      { ...declaration("floored", "case", "small"), floors: { win32: 2000 } },
      { ...declaration("lifted", "case", "small", "needs medium"), floors: { linux: 1500 } },
      { ...declaration("met", "suite", "medium"), floors: { darwin: 2500 } },
    ];

    expect(plan(cases, declarations)).toEqual({ factors: current, added: [],
      raises: [{ id: "lifted", from: "small", to: { name: "medium", linuxMs: 2000, added: false } }],
      listed: [{ kind: "below-floor", id: "floored", platform: "win32", floorMs: 2000, currentMs: 1500, writtenMs: 1500 }] });
  });
});

describe("whole milliseconds", () => {
  it("withholds a factor raise under which a table class's limit is not a whole millisecond above zero", () => {
    // 2e-7 ms times 2 rounds to 0 ms, which a timer reads as no limit
    const zero: TimeLimitTable = { classes: { nano: 2e-7, small: 1000 }, factors: { linux: 1, win32: 1, darwin: 1 } };
    const cases = [observed("Linux", "measured", [1000]), observed("Windows", "measured", [2000])];

    expect(plan(cases, [], { table: zero })).toEqual({ factors: zero.factors, added: [], raises: [], listed: [
      { kind: "factor-withheld", platform: "win32", fitted: 2, kept: 1,
        breaches: [{ check: "whole", className: "nano", platform: "win32", limitMs: 0 }] },
    ] });
  });

  it("withholds a class raise to a class whose limit on some platform is not a whole millisecond above zero", () => {
    // 6e-7 ms rounds up to 1 ms on Linux, which covers 0.5 ms with the margin, but to 0 ms on Windows at 0.5
    const zero: TimeLimitTable = { classes: { nano: 2e-7, micro: 6e-7, small: 1000 }, factors: { linux: 1, win32: 0.5,
      darwin: 1 } };
    const cases = [
      observed("Linux", "measured", [1000]), observed("Windows", "measured", [500]),
      observed("Linux", "takes half a millisecond", [0.5]),
    ];

    expect(plan(cases, [declaration("rounds to none", "case", "nano", "takes half a millisecond")], { table: zero }))
      .toEqual({ factors: zero.factors, added: [], raises: [], listed: [{ kind: "raise-withheld", id: "rounds to none",
        from: "nano", to: { name: "micro", linuxMs: 6e-7, added: false },
        breaches: [{ check: "whole", className: "micro", platform: "win32", limitMs: 0 }] }] });
  });
});

describe("inputs the raise cannot apply", () => {
  it.each([
    ["a class the table does not hold", { declarations: [declaration("unknown", "case", "missing")] },
      "Time-limit declaration unknown names class missing, which the table does not hold."],
    ["one ID given twice", { declarations: [declaration("twice", "case", "small"), declaration("twice", "suite", "medium")] },
      "Time-limit declaration ID twice is given twice."],
    ["a pair naming no declaration", { declarations: [declaration("outer", "hook", "large")],
      pairs: [{ outer: "outer", inner: "absent" }] }, "Time-limit pair outer over absent names no declaration absent."],
    ["a factor of 0, which a raise would otherwise replace", { table: { classes: table.classes, factors: { ...current,
      win32: 0 } } }, "Time-limit factor win32 is 0."],
  ] as const)("refuses %s", (_, changes: Partial<RaiseInput>, message) => {
    expect(() => plan([], changes.declarations ?? [], changes)).toThrow(message);
  });
});

describe("from samples to the one consistent set of raises", () => {
  const cases = [
    observed("Linux", "registers first", [1000, 1000]), observed("Windows", "registers first", [2000]),
    observed("macOS", "registers first", [1100]),
    observed("Linux", "registers second", [600]), observed("Windows", "registers second", [1080]),
    observed("Linux", "needs more", [5000]), observed("Linux", "too slow", [9000, 9000]),
    observed("Linux", "needs large", [3000]), observed("Linux", "fits the default", [100]),
    observed("Linux", "needs more than the default", [3500]), observed("Linux", "waits on a helper", [3000]),
  ];
  const declarations = [
    declaration("each call", "case", "small", "registers first", "registers second"),
    declaration("big call", "suite", "large", "needs more"),
    declaration("slow call", "case", "medium", "too slow"),
    declaration("mid call", "case", "medium", "needs large"),
    declaration("unit default", "default", "medium", "fits the default", "needs more than the default"),
    declaration("helper limit", "helper", "small", "waits on a helper"),
    { ...declaration("floored call", "case", "small"), floors: { darwin: 1300 } },
    declaration("guard hook", "hook", "large"), declaration("outer hook", "hook", "large"),
    { ...declaration("budget helper", "helper", "medium"), floors: { linux: 2500 } },
  ];
  const pairs = [
    { outer: "guard hook", inner: "mid call" }, { outer: "outer hook", inner: "each call" },
    { outer: "budget helper", inner: "slow call" }, { outer: "helper limit", inner: "budget helper" },
  ];
  const changes = { settings: { ...settings, ceilingMs: 20_000 }, pairs };

  it("raises factors and classes consistently, lists the rest, and decides the same from the same input in another order", () => {
    const result = plan(cases, declarations, changes);

    // Windows' ratios are 2 and 1.8, so its factor rises to 2; the ladder then stops at 8,000 ms, 16,000 on Windows
    const derived = { name: "derived8000ms", linuxMs: 8000, added: true };
    const medium = { name: "medium", linuxMs: 2000, added: false };
    const level = (platform: string, limitMs: number) => ({ kind: "pair-out-of-order", outer: "budget helper",
      inner: "slow call", platform, outerMs: limitMs, innerMs: limitMs });
    const under = (platform: string, outerMs: number) => ({ kind: "pair-out-of-order", outer: "helper limit",
      inner: "budget helper", platform, outerMs, innerMs: 2 * outerMs });
    const guarded = (platform: string, limitMs: number) => ({ check: "pair", outer: "guard hook", inner: "mid call",
      platform, outerMs: limitMs, innerMs: limitMs });
    expect(result).toEqual({
      factors: { linux: 1, win32: 2, darwin: 1.25 },
      added: [derived],
      raises: [
        { id: "big call", from: "large", to: derived }, { id: "each call", from: "small", to: medium },
        { id: "slow call", from: "medium", to: derived },
      ],
      listed: [
        level("linux", 2000), level("win32", 3000), level("darwin", 2500),
        under("linux", 1000), under("win32", 1500), under("darwin", 1250),
        { kind: "raise-withheld", id: "mid call", from: "medium", to: { name: "large", linuxMs: 4000, added: false },
          breaches: [guarded("linux", 4000), guarded("win32", 8000), guarded("darwin", 5000)] },
        { kind: "default-case", id: "unit default", case: { file, fullName: "needs more than the default" },
          className: "medium", outcome: "fits", needs: derived, decidedBy: { platform: "linux", file,
            fullName: "needs more than the default", sample: sample("Linux", 3500), limitMs: 8000 } },
        { kind: "too-slow", id: "slow call", className: "medium", highest: derived, raised: true,
          case: { file, fullName: "too slow" }, margin: 1.2, platforms: [
            { platform: "linux", limitMs: 8000, samples: [sample("Linux", 9000, "103"), sample("Linux", 9000)] },
          ] },
        { kind: "below-floor", id: "budget helper", platform: "linux", floorMs: 2500, currentMs: 2000, writtenMs: 2000 },
        { kind: "below-floor", id: "floored call", platform: "darwin", floorMs: 1300, currentMs: 1250, writtenMs: 1250 },
      ],
    });

    const reordered: TimeLimitTable = {
      classes: Object.fromEntries(Object.entries(table.classes).reverse()),
      factors: Object.fromEntries(Object.entries(table.factors).reverse()),
    };
    expect(plan([...cases].reverse().map(group => ({ ...group, samples: [...group.samples].reverse() })),
      [...declarations].reverse().map(declared => ({ ...declared, cases: [...declared.cases].reverse() })),
      { ...changes, table: reordered, pairs: [...pairs].reverse() })).toEqual(result);
  });
});
