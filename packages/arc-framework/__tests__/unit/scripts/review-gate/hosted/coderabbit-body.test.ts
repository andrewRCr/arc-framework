import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { finding, parseCodeRabbitReviewBody, parseCodeRabbitThreadFindings } from
  "../../../../../src/scripts/review-gate/hosted/coderabbit-body.js";
import type { HostedGitHubReview, HostedGitHubThreadComment } from
  "../../../../../src/scripts/review-gate/hosted/github.js";

const boldBadgeReviewBodyUrl = new URL(
  "../../../../fixtures/coderabbit-hosted/bold-badge-review-body.txt",
  import.meta.url,
);
const iconBadgeThreadCommentUrl = new URL(
  "../../../../fixtures/coderabbit-hosted/icon-badge-thread-comment.txt",
  import.meta.url,
);
const colonCountReviewBodyUrl = new URL(
  "../../../../fixtures/coderabbit-hosted/colon-count-review-body.txt",
  import.meta.url,
);
const dotBadgeThreadCommentUrl = new URL(
  "../../../../fixtures/coderabbit-hosted/dot-badge-thread-comment.txt",
  import.meta.url,
);

const badgeEmphasis = [
  ["italic", (label: string) => `_${label}_`],
  ["bold", (label: string) => `**${label}**`],
] as const;

function badgeLine(emphasize: (label: string) => string, ...labels: string[]): string {
  return labels.map(emphasize).join(" | ");
}

function calloutItem(title: string, fingerprint: string, bodyTitle: string): string {
  return `
> <details>
> <summary><em>🟠 Major</em> · ${title}</summary><blockquote>
>
> \`src/legacy.ts:12\`
> _🩺 Stability & Availability_ | _🟠 Major_
>
> **${bodyTitle}**
>
> <!-- cr-comment:v1:${fingerprint} -->
>
> </blockquote></details>`;
}

describe("CodeRabbit callout labels", () => {
  it.each(badgeEmphasis.flatMap(([form, emphasize]) => [
    ["Nitpick", "Ordinary wording", form, badgeLine(emphasize, "🩺 Stability & Availability", "🟡 Minor")],
    ["Outside diff range", "[nit] Pure wording", form, badgeLine(emphasize, "🩺 Stability & Availability", "🟡 Minor")],
  ]))("classifies minor %s callouts worded %j as nits with %s badges", (category, wording, _form, metadata) => {
    const review: HostedGitHubReview = {
      id: "PRR_NIT",
      url: "https://github.com/owner/repo/pull/42#pullrequestreview-nit",
      actorIdentity: "136622811",
      state: "approved",
      headSha: "a".repeat(40),
      submittedAt: "2026-07-23T12:05:00.000Z",
      body: `**Actionable comments posted: 0**

> [!CAUTION]
> **⚠️ ${category} comments (1)**
> <details>
> <summary><em>🟡 Minor</em> · Example · <code>legacy.ts:12</code></summary><blockquote>
>
> \`src/legacy.ts:12\`
> ${metadata}
>
> ${wording}
>
> <!-- cr-comment:v1:111111111111111111111111 -->
>
> </blockquote></details>`,
    };
    expect(parseCodeRabbitReviewBody(review)).toMatchObject({
      kind: "parsed",
      findings: [{ severity: "minor", nit: true }],
    });
  });

  it("retains duplicate titles with truthful clipping and falls back for a titleless summary", () => {
    const duplicateTitle = `Preserve ${"boundary ".repeat(80)}`;
    const duplicateSummary = `${duplicateTitle} · <code>legacy.ts:12</code>`;
    const review: HostedGitHubReview = {
      id: "PRR_1",
      url: "https://github.com/owner/repo/pull/42#pullrequestreview-1",
      actorIdentity: "136622811",
      state: "approved",
      headSha: "a".repeat(40),
      submittedAt: "2026-07-23T12:05:00.000Z",
      body: `**Actionable comments posted: 0**

> [!CAUTION]
> **⚠️ Outside diff range comments (3)**
>${calloutItem(duplicateSummary, "111111111111111111111111", "First body title")}
>${calloutItem(duplicateSummary, "222222222222222222222222", "Second body title")}
>${calloutItem("legacy.ts:12", "333333333333333333333333", "Body title fallback")}`,
    };

    const parsed = parseCodeRabbitReviewBody(review);

    expect(parsed.kind).toBe("parsed");
    if (parsed.kind !== "parsed") throw new Error("expected parsed callout fixture");
    expect(parsed.findings.map((finding) => ({
      sourceLabel: finding.sourceLabel,
      sourceLabelTruncated: finding.sourceLabelTruncated,
    }))).toEqual([
      { sourceLabel: Array.from(duplicateTitle).slice(0, 512).join(""), sourceLabelTruncated: true },
      { sourceLabel: Array.from(duplicateTitle).slice(0, 512).join(""), sourceLabelTruncated: true },
      { sourceLabel: "**Body title fallback**", sourceLabelTruncated: undefined },
    ]);
  });
});

