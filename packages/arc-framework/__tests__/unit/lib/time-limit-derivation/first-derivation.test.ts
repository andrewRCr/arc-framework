import { describe, expect, it } from "vitest";
import { effectiveTimeLimit } from "../../../../src/lib/test-cost/time-limit.js";
import type { TimeLimitFitSettings } from "../../../../src/lib/time-limit-derivation/arithmetic.js";
import type { DerivationPlatform } from "../../../../src/lib/time-limit-derivation/artifacts.js";
import { planFirstDerivation, type FirstDerivationInput,
  type FirstDerivationSite } from "../../../../src/lib/time-limit-derivation/first-derivation.js";
import { limitsOf, type PlatformLimits } from "../../../../src/lib/time-limit-derivation/limits.js";
import type { CaseSamples } from "../../../../src/lib/time-limit-derivation/samples.js";
import { defaultCaseNeeds, projectDefaultFixture } from "../../../fixtures/time-limit-project-defaults.js";

const file = "__tests__/integration/example.test.ts";
const settings: TimeLimitFitSettings = {
  linuxFloorMs: 50, percentile: 0.5, margin: 1.2, classRatio: 3.2, ceilingMs: 2_300_000,
};
const classes = {
  unused: 25, bottom: 100, short: 250, default: 5_000, nested: 30_000, medium: 60_000, long: 120_000,
};
const table = { classes, factors: { linux: 1, win32: 1, darwin: 1 } };

function limits(ms: number): PlatformLimits {
  return { linux: ms, win32: ms, darwin: ms };
}

function site(id: string, className: keyof typeof classes, kind: Exclude<FirstDerivationSite["kind"], "default"> = "helper",
  ...names: string[]): FirstDerivationSite {
  return { id, kind, className, today: limits(classes[className]), cases: names.map(fullName => ({ file, fullName })) };
}

function passed(platform: DerivationPlatform, fullName: string, ...durations: number[]): CaseSamples {
  return { platform, file, fullName, failures: [], samples: durations.map((durationMs, index) => ({
    platform, durationMs, runId: String(104 + index), artifactName: `full-portability-report-${platform}-1-1`,
  })) };
}

function plan(sites: readonly FirstDerivationSite[], overrides: Partial<FirstDerivationInput> = {}):
  ReturnType<typeof planFirstDerivation> {
  return planFirstDerivation({ sites, settings, table, cases: [], pairs: [], hookBound: {}, ...overrides });
}

const windowsTwice = [passed("Linux", "ratio", 100), passed("Windows", "ratio", 200)];

it("sizes every inheriting case against its mapped default on the fresh ladder", () => {
  const { input, mapping, settings: fit } = projectDefaultFixture();
  const sites = mapping.declarations.map((declaration): FirstDerivationSite => ({
    ...declaration, today: limitsOf(input.table, declaration.className), kind: "default",
    option: declaration.binding?.name.endsWith("_HOOK_TIMEOUT") === true ? "hookTimeout" : "testTimeout",
  }));
  const result = plan(sites, { table: input.table, settings: fit, cases: input.reading.cases });
  const cases = result.listed.filter(({ kind }) => kind === "default-case");

  expect(result.status).toBe("ready");
  expect(cases).toHaveLength(6);
  expect(cases).toEqual(expect.arrayContaining(defaultCaseNeeds(mapping, "firstMs").map(item => expect.objectContaining({
    ...item, needs: expect.objectContaining(item.needs),
  }))));
});

