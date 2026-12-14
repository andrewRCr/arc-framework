/** An evaluator's disclosure has one shape, and the same answers always give the same label. */
import { describe, expect, it } from "vitest";

import {
  DISCLOSED_GIVEN_KINDS,
  EvaluatorDisclosureSchema,
  RecordedEvaluatorDisclosureSchema,
  deriveEvaluatorLabel,
  type EvaluatorDisclosure,
  type EvaluatorStatements,
} from "../../../../../src/scripts/review-gate/core/evaluator-disclosure.js";
import { STANDARD_REVIEW_BASELINE_CONTRACT } from "../../../../../src/scripts/review-gate/policy/standard-review.js";
import {
  acceptedDisclosure,
  answeredStatements,
  evaluatorDisclosure,
  recordedDisclosure,
} from "../../../../fixtures/evaluator-disclosure.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../../../helpers/schema-assertion.js";

const CALLER_NOTE = "It says to keep the retry loop.";
const EXCLUDED = ["author-conclusions", "preferred-fixes", "self-verification-claims", "suspected-weak-spots"] as const;
const STATEMENTS = ["sessionFiles", "otherReviews", "workedIn", "given", "workedOnChange"] as const;

function withContributors(
  own: Partial<EvaluatorStatements>,
  ...contributors: readonly Partial<EvaluatorStatements>[]
): EvaluatorDisclosure {
  return { ...evaluatorDisclosure(own), contributors: contributors.map((statements, index) =>
    ({ reviewRunId: `chunk-${index + 1}`, statements: answeredStatements(statements) })) };
}

function without(statement: (typeof STATEMENTS)[number], from: EvaluatorStatements): EvaluatorStatements {
  return Object.fromEntries(Object.entries(from).filter(([name]) => name !== statement));
}

function label(disclosure: EvaluatorDisclosure) {
  return deriveEvaluatorLabel(EvaluatorDisclosureSchema.parse(disclosure));
}

describe("an author's run", () => {
  it.each<[string, Partial<EvaluatorStatements>]>([
    ["nothing else disclosed", {}],
    ["an excluded kind", { given: [{ kind: "preferred-fixes", note: CALLER_NOTE }] }],
    ["a caller-directed file", { sessionFiles: [{ name: "notes.md", origins: ["caller"], note: CALLER_NOTE }] }],
    ["a found report", { otherReviews: [{ name: "pass-1.md", origins: ["found"] }] }],
  ])("is what an evaluator that worked on the change gives, with %s", (_case, others) => {
    expect(label(evaluatorDisclosure({ ...others, workedOnChange: true }))).toBe("author-run");
  });
});

describe("a separation failure", () => {
  it.each(EXCLUDED)("follows from being given %s", (kind) => {
    expect(label(evaluatorDisclosure({ given: [{ kind: "review-scope" }, { kind, note: CALLER_NOTE }] })))
      .toBe("separation-failure");
  });

  it.each(["sessionFiles", "otherReviews"] as const)("follows from a caller-directed name in %s", (statement) => {
    expect(label(evaluatorDisclosure({ [statement]: [{ name: "notes.md", origins: ["caller"], note: CALLER_NOTE }] })))
      .toBe("separation-failure");
  });

  it("follows from a caller-directed report that is also listed as assigned", () => {
    expect(label(evaluatorDisclosure({ otherReviews: [
      { name: "pass-1.md", origins: ["assigned", "caller"], note: CALLER_NOTE },
    ] }))).toBe("separation-failure");
  });
});

describe("an independent run", () => {
  it.each<[string, Partial<EvaluatorStatements>]>([
    ["nothing loaded", {}],
    ["names it found", { sessionFiles: [{ name: "WORKING-MEMORY.md", origins: ["found"] }],
      otherReviews: [{ name: "pass-1.md", origins: ["found"] }] }],
    ["files its harness loaded", { sessionFiles: [{ name: "AGENTS.md", origins: ["harness"] }] }],
    ["a report the procedure assigned", { otherReviews: [{ name: "chunk-a", origins: ["assigned"], samePassRunId: "run-a" }] }],
    ["work outside the root", { workedIn: ["review-root", "/work/other"] }],
    ["the method's text and every neutral pointer", { given: [{ kind: "procedure-assigned" }, { kind: "method-text" },
      { kind: "review-scope" }, { kind: "governing-documents" }, { kind: "partition-and-coverage" },
      { kind: "fix-locations" }] }],
  ])("is what %s gives", (_case, statements) => {
    expect(label(evaluatorDisclosure(statements))).toBe("independent");
  });
});