describe("CodeRabbit inline thread labels", () => {
  function threadComment(body: string): HostedGitHubThreadComment {
    return {
      id: "123",
      reviewId: "PRR_1",
      replyToReviewId: null,
      actorIdentity: "136622811",
      body,
      url: "https://github.com/owner/repo/pull/42#discussion_r1",
      path: "src/a.ts",
      line: 7,
      headSha: "a".repeat(40),
    };
  }

  it("captures each marked finding in a folded inline comment with one thread settlement", () => {
    const comment = threadComment(`<!-- coderabbit-ai-generated:v1 -->

**<picture><img src="major.svg"></picture> Major** · **Correctness** · **Quick win**

**Keep the first saved change.**

<details>
<summary>Example</summary>

\`\`\`md
<!-- cr-comment:v1:01234567 -->
\`\`\`
</details>

<!-- cr-comment:v1:aaaaaaaa -->

_Source: Path instructions_

---

**🟡 Minor** · **Correctness** · **Quick win**

**Keep the second saved change.**

<!-- cr-comment:v1:bbbbbbbb -->`);

    expect(parseCodeRabbitThreadFindings("PRRT_1", comment)).toMatchObject({
      kind: "parsed",
      findings: [
        { findingId: "PRRT_1:123", origin: "review-thread", settlement: "reply-and-resolve",
          severity: "major", locus: "src/a.ts:7", sourceLabel: "**Keep the first saved change.**" },
        { findingId: "PRR_1:bbbbbbbb", origin: "review-body", settlement: "not-applicable",
          severity: "minor", locus: "src/a.ts:7", sourceLabel: "**Keep the second saved change.**",
          url: "https://github.com/owner/repo/pull/42#discussion_r1" },
      ],
    });
  });

  it("fails closed when a second inline marker has no separate finding", () => {
    const comment = threadComment(`_🟠 Major_

**Keep the saved change.**

<!-- cr-comment:v1:aaaaaaaa -->
<!-- cr-comment:v1:bbbbbbbb -->`);

    expect(parseCodeRabbitThreadFindings("PRRT_1", comment)).toEqual({
      kind: "malformed",
      reason: 'provider-folded-thread-findings-malformed: {"threadId":"PRRT_1","commentId":"123"}',
    });
  });

  describe.each(badgeEmphasis)("with %s badges", (_form, emphasize) => {
    const badges = badgeLine(emphasize, "🎯 Functional Correctness", "🟡 Minor", "⚡ Quick win");

    it.each([
      [
        "a title after the badge line",
        `${badges}\n\n**Match the file on a path boundary.**\n\nDetails.`,
        "**Match the file on a path boundary.**",
      ],
      [
        "a title after collapsed supporting analysis",
        `${badges}\r\n\r\n<details>\n<summary>🔎 Supported by static analysis</summary>\n\n**Script output**\n\n`
          + "<details>\n<summary>Nested</summary>\nMore.\n</details>\n</details>\n\n**Reject a stale scope replay.**\n",
        "**Reject a stale scope replay.**",
      ],
      [
        "a title after the provider's generated-content marker",
        `<!-- coderabbit-ai-generated:v1 -->\n\n${badges}\n\n**Match the file on a path boundary.**\n\nDetails.`,
        "**Match the file on a path boundary.**",
      ],
      [
        "a title after a marker that follows the badge line",
        `${badges}\n\n<!-- cr-indicator-types:potential_issue -->\n\n**Match the file on a path boundary.**\n`,
        "**Match the file on a path boundary.**",
      ],
      [
        "a severity line that carries its own text",
        `${emphasize("🟠 Major")} broken boundary\n\nDetails.`,
        `${emphasize("🟠 Major")} broken boundary`,
      ],
    ])("labels an inline finding from %s", (_shape, body, label) => {
      expect(finding("PRRT_1", threadComment(body))).toMatchObject({ severity: expect.any(String), sourceLabel: label });
    });

    it("reads the grade from the badge rather than emphasized prose without the badge emoji", () => {
      const body = `${emphasize("Major")} boundary drift\n\n${badges}\n\n**Match the file on a path boundary.**`;

      expect(finding("PRRT_1", threadComment(body))).toMatchObject({ severity: "minor" });
    });

    it("reads no grade from emphasized prose alone", () => {
      expect(finding("PRRT_1", threadComment(`${emphasize("Critical")} boundary drift\n\nDetails.`))).toBeNull();
    });

    it("keeps a bold title that shares the badge line as the label", () => {
      const body = `${emphasize("🟡 Minor")} | **Fix the boundary.**\n\nDetails.`;

      expect(finding("PRRT_1", threadComment(body))).toMatchObject({
        severity: "minor",
        sourceLabel: `${emphasize("🟡 Minor")} | **Fix the boundary.**`,
      });
    });

    it("carries no label when only badges and collapsed content remain", () => {
      const labelled = finding(
        "PRRT_1",
        threadComment(`${badges}\n\n<details>\n<summary>Only analysis</summary>\n</details>`),
      );

      expect(labelled).toMatchObject({ severity: "minor" });
      expect(labelled).not.toHaveProperty("sourceLabel");
    });
  });
});