describe("the fresh ladder", () => {
  it("starts from the smallest class named at a site and writes each rung through the highest one taken", () => {
    const result = plan([site("top", "medium"), site("bottom", "bottom"), site("short", "short")]);

    expect(result).toMatchObject({
      status: "ready",
      writes: [
        { id: "bottom", from: "bottom", to: { name: "derived100ms", linuxMs: 100 } },
        { id: "short", from: "short", to: { name: "derived320ms", linuxMs: 320 } },
        { id: "top", from: "medium", to: { name: "derived107375ms", linuxMs: 107_375 } },
      ],
    });
    expect(result.status === "ready" && result.classes).toEqual({
      derived100ms: 100, derived320ms: 320, derived1024ms: 1_024, derived3277ms: 3_277,
      derived10486ms: 10_486, derived33555ms: 33_555, derived107375ms: 107_375,
    });
  });

  it("fits nearest-rank factors from slowest passing samples, rounding up and holding factors below one at one", () => {
    const cases = [
      passed("Linux", "one", 100, 200), passed("Windows", "one", 201, 397), passed("macOS", "one", 150),
      passed("Linux", "two", 100), passed("Windows", "two", 400), passed("macOS", "two", 120),
      passed("Linux", "floor", 50), passed("Windows", "floor", 50), passed("macOS", "floor", 50),
    ];

    expect(plan([site("bottom", "bottom")], { cases })).toMatchObject({
      status: "ready", factors: { linux: 1, win32: 1.99, darwin: 1 },
    });
  });

  it("stops before a rung that is under the ceiling on Linux but over it on Windows", () => {
    const result = plan([site("bottom", "bottom"), site("top", "medium")], {
      cases: windowsTwice, settings: { ...settings, ceilingMs: 160_000 },
    });
    expect(result).toMatchObject({ status: "stopped", causes: [
      { kind: "site-over-ceiling", id: "top", rule: "today", platform: "linux",
        requiredMs: 60_000, highestMs: 33_555, ceilingMs: 160_000 },
      { kind: "site-over-ceiling", id: "top", rule: "today", platform: "darwin",
        requiredMs: 60_000, highestMs: 33_555, ceilingMs: 160_000 },
    ] });
  });

  it("keeps the nested site's 90,000 ms Windows limit when the wrapper goes away", () => {
    const nested = { ...site("nested", "nested"), today: { linux: 30_000, win32: 90_000, darwin: 30_000 } };
    const result = plan([site("bottom", "bottom"), nested], { cases: windowsTwice });

    expect(result).toMatchObject({ status: "ready", factors: { linux: 1, win32: 2, darwin: 1 },
      writes: [{ id: "bottom", to: { linuxMs: 100 } },
        { id: "nested", to: { name: "derived107375ms", linuxMs: 107_375 } }] });
    expect(result.status === "ready" && effectiveTimeLimit(result, "derived107375ms", "win32")).toBe(214_750);
  });
});

function project(id: string, option: "testTimeout" | "hookTimeout", className: keyof typeof classes,
  ...names: string[]): FirstDerivationSite {
  return { ...site(id, className, "helper", ...names), kind: "default", projects: [id], option };
}

