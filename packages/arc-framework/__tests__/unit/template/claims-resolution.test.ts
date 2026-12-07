/** Verify claim matching, precedence, and install resolution from parsed claims. */

import { describe, expect, it } from "vitest";
import {
  claimedSkillNames,
  claimedSkillNamesForCommand,
  decideClaim,
  matchesClaimTarget,
  resolveInstallSet,
} from "../../../src/lib/template/claims-resolution.js";
import { InstallClaimsTableSchema } from "../../../src/lib/template/claims-schema.js";

describe("matchesClaimTarget", () => {
  it("keeps wildcards within segments and preserves literal characters", () => {
    const matches = {
      acrossSegments: matchesClaimTarget("a/*.md", "a/b/c.md"),
      leadingDot: matchesClaimTarget("*.md", ".hidden.md"),
      leadingDotInNestedSegment: matchesClaimTarget("skills/*/SKILL.md", "skills/.x/SKILL.md"),
      dotAfterLiteralPrefix: matchesClaimTarget("a*.md", "a.b.md"),
      explicitLeadingDot: matchesClaimTarget(".*.md", ".hidden.md"),
      emptyWildcard: matchesClaimTarget("a*b*c.md", "abc.md"),
      overlappingLiterals: matchesClaimTarget("a*a", "a"),
      punctuationInGlob: matchesClaimTarget("docs/guide[1]+*.md", "docs/guide[1]+notes.md"),
      punctuationInLiteral: matchesClaimTarget("docs/guide[1].md", "docs/guide1.md"),
    };

    expect(matches, "wildcards should stay within a segment and respect leading dots").toEqual({
      acrossSegments: false,
      leadingDot: false,
      leadingDotInNestedSegment: false,
      dotAfterLiteralPrefix: true,
      explicitLeadingDot: true,
      emptyWildcard: true,
      overlappingLiterals: false,
      punctuationInGlob: true,
      punctuationInLiteral: false,
    });
  });
});

describe("decideClaim", () => {
  it("gives a literal claim precedence over all matching globs", () => {
    const { claims } = InstallClaimsTableSchema.parse({
      prompts: [],
      claims: [
        { target: "*.md", class: "Framework" },
        { target: "README.md", class: "Scaffolded" },
        { target: "READ*.md", class: "Configurable" },
      ],
    });

    expect(decideClaim(claims, "README.md"), "the literal claim should decide").toEqual({
      kind: "decided",
      claimIndex: 1,
      claim: claims[1],
    });
  });

  it("decides with the only matching glob", () => {
    const { claims } = InstallClaimsTableSchema.parse({
      prompts: [],
      claims: [
        { target: "docs/*.txt", class: "Framework" },
        { target: "docs/*.md", class: "Configurable" },
      ],
    });

    expect(decideClaim(claims, "docs/guide.md"), "the matching glob should decide").toEqual({
      kind: "decided",
      claimIndex: 1,
      claim: claims[1],
    });
  });

  it("reports the tied indexes when two globs match", () => {
    const { claims } = InstallClaimsTableSchema.parse({
      prompts: [],
      claims: [
        { target: "docs/*.md", class: "Framework" },
        { target: "docs/other.md", class: "Scaffolded" },
        { target: "docs/g*.md", class: "Configurable" },
      ],
    });

    expect(decideClaim(claims, "docs/guide.md"), "both matching globs should tie").toEqual({
      kind: "ambiguous",
      claimIndexes: [0, 2],
    });
  });

  it("reports only the tied literal indexes when two literals and a glob match", () => {
    const { claims } = InstallClaimsTableSchema.parse({
      prompts: [],
      claims: [
        { target: "docs/guide.md", class: "Framework" },
        { target: "docs/*.md", class: "Scaffolded" },
        { target: "docs/guide.md", class: "Configurable" },
      ],
    });

    expect(decideClaim(claims, "docs/guide.md"), "both matching literals should tie").toEqual({
      kind: "ambiguous",
      claimIndexes: [0, 2],
    });
  });

  it("reports an unclaimed path when no target matches", () => {
    const { claims } = InstallClaimsTableSchema.parse({
      prompts: [],
      claims: [
        { target: "docs/guide.md", class: "Framework" },
        { target: "docs/*.txt", class: "Configurable" },
      ],
    });

    expect(decideClaim(claims, "docs/other.md"), "an unmatched path should be unclaimed").toEqual({
      kind: "unclaimed",
    });
  });
});