describe.each(badgeEmphasis)("CodeRabbit grouped supplemental severity with %s badges", (_form, emphasize) => {
  function groupedReview(
    metadata: string,
    prose = `The prose refers to ${emphasize("🟠 Major")} priority, but does not supply provider metadata.`,
  ): HostedGitHubReview {
    return {
      id: "PRR_GROUPED",
      url: "https://github.com/owner/repo/pull/42#pullrequestreview-grouped",
      actorIdentity: "136622811",
      state: "approved",
      headSha: "a".repeat(40),
      submittedAt: "2026-07-23T12:05:00.000Z",
      body: `<details>
<summary>🧹 Nitpick comments (1)</summary><blockquote>
<details>
<summary>src/a.ts (1)</summary><blockquote>

\`7\`: ${metadata}

${prose}

<!-- cr-comment:v1:aaaaaaaaaaaaaaaaaaaaaaaa -->

</blockquote></details>
</blockquote></details>`,
    };
  }

  it("rejects a grade supplied only by explanatory prose", () => {
    expect(parseCodeRabbitReviewBody(groupedReview(badgeLine(emphasize, "📐 Maintainability & Code Quality"))))
      .toMatchObject({
        kind: "malformed",
        reason: expect.stringContaining("provider-body-finding-severity-unrecognized"),
      });
  });

  it("retains the grade from the matched metadata line", () => {
    const parsed = parseCodeRabbitReviewBody(groupedReview(
      badgeLine(emphasize, "📐 Maintainability & Code Quality", "🔵 Trivial"),
    ));
    expect(parsed).toMatchObject({
      kind: "parsed",
      findings: [{ severity: "minor", nit: true, locus: "src/a.ts:7" }],
    });
  });
});

describe.each(badgeEmphasis)("CodeRabbit grouped supplemental locus with %s badges", (_form, emphasize) => {
  it.each([
    ["an identifier", "mode"],
    ["a line number", "2"],
  ])("keeps the line locus when finding prose opens with %s in inline code and emphasis", (_shape, code) => {
    const review: HostedGitHubReview = {
      id: "PRR_GROUPED",
      url: "https://github.com/owner/repo/pull/42#pullrequestreview-grouped",
      actorIdentity: "136622811",
      state: "approved",
      headSha: "a".repeat(40),
      submittedAt: "2026-07-23T12:05:00.000Z",
      body: `<details>
<summary>🧹 Nitpick comments (1)</summary><blockquote>
<details>
<summary>src/a.ts (1)</summary><blockquote>

\`7-9\`: ${badgeLine(emphasize, "📐 Maintainability & Code Quality", "🔵 Trivial")}

**Keep the mode explicit.**

\`${code}\`: ${emphasize("must")} stay a closed set.

<!-- cr-comment:v1:aaaaaaaaaaaaaaaaaaaaaaaa -->

</blockquote></details>
</blockquote></details>`,
    };

    expect(parseCodeRabbitReviewBody(review)).toMatchObject({
      kind: "parsed",
      findings: [{ severity: "minor", locus: "src/a.ts:7-9", sourceLabel: "**Keep the mode explicit.**" }],
    });
  });
});