describe("sample sizing", () => {
  it("covers the slowest passing case of a suite on each platform with the margin and keeps today's larger limit", () => {
    const result = plan([
      site("bottom", "bottom"), site("suite", "short", "suite", "small", "slower"),
      site("keeps today", "default", "case", "faster"),
    ], { cases: [
      ...windowsTwice, passed("Linux", "small", 150), passed("Windows", "slower", 1_750, 1_200),
      passed("macOS", "slower", 800), passed("Linux", "faster", 200),
    ] });

    expect(result).toMatchObject({ status: "ready", writes: [
      { id: "bottom", to: { linuxMs: 100 } },
      { id: "keeps today", to: { linuxMs: 10_486 } },
      { id: "suite", to: { linuxMs: 3_277 } },
    ], listed: [] });
  });

  it("takes today's rounded-up limit at an explicit hook and helper even when their samples need more", () => {
    const result = plan([
      site("bottom", "bottom"), site("ci-build-transfer setup", "long", "hook", "slow hook"),
      site("helper", "short", "helper", "slow helper"),
    ], { cases: [passed("Linux", "slow hook", 450_000), passed("Linux", "slow helper", 9_000)] });

    expect(result).toMatchObject({ status: "ready", writes: [
      { id: "bottom", to: { linuxMs: 100 } },
      { id: "ci-build-transfer setup", to: { linuxMs: 343_598 } },
      { id: "helper", to: { linuxMs: 320 } },
    ], listed: [] });
  });

  it("lists both cases over the ceiling under one suite with their platforms and runs", () => {
    const result = plan([site("bottom", "bottom"), site("suite", "short", "suite", "second", "first", "fits")], {
      settings: { ...settings, ceilingMs: 160_000 },
      cases: [...windowsTwice, passed("Windows", "first", 65_000, 60_000), passed("Linux", "second", 35_000),
        passed("Linux", "fits", 100)],
    });

    const highest = { name: "derived33555ms", linuxMs: 33_555, added: true };
    expect(result).toMatchObject({ status: "ready", writes: [{ id: "bottom" }, { id: "suite", to: highest }] });
    expect(result.listed).toEqual([
      { kind: "too-slow", id: "suite", className: "short", raised: true, highest,
        case: { file, fullName: "first" }, margin: 1.2, platforms: [{ platform: "win32", limitMs: 67_110, samples: [
          { platform: "Windows", runId: "104", artifactName: "full-portability-report-Windows-1-1", durationMs: 65_000 },
          { platform: "Windows", runId: "105", artifactName: "full-portability-report-Windows-1-1", durationMs: 60_000 },
        ] }] },
      { kind: "too-slow", id: "suite", className: "short", raised: true, highest,
        case: { file, fullName: "second" }, margin: 1.2, platforms: [{ platform: "linux", limitMs: 33_555, samples: [
          { platform: "Linux", runId: "104", artifactName: "full-portability-report-Linux-1-1", durationMs: 35_000 },
        ] }] },
    ]);
  });

  it("takes the highest allowed class and lists the pass when even that class misses the margin", () => {
    const result = plan([site("bottom", "bottom"), site("slow", "short", "case", "slow pass")], {
      settings: { ...settings, ceilingMs: 160_000 },
      cases: [...windowsTwice, passed("Windows", "slow pass", 65_000)],
    });
    expect(result).toMatchObject({ status: "ready", writes: [
      { id: "bottom", to: { linuxMs: 100 } }, { id: "slow", to: { linuxMs: 33_555 } },
    ], listed: [{ kind: "too-slow", id: "slow", className: "short", raised: true,
      highest: { name: "derived33555ms", linuxMs: 33_555 },
      case: { file, fullName: "slow pass" }, margin: 1.2,
      platforms: [{ platform: "win32", limitMs: 67_110, samples: [{ durationMs: 65_000 }] }] }],
    });
  });

  it("lists an explicit class for a default's slower case and keeps the default at today's rounded-up value", () => {
    const result = plan([site("bottom", "bottom"), project("integration", "testTimeout", "default", "fast", "slow")], {
      cases: [passed("Linux", "fast", 5_000), passed("Linux", "slow", 9_000)],
    });
    expect(result).toMatchObject({ status: "ready", writes: [
      { id: "bottom", to: { linuxMs: 100 } }, { id: "integration", to: { linuxMs: 10_486 } },
    ], listed: [{ kind: "default-case", id: "integration", className: "default", case: { file, fullName: "slow" },
      outcome: "fits", needs: { name: "derived33555ms", linuxMs: 33_555 },
      decidedBy: { limitMs: 33_555, sample: { durationMs: 9_000 } } }],
    });
  });
});

describe("hard site bounds", () => {
  it("raises a declaration to its floor on the platform where the table records it", () => {
    const suite = { ...site("suite", "short", "suite"), floors: { win32: 8_000 } };
    const result = plan([site("bottom", "bottom"), suite], { cases: windowsTwice });

    expect(result).toMatchObject({ status: "ready", writes: [
      { id: "bottom", to: { linuxMs: 100 } }, { id: "suite", to: { name: "derived10486ms", linuxMs: 10_486 } },
    ] });
  });

  it("gives all project hooks one class that covers their own limits and the lifted setup bound", () => {
    const sites = [site("bottom", "bottom"), project("integration hook", "hookTimeout", "long"),
      project("unit hook", "hookTimeout", "short")];
    const lifted = plan(sites, { cases: windowsTwice, hookBound: { win32: 900_000 } });
    const todays = plan(sites, { cases: windowsTwice });

    expect(lifted).toMatchObject({ status: "ready", hookClass: "derived1099512ms", writes: [
      { id: "bottom", to: { linuxMs: 100 } },
      { id: "integration hook", to: { linuxMs: 1_099_512 } }, { id: "unit hook", to: { linuxMs: 1_099_512 } },
    ] });
    expect(todays).toMatchObject({ status: "ready", hookClass: "derived343598ms", writes: [
      { id: "bottom", to: { linuxMs: 100 } },
      { id: "integration hook", to: { linuxMs: 343_598 } }, { id: "unit hook", to: { linuxMs: 343_598 } },
    ] });
  });
});

