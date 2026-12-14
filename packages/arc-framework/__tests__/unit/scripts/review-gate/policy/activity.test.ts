import { describe, expect, it } from "vitest";

import {
  bindReviewMethodActivity,
  resolveReviewMethodActivity,
  type ReviewMethodFilePort,
  type ReviewMethodActivityPort,
} from "../../../../../src/scripts/review-gate/policy/activity.js";
import { reduceReviewRouting } from "../../../../../src/scripts/review-gate/policy/routing.js";
import type { ReviewRoutingFacts } from "../../../../../src/scripts/review-gate/policy/routing-schema.js";

const facts: ReviewRoutingFacts = {
  schemaVersion: 1,
  changeSetState: "known",
  contentKind: "code-bearing",
  reviewRisk: "routine",
  changeDeterminacy: "ordinary",
  ownership: "self",
  surfaceAuthority: "ordinary",
  assurance: { workContext: "work-unit", workClass: "Light" },
  activity: { selfReview: true },
};

const port = (value: unknown): ReviewMethodActivityPort => ({
  readReviewMethodActivity: () => value,
});

const method = (name: string, active: unknown, extra: string[] = []): string => [
  "---",
  `name: ${name}`,
  "description: Review method",
  `active: ${String(active)}`,
  "override-active: false",
  ...extra,
  "---",
  "",
].join("\n");

const files = (values: Record<string, unknown>): ReviewMethodFilePort => ({
  readMethodFile: (name) => values[name],
});

describe("review method activity port", () => {
  it("routes without an inactive frontline reason when the method is off", () => {
    const bound = bindReviewMethodActivity(files({
      "code-review-frontline": method("code-review-frontline", false),
    }));
    const { activity } = resolveReviewMethodActivity(bound.activityPort);

    expect(reduceReviewRouting({ ...facts, activity }).reasons).not.toContain("frontline-inactive");
  });

  it.each([true, false])("routes without a frontline action when the method is %s", active => {
    const bound = bindReviewMethodActivity(files({
      "code-review-frontline": method("code-review-frontline", active),
    }));
    const { activity } = resolveReviewMethodActivity(bound.activityPort);

    expect(reduceReviewRouting({ ...facts, activity })).not.toHaveProperty("frontlineAction");
  });

  it("binds author activity without consulting the frontline method", () => {
    const bound = bindReviewMethodActivity(files({
      "code-review-author": method("code-review-author", true),
      "code-review-frontline": "invalid method file",
    }));

    expect(bound).toMatchObject({ diagnostics: [] });
    expect(bound.activations).not.toHaveProperty("frontlineReview");
    expect(resolveReviewMethodActivity(bound.activityPort).activity).toEqual({ selfReview: true });
  });

  it.each([true, false])("supplies closed author activity when the method is %s", selfReview => {
    expect(resolveReviewMethodActivity(port({ selfReview }))).toEqual({
      activity: { selfReview },
      diagnostics: [],
    });
  });

  it("diagnoses rejected fields and defaults malformed author activity conservatively", () => {
    expect(resolveReviewMethodActivity(port({ selfReview: "enabled" }))).toEqual({
      activity: { selfReview: true },
      diagnostics: ["activity.selfReview"],
    });
    expect(resolveReviewMethodActivity(port({ selfReview: false, extra: true }))).toEqual({
      activity: { selfReview: false },
      diagnostics: ["activity.extra"],
    });
  });

  it("binds package defaults and project activation through the injected activity port", () => {
    const defaults = bindReviewMethodActivity(files({}));
    expect(resolveReviewMethodActivity(defaults.activityPort).activity).toEqual({
      selfReview: true,
    });
    expect(defaults.activations.selfReview.source).toBe("package-default");

    const project = bindReviewMethodActivity(files({
      "code-review-author": method("code-review-author", false),
    }));
    expect(resolveReviewMethodActivity(project.activityPort)).toEqual({
      activity: { selfReview: false },
      diagnostics: [],
    });
    expect(project.activations.selfReview.source).toBe("project");
  });

  it("falls back for malformed project activation", () => {
    const bound = bindReviewMethodActivity(files({
      "code-review-author": "not frontmatter",
    }));
    expect(resolveReviewMethodActivity(bound.activityPort).activity).toEqual({
      selfReview: true,
    });
    expect(bound.diagnostics).toEqual(expect.arrayContaining([
      expect.stringContaining("code-review-author"),
    ]));
  });

  it("keeps activation independent of override population and mode", () => {
    const bound = bindReviewMethodActivity(files({
      "code-review-author": method("code-review-author", false, ["override-active: true", "override-mode: extend"])
        .replace("override-active: false\n", ""),
    }));
    expect(resolveReviewMethodActivity(bound.activityPort).activity).toEqual({
      selfReview: false,
    });
  });

  it("ignores inherited activity fields and diagnoses the absent facts", () => {
    const inherited: unknown = Object.create({ selfReview: false });

    const resolution = resolveReviewMethodActivity(port(inherited));

    expect(resolution.activity).toEqual({ selfReview: true });
    expect(resolution.diagnostics).toEqual([
      "activity",
      "activity.selfReview",
    ]);
  });
});