describe("CodeRabbit bold-badge review body", () => {
  it("parses the grouped nitpick from a review CodeRabbit posted with bold badges", async () => {
    const review: HostedGitHubReview = {
      id: "PRR_BOLD",
      url: "https://github.com/owner/repo/pull/42#pullrequestreview-bold",
      actorIdentity: "136622811",
      state: "commented",
      headSha: "a".repeat(40),
      submittedAt: "2026-10-06T01:37:08.000Z",
      body: await readFile(boldBadgeReviewBodyUrl, "utf8"),
    };

    const parsed = parseCodeRabbitReviewBody(review);

    expect(parsed).toEqual({
      kind: "parsed",
      actionableCount: null,
      supplementalCounts: { nitpick: 1, "outside-diff": 0, other: 0 },
      findings: [expect.objectContaining({
        findingId: "PRR_BOLD:5c5d68124d9c257974ca3454",
        fingerprint: "5c5d68124d9c257974ca3454",
        severity: "minor",
        nit: true,
        locus: "packages/arc-framework/src/scripts/review-gate/status-errand.ts:413-418",
        sourceLabel: "**Inject the raw Git executor into the contribution proof.**",
      })],
    });
  });
});

describe("CodeRabbit review-body section headers", () => {
  async function htmlReview(): Promise<HostedGitHubReview> {
    // https://github.com/andrewRCr/arc-framework/pull/1433#pullrequestreview-6163888795
    return {
      id: "PRR_kwDOP8ODB88AAAABb2V6mw",
      url: "https://github.com/andrewRCr/arc-framework/pull/1433#pullrequestreview-6163888795",
      actorIdentity: "136622811",
      state: "changes-requested",
      headSha: "a".repeat(40),
      submittedAt: "2026-12-03T00:00:00.000Z",
      body: await readFile(new URL(
        "../../../../fixtures/coderabbit-hosted/actionable-findings-v1-review-body.txt",
        import.meta.url,
      ), "utf8"),
    };
  }

  it("identifies the outside-diff item when its review body supplies no severity", async () => {
    const review = await htmlReview();
    expect(parseCodeRabbitReviewBody(review)).toEqual({
      kind: "malformed",
      reason: "provider-body-finding-severity-unrecognized: " + JSON.stringify({
        category: "outside-diff",
        fingerprint: "4027c449b85b2f2dc0281312",
        locus: "packages/arc-framework/arc/reference/strategies/arc/strategy-work-organization.md:1045-1046",
        review: review.url,
        remedy: "Read the finding in the provider review and obtain another review of the same head.",
      }),
    });
  });

  it("reads the HTML finding when its metadata includes a severity badge", async () => {
    const review = await htmlReview();
    const body = review.body.replace(
      "<code>1045–1046</code> · ",
      "<code>1045–1046</code> · <strong>🟡 Minor</strong> · ",
    );
    expect(parseCodeRabbitReviewBody({ ...review, body })).toMatchObject({
      kind: "parsed",
      actionableCount: 6,
      supplementalCounts: { "outside-diff": 1, nitpick: 0, other: 0 },
      findings: [{
        fingerprint: "4027c449b85b2f2dc0281312",
        locus: "packages/arc-framework/arc/reference/strategies/arc/strategy-work-organization.md:1045-1046",
        severity: "minor",
        sourceLabel: "Qualify the batch allocation fallback by protection mode.",
      }],
    });
  });

  const nitpickHeader = "<summary>🧹 Nitpick comments: 1</summary>";

  async function colonCountReview(body = (text: string) => text): Promise<HostedGitHubReview> {
    return {
      id: "PRR_COLON",
      url: "https://github.com/owner/repo/pull/42#pullrequestreview-colon",
      actorIdentity: "136622811",
      state: "commented",
      headSha: "a".repeat(40),
      submittedAt: "2026-10-23T20:17:48.000Z",
      body: body(await readFile(colonCountReviewBodyUrl, "utf8")),
    };
  }

  it("parses the grouped nitpick from a review CodeRabbit posted with colon counts", async () => {
    expect(parseCodeRabbitReviewBody(await colonCountReview())).toEqual({
      kind: "parsed",
      actionableCount: null,
      supplementalCounts: { nitpick: 1, "outside-diff": 0, other: 0 },
      findings: [expect.objectContaining({
        findingId: "PRR_COLON:db6b75842d7626a57adad521",
        severity: "minor",
        nit: true,
        locus: "packages/arc-framework/__tests__/integration/pre-commit-installed-validators.test.ts:121-123",
        sourceLabel: "**Assert the complete cohort-consistency and ROADMAP notices.**",
      })],
    });
  });

  it("reads a section header that opens with an icon image", async () => {
    const icon = "<picture><img src=\"https://storage.googleapis.com/coderabbit_public_assets/"
      + "review-comment-icons-v1/broom.svg\" width=\"16\" height=\"16\" align=\"absmiddle\" alt=\"\"></picture>";
    const review = await colonCountReview((body) =>
      body.replace(nitpickHeader, `<summary>${icon} Nitpick comments: 1</summary>`));

    expect(parseCodeRabbitReviewBody(review)).toMatchObject({
      kind: "parsed",
      supplementalCounts: { nitpick: 1 },
      findings: [{ fingerprint: "db6b75842d7626a57adad521" }],
    });
  });

  it("reads the findings in a counted section whose label it does not know", async () => {
    const review = await colonCountReview((body) =>
      body.replace(nitpickHeader, "<summary>♻️ Duplicate comments: 1</summary>"));

    expect(parseCodeRabbitReviewBody(review)).toMatchObject({
      kind: "parsed",
      supplementalCounts: { nitpick: 0, "outside-diff": 0, other: 1 },
      findings: [{ fingerprint: "db6b75842d7626a57adad521", severity: "minor" }],
    });
  });

  it("fails closed when a finding marker sits in a section that carries no count", async () => {
    const review = await colonCountReview((body) =>
      body.replace(nitpickHeader, "<summary>♻️ Duplicate comments</summary>"));

    expect(parseCodeRabbitReviewBody(review)).toEqual({
      kind: "malformed",
      reason: "provider-supplemental-marker-unattributed: "
        + "{\"markers\":1,\"fingerprint\":\"db6b75842d7626a57adad521\"}",
    });
  });

  it("ignores a finding marker quoted in fenced code outside every section", () => {
    const review: HostedGitHubReview = {
      id: "PRR_FENCED",
      url: "https://github.com/owner/repo/pull/42#pullrequestreview-fenced",
      actorIdentity: "136622811",
      state: "commented",
      headSha: "a".repeat(40),
      submittedAt: "2026-10-23T20:17:48.000Z",
      body: "**Actionable comments posted: 1**\n\n```md\n<!-- cr-comment:v1:aaaaaaaaaaaaaaaaaaaaaaaa -->\n```\n",
    };

    expect(parseCodeRabbitReviewBody(review)).toMatchObject({ kind: "parsed", actionableCount: 1, findings: [] });
  });
});