describe("ordered pairs", () => {
  it("moves a classed outer one rung above its classed inner and settles a chain in one plan", () => {
    const result = plan([
      site("bottom", "bottom"), site("a", "bottom"), site("b", "bottom"), site("c", "bottom"),
    ], { pairs: [{ outer: "c", inner: "b" }, { outer: "b", inner: "a" }, { outer: "a", inner: "bottom" }] });
    expect(result).toMatchObject({ status: "ready", writes: [
      { id: "a", to: { linuxMs: 320 } }, { id: "b", to: { linuxMs: 1_024 } },
      { id: "bottom", to: { linuxMs: 100 } }, { id: "c", to: { linuxMs: 3_277 } },
    ], listed: [] });
  });

  it("clears a fixed inner's value on the pair's platform, including equality", () => {
    const result = plan([site("bottom", "bottom"), site("outer", "short")], {
      cases: windowsTwice, pairs: [{ outer: "outer", inner: { fixed: "deadline", ms: 640 }, platforms: ["win32"] }],
    });
    expect(result).toMatchObject({ status: "ready", writes: [
      { id: "bottom", to: { linuxMs: 100 } }, { id: "outer", to: { linuxMs: 1_024 } },
    ] });
  });

  it("keeps the interim class when the new inner would reach a fixed outer but the interim still fits", () => {
    const result = plan([site("bottom", "bottom"), site("poll", "short")], {
      cases: windowsTwice, pairs: [{ outer: { fixed: "deadline", ms: 640 }, inner: "poll", platforms: ["win32"] }],
    });
    expect(result).toMatchObject({ status: "ready", writes: [{ id: "bottom", to: { linuxMs: 100 } }],
      unwritten: [{ id: "poll", className: "short" }],
      listed: [{ kind: "pair-out-of-order", outer: "deadline", inner: "poll", platform: "win32",
        outerMs: 640, innerMs: 640 }],
    });
    expect(result.status === "ready" && result.classes).toEqual({ derived100ms: 100, short: 250 });
  });

  it("lists a cycle's classed sides and stops when their interim limits still break the pairs", () => {
    const result = plan([site("a", "bottom"), site("b", "short")], {
      pairs: [{ outer: "a", inner: "b", platforms: ["linux"] }, { outer: "b", inner: "a", platforms: ["linux"] }],
    });
    expect(result).toMatchObject({ status: "stopped",
      listed: [
        { kind: "pair-cycle", outer: "a", inner: "b", platform: "linux", outerMs: 100, innerMs: 320 },
        { kind: "pair-cycle", outer: "b", inner: "a", platform: "linux", outerMs: 320, innerMs: 100 },
      ],
      causes: [{ kind: "pair-out-of-order", outer: "a", inner: "b", platform: "linux", outerMs: 100, innerMs: 250 }],
    });
  });

  it("stops when the classed outer cannot take another rung within the ceiling", () => {
    const result = plan([site("bottom", "bottom"), site("inner", "short"), site("outer", "short")], {
      settings: { ...settings, ceilingMs: 500 }, pairs: [{ outer: "outer", inner: "inner", platforms: ["linux"] }],
    });
    expect(result).toMatchObject({ status: "stopped", causes: [
      { kind: "pair-over-ceiling", outer: "outer", inner: "inner", platform: "linux", innerMs: 320,
        highestMs: 320, ceilingMs: 500 },
    ] });
  });
});