describe("a missing answer", () => {
  const alone: EvaluatorStatements = { workedOnChange: true, given: [{ kind: "preferred-fixes", note: CALLER_NOTE }] };

  it.each(STATEMENTS)("gives no label when the evaluator leaves out or cannot say %s", (statement) => {
    const answered = answeredStatements({ ...alone });
    expect(label({ statements: without(statement, answered) })).toBeNull();
    expect(label({ statements: { ...answered, [statement]: "cannot-say" } })).toBeNull();
  });

  it.each(STATEMENTS)("gives no label when a contributor leaves out or cannot say %s", (statement) => {
    const answered = answeredStatements({ ...alone });
    for (const statements of [without(statement, answered), { ...answered, [statement]: "cannot-say" as const }]) {
      expect(label({ statements: answeredStatements({ workedOnChange: true }),
        contributors: [{ reviewRunId: "chunk-1", statements }] })).toBeNull();
    }
  });
});

describe("contributors", () => {
  const failure: Partial<EvaluatorStatements> = { given: [{ kind: "author-conclusions", note: CALLER_NOTE }] };
  const author: Partial<EvaluatorStatements> = { workedOnChange: true };

  it.each<[string, EvaluatorDisclosure, string]>([
    ["every account is independent", withContributors({}, {}, {}), "independent"],
    ["one contributor failed separation", withContributors({}, {}, failure), "separation-failure"],
    ["only the aggregate failed separation", withContributors(failure, {}, {}), "separation-failure"],
    ["one contributor is an author's run", withContributors(failure, author, {}), "author-run"],
  ])("give the worst label across the review when %s", (_case, disclosure, expected) => {
    expect(label(disclosure)).toBe(expected);
  });
});

describe("the disclosure's shape", () => {
  it.each<[string, "sessionFiles" | "otherReviews" | "given", Record<string, unknown>]>([
    ["a caller-directed file", "sessionFiles", { name: "notes.md", origins: ["caller"] }],
    ["a caller-directed report", "otherReviews", { name: "pass-1.md", origins: ["found", "caller"] }],
    ["an excluded kind", "given", { kind: "preferred-fixes" }],
  ])("accepts %s only with its one-line note", (_case, statement, entry) => {
    const accepts = (value: Record<string, unknown>) => EvaluatorDisclosureSchema
      .safeParse({ statements: { ...answeredStatements(), [statement]: [value] } }).success;
    expect([accepts(entry), accepts({ ...entry, note: CALLER_NOTE })]).toEqual([false, true]);
  });

  it("refuses a note that is empty or runs past one line", () => {
    for (const note of ["", "  ", "first\nsecond"]) {
      expect(EvaluatorDisclosureSchema.safeParse(evaluatorDisclosure({ given: [{ kind: "preferred-fixes", note }] })).success)
        .toBe(false);
    }
  });

  it("refuses a name with no origin", () => {
    expect(EvaluatorDisclosureSchema.safeParse(evaluatorDisclosure({ sessionFiles: [{ name: "notes.md", origins: [] }] })).success)
      .toBe(false);
  });

  it("has a kind for everything the rubric keeps from an evaluator", () => {
    expect(DISCLOSED_GIVEN_KINDS).toEqual(expect.arrayContaining(
      [...STANDARD_REVIEW_BASELINE_CONTRACT.evaluatorBoundary.excludedContext]));
  });
});

describe("a recorded disclosure", () => {
  it("carries an acceptance exactly when its label is a separation failure", () => {
    const { acceptance, ...unaccepted } = acceptedDisclosure();
    assertSchemaAccepts(RecordedEvaluatorDisclosureSchema, recordedDisclosure());
    assertSchemaAccepts(RecordedEvaluatorDisclosureSchema, acceptedDisclosure());
    assertSchemaRefuses(RecordedEvaluatorDisclosureSchema, unaccepted, ["acceptance"]);
    assertSchemaRefuses(RecordedEvaluatorDisclosureSchema, { ...recordedDisclosure(), acceptance }, ["acceptance"]);
  });

  it("refuses a label its statements and contributors do not give", () => {
    const { statements } = acceptedDisclosure();
    const chunk = { reviewRunId: "chunk-1", statements: acceptedDisclosure().statements };
    assertSchemaRefuses(RecordedEvaluatorDisclosureSchema, { statements, label: "independent" }, ["label"]);
    assertSchemaRefuses(RecordedEvaluatorDisclosureSchema,
      { ...recordedDisclosure(), contributors: [chunk] }, ["label"]);
    assertSchemaRefuses(RecordedEvaluatorDisclosureSchema,
      { ...acceptedDisclosure(), statements: recordedDisclosure().statements }, ["label"]);
    assertSchemaRefuses(RecordedEvaluatorDisclosureSchema,
      { ...recordedDisclosure({ workedOnChange: true }) }, ["label"]);
    assertSchemaAccepts(RecordedEvaluatorDisclosureSchema, { ...acceptedDisclosure(),
      statements: recordedDisclosure().statements, contributors: [chunk] });
  });

  it("never holds an author's run or a missing answer", () => {
    assertSchemaRefuses(RecordedEvaluatorDisclosureSchema, { ...recordedDisclosure(), label: "author-run" }, ["label"]);
    assertSchemaRefuses(RecordedEvaluatorDisclosureSchema,
      { ...recordedDisclosure(), statements: answeredStatements({ given: "cannot-say" }) }, ["statements", "given"]);
  });
});