function iconBadge(grade: string): string {
  return `<picture><img src="https://storage.googleapis.com/coderabbit_public_assets/review-comment-icons-v1/${
    grade.toLowerCase()}-16.svg" width="16" height="16" align="absmiddle" alt=""></picture> ${grade}`;
}

describe("CodeRabbit icon-image badges", () => {
  it("reads the grade and label from an inline thread CodeRabbit posted with an icon badge", async () => {
    const comment: HostedGitHubThreadComment = {
      id: "4365700538",
      reviewId: "PRR_ICON",
      replyToReviewId: null,
      actorIdentity: "136622811",
      body: await readFile(iconBadgeThreadCommentUrl, "utf8"),
      url: "https://github.com/owner/repo/pull/42#discussion_r4365700538",
      path: "packages/arc-framework/src/commands/update.ts",
      line: 393,
      headSha: "a".repeat(40),
    };

    expect(finding("PRRT_ICON", comment)).toMatchObject({
      severity: "major",
      sourceLabel: "**Check generated skill files before writing.**",
    });
  });

  it.each(badgeEmphasis)("reads no grade from an %s icon without a grade label", (_form, emphasize) => {
    const body = `${emphasize(iconBadge("Major").replace(/ Major$/u, " boundary drift"))}\n\nDetails.`;
    const comment: HostedGitHubThreadComment = {
      id: "123",
      reviewId: "PRR_1",
      replyToReviewId: null,
      actorIdentity: "136622811",
      body,
      url: "https://github.com/owner/repo/pull/42#discussion_r1",
      path: "src/a.ts",
      line: 7,
      headSha: "a".repeat(40),
    };

    expect(finding("PRRT_1", comment)).toBeNull();
  });

  it.each(badgeEmphasis)("parses a grouped nitpick whose %s severity badge is an icon", (_form, emphasize) => {
    const review: HostedGitHubReview = {
      id: "PRR_GROUPED",
      url: "https://github.com/owner/repo/pull/42#pullrequestreview-grouped",
      actorIdentity: "136622811",
      state: "approved",
      headSha: "a".repeat(40),
      submittedAt: "2026-10-23T12:05:00.000Z",
      body: `<details>
<summary>🧹 Nitpick comments (1)</summary><blockquote>
<details>
<summary>src/a.ts (1)</summary><blockquote>

\`7\`: ${badgeLine(emphasize, "📐 Maintainability & Code Quality", iconBadge("Trivial"), "⚡ Quick win")}

**Keep the mode explicit.**

Details.

<!-- cr-comment:v1:aaaaaaaaaaaaaaaaaaaaaaaa -->

</blockquote></details>
</blockquote></details>`,
    };

    expect(parseCodeRabbitReviewBody(review)).toMatchObject({
      kind: "parsed",
      findings: [{ severity: "minor", nit: true, locus: "src/a.ts:7", sourceLabel: "**Keep the mode explicit.**" }],
    });
  });
});