describe("claimedSkillNames", () => {
  it("returns sorted names of matched skill sources regardless of claim conditions or ties", () => {
    const literalClaim = {
      target: "system/.internal/skills/arc-alpha/SKILL.md",
      class: "Configurable",
      condition: "pm.mode == arc-in-git",
    };
    const table = InstallClaimsTableSchema.parse({
      prompts: [],
      claims: [
        { target: "system/.internal/skills/arc-*/SKILL.md", class: "Framework" },
        { target: "system/.internal/skills/arc-z*/SKILL.md", class: "Framework" },
        literalClaim,
        { target: "system/.internal/skills/arc-nested/deep/SKILL.md", class: "Framework" },
        { target: "system/.internal/skills/arc-notes/README.md", class: "Framework" },
      ],
    });
    const listing = [
      "system/.internal/skills/arc-zulu/SKILL.md",
      "system/.internal/skills/arc-alpha/SKILL.md",
      "system/.internal/skills/arc-nested/deep/SKILL.md",
      "system/.internal/skills/arc-notes/README.md",
      "system/.internal/skills/arc-alpha/SKILL.md",
    ];
    const literalOnly = InstallClaimsTableSchema.parse({ prompts: [], claims: [literalClaim] });

    expect(
      [claimedSkillNames(table, listing), claimedSkillNames(literalOnly, listing)],
      "only listed skill sources matched by at least one claim should contribute unique names",
    ).toEqual([["arc-alpha", "arc-zulu"], ["arc-alpha"]]);
  });

  it("refuses an ambiguous claim before a command reads the claimed skills", () => {
    const skill = "system/.internal/skills/arc-example/SKILL.md";
    const claim = { target: skill, class: "Framework" };
    const ambiguous = InstallClaimsTableSchema.parse({ prompts: [], claims: [claim, claim] });
    const single = InstallClaimsTableSchema.parse({ prompts: [], claims: [claim] });

    expect(() => claimedSkillNamesForCommand(ambiguous, [skill]), "name the package defect as install resolution does")
      .toThrow(expect.objectContaining({ code: "install.claim-ambiguous" }));
    expect(claimedSkillNamesForCommand(single, [skill])).toEqual(["arc-example"]);
  });

  it("omits matched skill sources without the framework prefix", () => {
    const table = InstallClaimsTableSchema.parse({
      prompts: [],
      claims: [{ target: "system/.internal/skills/*/SKILL.md", class: "Framework" }],
    });
    const listing = [
      "system/.internal/skills/local-tool/SKILL.md",
      "system/.internal/skills/arc-alpha/SKILL.md",
    ];

    expect(claimedSkillNames(table, listing), "only names starting with arc- should appear").toEqual(["arc-alpha"]);
  });
});

describe("resolveInstallSet", () => {
  it("installs files when their equality or inequality condition holds", () => {
    const table = InstallClaimsTableSchema.parse({
      prompts: [],
      claims: [
        { target: "managed.md", class: "Configurable", condition: "pm.mode == arc-in-git" },
        { target: "README.md", class: "Framework" },
        { target: "external.md", class: "Scaffolded", condition: "pm.mode != arc-in-git" },
      ],
    });
    const listing = ["external.md", "README.md", "managed.md"];
    const managed = resolveInstallSet(table, listing, { "pm.mode": "arc-in-git" });
    const external = resolveInstallSet(table, listing, { "pm.mode": "external" });

    expect(
      [managed.installed, external.installed].map((files) => files.map(({ templatePath }) => templatePath)),
      "each configuration should install the eligible files in listing order",
    ).toEqual([["README.md", "managed.md"], ["external.md", "README.md"]]);
  });

  it("reports the class of a conditionally excluded literal that outranks a glob", () => {
    const table = InstallClaimsTableSchema.parse({
      prompts: [],
      claims: [
        { target: "*.md", class: "Framework", condition: "pm.mode != none" },
        { target: "managed.md", class: "Configurable", condition: "pm.mode == arc-in-git" },
      ],
    });

    const { installed, classifications } = resolveInstallSet(table, ["managed.md"], { "pm.mode": "external" });
    expect(installed).toEqual([]);
    expect(classifications, "the excluded path should retain its literal claim's class").toEqual(
      new Map([["managed.md", "Configurable"]]),
    );
  });

  it("installs a template source at its rendered path and reports its source class", () => {
    const table = InstallClaimsTableSchema.parse({
      prompts: [],
      claims: [{ target: "docs/*.template.md", class: "Configurable" }],
    });

    const { installed, classifications } = resolveInstallSet(table, ["docs/guide.template.md"], {});
    expect(installed, "the template should install at its rendered output path").toEqual([
      { templatePath: "docs/guide.template.md", outputPath: "docs/guide.md", classification: "Configurable" },
    ]);
    expect(classifications).toEqual(new Map([["docs/guide.template.md", "Configurable"]]));
  });

  it.each([
    {
      label: "an unsafe source",
      target: "docs/*/guide.md",
      listing: ["docs//guide.md"],
      message: "Invalid template source path",
    },
    {
      label: "a collision between install outputs",
      target: "*.md",
      listing: ["guide.template.md", "guide.md"],
      message: 'map to the same output "guide.md"',
    },
  ])("propagates the layout error for $label", ({ label, target, listing, message }) => {
    const table = InstallClaimsTableSchema.parse({
      prompts: [],
      claims: [{ target, class: "Framework" }],
    });

    expect(() => resolveInstallSet(table, listing, {}), `layout should reject ${label}`).toThrow(message);
  });

  it("reports unclaimed and ambiguous paths in listing order and installs only decided files", () => {
    const table = InstallClaimsTableSchema.parse({
      prompts: [],
      claims: [
        { target: "*.txt", class: "Framework" },
        { target: "shared*.txt", class: "Configurable" },
        { target: "guide.template.md", class: "Configurable" },
        { target: "docs/README.md", class: "Framework" },
        { target: "shared-literal.txt", class: "Framework" },
        { target: "shared-literal.txt", class: "Scaffolded" },
      ],
    });
    const listing = [
      "shared-literal.txt",
      "guide.md",
      "docs/README.md",
      "shared-other.txt",
      "unclaimed//notes.log",
      "guide.template.md",
    ];

    expect(resolveInstallSet(table, listing, {}), "unresolved paths should appear only in their reports").toEqual({
      installed: [
        { templatePath: "docs/README.md", outputPath: "docs/README.md", classification: "Framework" },
        { templatePath: "guide.template.md", outputPath: "guide.md", classification: "Configurable" },
      ],
      classifications: new Map([["docs/README.md", "Framework"], ["guide.template.md", "Configurable"]]),
      unclaimed: ["guide.md", "unclaimed//notes.log"],
      ambiguous: [
        { path: "shared-literal.txt", claimIndexes: [4, 5] },
        { path: "shared-other.txt", claimIndexes: [0, 1] },
      ],
    });
  });
});