describe("the final write", () => {
  it("adds the ladder through a successfully placed default override", () => {
    const result = plan([site("bottom", "bottom"), project("integration", "testTimeout", "default", "slow")], {
      cases: [passed("Linux", "slow", 9_000)],
      sourceEdits: { unwritten: new Set(), placedDefaultClasses: ["derived33555ms"] },
    });
    expect(result.status === "ready" && result.classes).toEqual({
      derived100ms: 100, derived320ms: 320, derived1024ms: 1_024, derived3277ms: 3_277,
      derived10486ms: 10_486, derived33555ms: 33_555,
    });
  });

  it("lists a case that fits the planned default but needs an explicit class after the default edit is refused", () => {
    const result = plan([site("bottom", "bottom"), project("integration", "testTimeout", "default", "slow")], {
      cases: [passed("Linux", "slow", 6_000)],
      sourceEdits: { unwritten: new Set(["integration"]), placedDefaultClasses: [] },
    });

    expect(result).toMatchObject({ status: "ready", classes: { derived100ms: 100, default: 5_000 },
      unwritten: [{ id: "integration", className: "default" }], listed: expect.arrayContaining([
        { kind: "default-case", id: "integration", className: "default", case: { file, fullName: "slow" },
          needs: { name: "derived10486ms", linuxMs: 10_486, added: true }, outcome: "fits",
          decidedBy: { file, fullName: "slow", platform: "linux", limitMs: 10_486,
            sample: { runId: "104", platform: "Linux", artifactName: "full-portability-report-Linux-1-1", durationMs: 6_000 } } },
      ]),
    });
  });

  it("checks final floors and pairs against the interim class when the outer's source edit is refused", () => {
    const outer = { ...site("outer", "short", "suite"), floors: { win32: 8_000 } };
    const result = plan([site("bottom", "bottom"), outer], {
      cases: windowsTwice, sourceEdits: { unwritten: new Set(["outer"]), placedDefaultClasses: [] },
      pairs: [{ outer: "outer", inner: { fixed: "inner", ms: 1_000 }, platforms: ["win32"] }],
    });

    expect(result).toMatchObject({ status: "stopped", causes: [
      { kind: "below-floor", id: "outer", platform: "win32", floorMs: 8_000, currentMs: 250, writtenMs: 500 },
      { kind: "pair-out-of-order", outer: "outer", inner: "inner", platform: "win32", outerMs: 500, innerMs: 1_000 },
    ], listed: [{ kind: "source-unwritten", id: "outer", className: "short",
      proposed: { name: "derived10486ms", linuxMs: 10_486 } }] });
  });

  it("reports all independent ceiling causes, including an interim class under the fitted factors", () => {
    const cases = [passed("Linux", "ratio", 100), passed("Windows", "ratio", 400)];
    const floor = { ...site("floor", "short", "case"), floors: { darwin: 170_000 } };
    const nested = { ...site("nested", "nested"), today: { linux: 30_000, win32: 90_000, darwin: 30_000 } };
    const result = plan([
      site("bottom", "bottom"), floor, project("hook", "hookTimeout", "short"), nested, site("too high", "medium"),
    ], {
      cases, hookBound: { win32: 900_000 }, settings: { ...settings, ceilingMs: 160_000 },
      sourceEdits: { unwritten: new Set(["nested", "too high"]), placedDefaultClasses: [] },
    });

    expect(result).toMatchObject({ status: "stopped",
      causes: expect.arrayContaining([
        { kind: "site-over-ceiling", id: "floor", rule: "floor", platform: "darwin", requiredMs: 170_000,
          highestMs: 33_555, ceilingMs: 160_000 },
        { kind: "site-over-ceiling", id: "hook", rule: "hook", platform: "win32", requiredMs: 900_000,
          highestMs: 134_220, ceilingMs: 160_000 },
        { kind: "site-over-ceiling", id: "too high", rule: "today", platform: "linux", requiredMs: 60_000,
          highestMs: 33_555, ceilingMs: 160_000 },
        { kind: "site-over-ceiling", id: "too high", rule: "today", platform: "darwin", requiredMs: 60_000,
          highestMs: 33_555, ceilingMs: 160_000 },
        { kind: "class-over-ceiling", className: "medium", platform: "win32", limitMs: 240_000, ceilingMs: 160_000 },
        { kind: "unwritten-over-ceiling", id: "nested", className: "nested", platform: "win32",
          limitMs: 360_000, ceilingMs: 160_000 },
      ]),
    });
  });
});