describe("CodeRabbit dot-separated badges", () => {
  it("reads the grade and label from an inline thread CodeRabbit posted with dot-separated badges", async () => {
    const comment: HostedGitHubThreadComment = {
      id: "4367592734",
      reviewId: "PRR_DOT",
      replyToReviewId: null,
      actorIdentity: "136622811",
      body: await readFile(dotBadgeThreadCommentUrl, "utf8"),
      url: "https://github.com/owner/repo/pull/42#discussion_r4367592734",
      path: "packages/arc-framework/src/commands/init.ts",
      line: 250,
      headSha: "a".repeat(40),
    };

    expect(finding("PRRT_DOT", comment)).toMatchObject({
      severity: "major",
      sourceLabel: "**Preflight the generated state files.**",
    });
  });

  it.each(badgeEmphasis)("keeps a long %s icon-badge line ending in prose as the label, promptly", (_form, emphasize) => {
    const line = `${Array.from({ length: 25 }, () => emphasize(iconBadge("Minor"))).join(" · ")} and more prose`;
    const comment: HostedGitHubThreadComment = {
      id: "123",
      reviewId: "PRR_1",
      replyToReviewId: null,
      actorIdentity: "136622811",
      body: `${line}\n\n**Next title.**`,
      url: "https://github.com/owner/repo/pull/42#discussion_r1",
      path: "src/a.ts",
      line: 7,
      headSha: "a".repeat(40),
    };

    const started = performance.now();
    const labelled = finding("PRRT_1", comment);

    expect(performance.now() - started).toBeLessThan(1000);
    expect(labelled).toMatchObject({ severity: "minor", sourceLabelTruncated: true });
    expect(labelled?.sourceLabel?.startsWith(emphasize(iconBadge("Minor")))).toBe(true);
  });

  it.each(badgeEmphasis)("parses a grouped nitpick whose %s badges are dot-separated", (_form, emphasize) => {
    const badges = [iconBadge("Trivial"), "Maintainability & Code Quality", "Quick win"].map(emphasize).join(" · ");
    const review: HostedGitHubReview = {
      id: "PRR_GROUPED",
      url: "https://github.com/owner/repo/pull/42#pullrequestreview-grouped",
      actorIdentity: "136622811",
      state: "approved",
      headSha: "a".repeat(40),
      submittedAt: "2026-10-24T12:05:00.000Z",
      body: `<details>
<summary>🧹 Nitpick comments: 1</summary><blockquote>
<details>
<summary>src/a.ts (1)</summary><blockquote>

\`7-9\`: ${badges}

**Keep the mode explicit.**

\`2\`: ${emphasize("required")}

<!-- cr-comment:v1:aaaaaaaaaaaaaaaaaaaaaaaa -->

</blockquote></details>
</blockquote></details>`,
    };

    expect(parseCodeRabbitReviewBody(review)).toMatchObject({
      kind: "parsed",
      findings: [{ severity: "minor", nit: true, locus: "src/a.ts:7-9", sourceLabel: "**Keep the mode explicit.**" }],
    });
  });
});
