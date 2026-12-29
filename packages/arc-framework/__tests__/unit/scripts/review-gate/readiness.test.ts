import { describe, expect, it, vi } from "vitest";
import { fixturePath } from "../../../helpers/fixture-path.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../../helpers/schema-assertion.js";
import { createReviewHarness } from "../../../helpers/store/review-harness.js";
import { lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";
import { serializeTransientIdentityRecord, TransientIdentityRecordSchema } from "../../../../src/lib/errand/identity-record.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../../../src/lib/kernel/index.js";
import { OwnerIdentitySchema, recordReferences } from "../../../../src/lib/store/identity.js";
import { recordPut } from "../../../../src/lib/store/lifecycle-write.js";

import { renderMetaFile } from "../../../../src/lib/active/meta-reader.js";
import { composeProjectReadinessView } from "../../../../src/lib/status/project-view.js";
import type {
  DeliveryMemberIdentity,
  DeliveryMemberIdentityLookup,
  DeliveryMemberIdentityLookupResult,
} from "../../../../src/scripts/review-gate/core/delivery-member-lookup.js";
import {
  evaluateReviewReadiness,
  ReviewTargetSchema,
  type ReviewReadinessFs,
  ReviewVehicleSchema,
} from "../../../../src/scripts/review-gate/readiness.js";

const SHA = "a".repeat(40);
const SUCCESSOR_SHA = "f".repeat(40);
const FURTHER_SUCCESSOR_SHA = "9".repeat(40);
/** A head the member's own binding sits below, so the pair reads as this member's advance. */
const MEMBER_ADVANCED_HEAD = "e".repeat(40);
const ROOT = "/tree";
const PLAN_ID = "3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const DELIVERABLE_ID = `sha256:${"b".repeat(64)}`;

function fileInfo(kind: "file" | "directory" | "symlink") {
  return {
    isFile: () => kind === "file",
    isDirectory: () => kind === "directory",
  };
}

interface FakeFsOptions {
  kinds?: Record<string, "file" | "directory" | "symlink">;
  unreadable?: readonly string[];
  unreadableDirectories?: readonly string[];
  missingRoot?: boolean;
}

function buildFs(contents: Record<string, string>, options: FakeFsOptions = {}): ReviewReadinessFs {
  const files = Object.fromEntries(Object.entries(contents).map(([path, content]) => [fixturePath(path), content]));
  const kinds = Object.fromEntries(Object.entries(options.kinds ?? {}).map(([path, kind]) => [fixturePath(path), kind]));
  const unreadable = new Set(options.unreadable?.map(fixturePath));
  const unreadableDirectories = new Set(options.unreadableDirectories?.map(fixturePath));
  const directories = new Set<string>(options.missingRoot === true ? [] : [fixturePath(ROOT)]);
  for (const path of [...Object.keys(files), ...Object.keys(kinds)]) {
    const segments = path.split("/");
    while (segments.length > 2) {
      segments.pop();
      directories.add(segments.join("/") || "/");
    }
  }
  return {
    stat: async (requested) => {
      const path = fixturePath(requested);
      const kind = kinds[path];
      if (kind === "symlink") {
        if (path in files) return fileInfo("file");
        if (directories.has(path)) return fileInfo("directory");
      }
      if (kind !== undefined) return fileInfo(kind);
      if (path in files) return fileInfo("file");
      if (directories.has(path)) return fileInfo("directory");
      throw Object.assign(new Error(`ENOENT: ${requested}`), { code: "ENOENT" });
    },
    readFile: async (requested) => {
      const path = fixturePath(requested);
      if (unreadable.has(path)) {
        throw Object.assign(new Error(`EACCES: ${requested}`), { code: "EACCES" });
      }
      const content = files[path];
      if (content === undefined) throw Object.assign(new Error(`ENOENT: ${requested}`), { code: "ENOENT" });
      return content;
    },
    readdir: async (requested) => {
      const path = fixturePath(requested);
      if (unreadableDirectories.has(path)) {
        throw Object.assign(new Error(`EACCES: ${requested}`), { code: "EACCES" });
      }
      if (!directories.has(path)) throw Object.assign(new Error(`ENOENT: ${requested}`), { code: "ENOENT" });
      const prefix = path === "/" ? "/" : `${path}/`;
      const names = new Set<string>();
      for (const candidate of [...Object.keys(files), ...Object.keys(kinds), ...directories]) {
        if (!candidate.startsWith(prefix)) continue;
        const name = candidate.slice(prefix.length).split("/")[0];
        if (name !== undefined && name !== "") names.add(name);
      }
      return [...names].map((name) => {
        const child = `${prefix}${name}`.replace("//", "/");
        return {
          name,
          isDirectory: () => directories.has(child),
        };
      });
    },
  };
}

function manualMeta(): string {
  return `${renderMetaFile("demo", {
    state: "Integrating",
    owner: "andrew",
    branch: "feat/demo",
    taskList: "tasks-demo.md",
  })}
## Completion Notes

The exact candidate is composed and ready for integration.
`;
}

function shippedMeta(): string {
  return `${renderMetaFile("demo", {
    state: "Shipped",
    owner: "andrew",
    branch: null,
    taskList: "tasks-demo.md",
    prUrl: "https://github.com/owner/repo/pull/42",
    completed: "2026-07-23",
  })}
## Completion Notes

The exact candidate shipped with its archive products.
`;
}

function memberVehicle(
  overrides: Partial<{ planId: string; deliverableId: string; workUnitSlug: string }> = {},
) {
  return {
    kind: "delivery-member" as const,
    planId: PLAN_ID,
    deliverableId: DELIVERABLE_ID,
    workUnitSlug: "demo",
    ...overrides,
  };
}

function memberIdentity(
  overrides: Partial<{ planId: string; deliverableId: string; workUnitId: string }> = {},
): DeliveryMemberIdentity {
  return { planId: PLAN_ID, deliverableId: DELIVERABLE_ID, workUnitId: "demo", ...overrides };
}

function resolvedMember(
  overrides: Partial<{
    planId: string;
    deliverableId: string;
    workUnitId: string;
    head: string;
    successorHeads: readonly string[];
    isFinalMember: boolean;
  }> = {},
): DeliveryMemberIdentityLookupResult {
  const isFinalMember = overrides.isFinalMember ?? false;
  return {
    status: "bound",
    member: {
      planId: PLAN_ID,
      deliverableId: DELIVERABLE_ID,
      workUnitId: "demo",
      base: "d".repeat(40),
      baseRef: "main",
      headRef: "delivery/demo/member-1",
      head: SHA,
      candidateHead: SHA,
      // Stacked by default, because that is what a non-final member is: one with members bound on top of it.
      // The plan's last member is the one with nothing above, so it carries no head to be bounded by.
      successorHeads: isFinalMember ? [] : [SUCCESSOR_SHA, FURTHER_SUCCESSOR_SHA],
      isFinalMember,
      ...overrides,
    },
  };
}

function memberLookup(result: DeliveryMemberIdentityLookupResult): DeliveryMemberIdentityLookup {
  return { resolveMemberByIdentity: async () => result };
}

/**
 * A lookup that answers only the exact identity it was built for.
 *
 * The hand-off is the behavior under test wherever this is used: readiness spells the work unit one
 * way and the delivery record spells it another, so a lookup that discriminates proves the rename
 * arrived without anyone reading the arguments it was called with.
 */
function identityLookup(expected: DeliveryMemberIdentity): DeliveryMemberIdentityLookup {
  return {
    resolveMemberByIdentity: async (identity) => (
      identity.planId === expected.planId
        && identity.deliverableId === expected.deliverableId
        && identity.workUnitId === expected.workUnitId
        ? resolvedMember()
        : { status: "no-plan" }
    ),
  };
}

function readinessRequest(
  vehicle:
    | { kind: "work-unit"; slug: string; archiveCadence: "with-integration" | "manual" }
    | { kind: "errand"; slug: string }
    | { kind: "delivery-member"; planId: string; deliverableId: string; workUnitSlug: string },
  pullRequest: Partial<{
    repository: string;
    number: number;
    state: "open" | "closed";
    headBranch: string;
    headRepository: string | null;
    headSha: string;
  }> = {},
) {
  return {
    schemaVersion: 1 as const,
    treeRoot: ROOT,
    target: {
      repository: "owner/repo",
      pullRequest: 42,
      headSha: SHA,
    },
    pullRequest: {
      repository: "owner/repo",
      number: 42,
      state: "open" as const,
      headBranch: "feat/demo",
      headSha: SHA,
      ...pullRequest,
    },
    vehicle,
  };
}

describe("review repository schema", () => {
  it("rejects all-dot segments without rejecting a leading dot in a named segment", () => {
    const target = {
      repository: "owner/repo",
      pullRequest: 42,
      headSha: SHA,
    };

    assertSchemaRefuses(ReviewTargetSchema, { ...target, repository: "../.." });
    assertSchemaAccepts(ReviewTargetSchema, { ...target, repository: ".owner/repo" });
  });
});

describe("review vehicle schema", () => {
  it("refuses a work-unit identity that is not a slug", () => {
    assertSchemaRefuses(ReviewVehicleSchema, {
      kind: "work-unit",
      slug: "Demo_Unit",
      archiveCadence: "manual",
    });
  });
});

describe("evaluateReviewReadiness", () => {
  it("accepts a manual-cadence work unit without inventing Release Notes applicability", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "manual" }),
      { fs: buildFs({ [`${ROOT}/.arc/active/meta-demo.md`]: manualMeta() }) },
    );

    expect(result).toMatchObject({
      mode: "review-readiness",
      state: "ready",
      nextAction: "none",
      diagnostics: [],
      payload: {
        vehicle: {
          kind: "work-unit",
          slug: "demo",
          archiveCadence: "manual",
        },
      },
    });
  });

  it("rejects a present Release Notes section that does not follow the archive format", async () => {
    const content = `${manualMeta()}
## Release Notes Entry

An uncategorized note is not a complete public release entry.
`;
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "manual" }),
      { fs: buildFs({ [`${ROOT}/.arc/active/meta-demo.md`]: content }) },
    );

    expect(result).toMatchObject({
      state: "invalid",
      nextAction: "stop",
      payload: {
        facts: [{
          code: "malformed-release-notes",
          path: ".arc/active/meta-demo.md",
        }],
      },
    });
  });

  it("rejects placeholder-only Completion Notes", async () => {
    const content = manualMeta().replace(
      "The exact candidate is composed and ready for integration.",
      "[none]",
    );
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "manual" }),
      { fs: buildFs({ [`${ROOT}/.arc/active/meta-demo.md`]: content }) },
    );

    expect(result).toMatchObject({
      state: "invalid",
      payload: { facts: [{ code: "malformed-completion-notes" }] },
    });
  });

  it("rejects Completion Notes containing only multiple HTML comments", async () => {
    const content = manualMeta().replace(
      "The exact candidate is composed and ready for integration.",
      "<!-- first -->\n\n<!-- second -->",
    );
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "manual" }),
      { fs: buildFs({ [`${ROOT}/.arc/active/meta-demo.md`]: content }) },
    );

    expect(result).toMatchObject({
      state: "invalid",
      payload: { facts: [{ code: "malformed-completion-notes" }] },
    });
  });

  it.each([
    ["the end of the file", ""], ["the file's closing rule", "\n---\n"], ["a rule before the next section", "\n---\n\n## Closeout\n\nDone.\n"],
  ])("accepts ordered Release Notes categories with wrapped entries before %s", async (_case, ending) => {
    const content = `${manualMeta()}
## Release Notes Entry

The release exposes one new integration control.

### Added

- A guarded readiness command whose description wraps
  without creating a second list item.

### Security

- Exact-head identity checks.
${ending}`;
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "manual" }),
      { fs: buildFs({ [`${ROOT}/.arc/active/meta-demo.md`]: content }) },
    );

    expect(result.state).toBe("ready");
  });

  it("accepts an optional breaking callout after the Release Notes categories", async () => {
    const content = `${manualMeta()}
## Release Notes Entry

The release exposes one new integration control.

### Added

- A guarded readiness command.

### Breaking Changes

Projects enabling the context must install the pinned workflow.
`;
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "manual" }),
      { fs: buildFs({ [`${ROOT}/.arc/active/meta-demo.md`]: content }) },
    );

    expect(result.state).toBe("ready");
  });

  it("accepts a unique completed archive with exact PR identity", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "with-integration" }),
      {
        fs: buildFs({
          [`${ROOT}/.arc/completed/2026-q3/07_demo/meta-demo.md`]: shippedMeta(),
        }),
      },
    );

    expect(result.state).toBe("ready");
  });

  it("accepts a symbolic-link lifecycle directory when its target is a directory", async () => {
    const completed = `${ROOT}/.arc/completed`;
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "with-integration" }),
      {
        fs: buildFs(
          { [`${completed}/2026-q3/07_demo/meta-demo.md`]: shippedMeta() },
          { kinds: { [completed]: "symlink" } },
        ),
      },
    );

    expect(result.state).toBe("ready");
  });

  it("accepts an exact Errand identity without work-unit products", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "errand", slug: "demo" }, { headBranch: "fix/demo" }),
      { fs: buildFs({}) },
    );

    expect(result.state).toBe("ready");
  });

  it("rejects a feature branch presented as an Errand even when its slug matches", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "errand", slug: "demo" }),
      { fs: buildFs({}) },
    );

    expect(result).toMatchObject({
      state: "invalid",
      payload: {
        facts: [{
          code: "errand-branch-mismatch",
          path: "pullRequest.headBranch",
        }],
      },
    });
  });

  it.each([
    ["missing", buildFs({}), "missing-artifact"],
    [
      "non-regular",
      buildFs({}, { kinds: { [`${ROOT}/.arc/active/meta-demo.md`]: "directory" } }),
      "non-regular-artifact",
    ],
    [
      "unreadable",
      buildFs(
        { [`${ROOT}/.arc/active/meta-demo.md`]: manualMeta() },
        { unreadable: [`${ROOT}/.arc/active/meta-demo.md`] },
      ),
      "unreadable-artifact",
    ],
  ])("rejects a %s required artifact with its exact fact", async (_case, fs, code) => {
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "manual" }),
      { fs },
    );

    expect(result).toMatchObject({
      state: "invalid",
      payload: {
        facts: [{
          code,
          path: ".arc/active/meta-demo.md",
        }],
      },
    });
  });

  it("accepts a symbolic-link artifact when its target is a regular file", async () => {
    const path = `${ROOT}/.arc/active/meta-demo.md`;
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "manual" }),
      { fs: buildFs({ [path]: manualMeta() }, { kinds: { [path]: "symlink" } }) },
    );

    expect(result.state).toBe("ready");
  });

  it("uses the latest completed archive when an older copy remains", async () => {
    const older = shippedMeta().replace(
      "https://github.com/owner/repo/pull/42",
      "https://github.com/owner/repo/pull/41",
    );
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "with-integration" }),
      {
        fs: buildFs({
          [`${ROOT}/.arc/completed/2026-q2/03_demo/meta-demo.md`]: older,
          [`${ROOT}/.arc/completed/2026-q3/07_demo/meta-demo.md`]: shippedMeta(),
        }),
      },
    );

    expect(result.state).toBe("ready");
  });

  it.each([
    ["missing", buildFs({}, { missingRoot: true }), "missing-root"],
    ["non-directory", buildFs({}, { kinds: { [ROOT]: "file" } }), "non-directory-root"],
  ])("rejects a %s supplied root explicitly", async (_case, fs, code) => {
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "errand", slug: "demo" }, { headBranch: "fix/demo" }),
      { fs },
    );

    expect(result).toMatchObject({
      state: "invalid",
      diagnostics: [{ code, path: ROOT }],
    });
  });

  it("accepts a symbolic-link root when its target is a directory", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "errand", slug: "demo" }, { headBranch: "fix/demo" }),
      { fs: buildFs({}, { kinds: { [ROOT]: "symlink" } }) },
    );

    expect(result.state).toBe("ready");
  });

  it("propagates an unreadable archive-quarter enumeration", async () => {
    const quarter = `${ROOT}/.arc/completed/2026-q3`;
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "with-integration" }),
      {
        fs: buildFs(
          { [`${quarter}/07_demo/meta-demo.md`]: shippedMeta() },
          { unreadableDirectories: [quarter] },
        ),
      },
    );

    expect(result).toMatchObject({
      state: "invalid",
      diagnostics: [{
        code: "unreadable-artifact",
        path: ".arc/completed/2026-q3",
      }],
    });
  });

  it("rejects malformed metadata and the wrong lifecycle cadence distinctly", async () => {
    const malformed = manualMeta().replace(
      /^\| `Integrating`.*$/mu,
      "| `Integrating` |",
    );
    const malformedResult = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "manual" }),
      { fs: buildFs({ [`${ROOT}/.arc/active/meta-demo.md`]: malformed }) },
    );
    const cadenceResult = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "manual" }),
      {
        fs: buildFs({
          [`${ROOT}/.arc/active/meta-demo.md`]: manualMeta().replace("`Integrating`", "`Active`"),
        }),
      },
    );

    expect(malformedResult).toMatchObject({
      state: "invalid",
      payload: { facts: [{ code: "malformed-artifact" }] },
    });
    expect(cadenceResult).toMatchObject({
      state: "invalid",
      payload: { facts: [{ code: "wrong-cadence" }] },
    });
  });

  it("requires a final cohort member's closeout sidecar", async () => {
    const roadmap = `${composeProjectReadinessView({
      title: "Roadmap: Project Status",
      renderedRef: "abc1234",
      records: [],
    })}\n`;
    const meta = shippedMeta().replace("- **Cohort:** [none]", "- **Cohort:** alpha");
    expect(meta).not.toBe(shippedMeta());
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "with-integration" }),
      {
        fs: buildFs({
          [`${ROOT}/.arc/completed/2026-q3/07_demo/meta-demo.md`]: meta,
          [`${ROOT}/.arc/backlog/ROADMAP.md`]: roadmap,
        }),
      },
    );

    expect(result).toMatchObject({
      state: "invalid",
      payload: {
        facts: [{
          code: "missing-cohort-closeout",
          path: ".arc/completed/2026-q3/07a_cohort-alpha/cohort-alpha.md",
        }],
      },
    });
  });

  it("requires planned coordination while another cohort member remains open", async () => {
    const roadmap = `${composeProjectReadinessView({
      title: "Roadmap: Project Status",
      renderedRef: "abc1234",
      records: [],
    })}\n`;
    const meta = shippedMeta().replace("- **Cohort:** [none]", "- **Cohort:** alpha");
    const openMember = renderMetaFile("other", {
      state: "Active",
      owner: "andrew",
      branch: "feat/other",
      cohort: "alpha",
    });
    expect(meta).not.toBe(shippedMeta());
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "with-integration" }),
      {
        fs: buildFs({
          [`${ROOT}/.arc/completed/2026-q3/07_demo/meta-demo.md`]: meta,
          [`${ROOT}/.arc/active/meta-other.md`]: openMember,
          [`${ROOT}/.arc/backlog/ROADMAP.md`]: roadmap,
        }),
      },
    );

    expect(result).toMatchObject({
      state: "invalid",
      diagnostics: [{
        code: "missing-cohort-coordination",
        path: ".arc/backlog/planned/alpha/cohort-alpha.md",
      }],
    });
  });

  it("rejects malformed lifecycle candidates used by readiness rendering", async () => {
    const roadmap = `${composeProjectReadinessView({
      title: "Roadmap: Project Status",
      renderedRef: "abc1234",
      records: [],
    })}\n`;
    const meta = shippedMeta().replace("- **Cohort:** [none]", "- **Cohort:** alpha");
    expect(meta).not.toBe(shippedMeta());
    const closeout = `# Cohort: alpha

---

## Closeout

- **Closed:** 2026-07-23
- **Final member:** \`demo\`
- **Member archives:** \`07_demo\`
- **Outcome:** The cohort shipped.
- **Follow-up:** [none]

---
`;
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "with-integration" }),
      {
        fs: buildFs(
          {
            [`${ROOT}/.arc/completed/2026-q3/07_demo/meta-demo.md`]: meta,
            [`${ROOT}/.arc/completed/2026-q3/07a_cohort-alpha/cohort-alpha.md`]: closeout,
            [`${ROOT}/.arc/active/meta-unrelated.md`]: "# malformed unrelated meta\n",
            [`${ROOT}/.arc/backlog/ROADMAP.md`]: roadmap,
          },
        ),
      },
    );

    expect(result).toMatchObject({
      state: "invalid",
      diagnostics: [{
        code: "malformed-artifact",
        path: ".arc/active/meta-unrelated.md",
      }],
    });
  });

  it("rejects a malformed completed record that readiness rendering would otherwise omit", async () => {
    const roadmap = `${composeProjectReadinessView({
      title: "Roadmap: Project Status",
      renderedRef: "abc1234",
      records: [],
    })}\n`;
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "with-integration" }),
      {
        fs: buildFs({
          [`${ROOT}/.arc/completed/2026-q3/07_demo/meta-demo.md`]: shippedMeta(),
          [`${ROOT}/.arc/completed/2026-q2/03_unrelated/meta-unrelated.md`]: "# malformed archived meta\n",
          [`${ROOT}/.arc/backlog/ROADMAP.md`]: roadmap,
        }),
      },
    );

    expect(result).toMatchObject({
      state: "invalid",
      diagnostics: [{
        code: "malformed-artifact",
        path: ".arc/completed/2026-q2/03_unrelated/meta-unrelated.md",
      }],
    });
  });

  it("rejects an unreadable completed record candidate", async () => {
    const roadmap = `${composeProjectReadinessView({
      title: "Roadmap: Project Status",
      renderedRef: "abc1234",
      records: [],
    })}\n`;
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "with-integration" }),
      {
        fs: buildFs({
          [`${ROOT}/.arc/completed/2026-q3/07_demo/meta-demo.md`]: shippedMeta(),
          [`${ROOT}/.arc/completed/2026-q2/03_unrelated/meta-unrelated.md`]: shippedMeta(),
          [`${ROOT}/.arc/backlog/ROADMAP.md`]: roadmap,
        }, { unreadable: [`${ROOT}/.arc/completed/2026-q2/03_unrelated/meta-unrelated.md`] }),
      },
    );

    expect(result).toMatchObject({
      state: "invalid",
      diagnostics: [{
        code: "unreadable-artifact",
        path: ".arc/completed/2026-q2/03_unrelated/meta-unrelated.md",
      }],
    });
  });

  it("accepts a symbolic-link lifecycle candidate when its target is a regular file", async () => {
    const path = `${ROOT}/.arc/completed/2026-q2/03_unrelated/meta-unrelated.md`;
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "with-integration" }),
      {
        fs: buildFs({
          [`${ROOT}/.arc/completed/2026-q3/07_demo/meta-demo.md`]: shippedMeta(),
          [path]: shippedMeta(),
        }, { kinds: { [path]: "symlink" } }),
      },
    );

    expect(result.state).toBe("ready");
  });

  it("ignores completed cohort closeout documents as non-meta archive sidecars", async () => {
    const roadmap = `${composeProjectReadinessView({
      title: "Roadmap: Project Status",
      renderedRef: "abc1234",
      records: [],
    })}\n`;
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "with-integration" }),
      {
        fs: buildFs({
          [`${ROOT}/.arc/completed/2026-q3/07_demo/meta-demo.md`]: shippedMeta(),
          [`${ROOT}/.arc/completed/2026-q2/03a_cohort-alpha/cohort-alpha.md`]: "# Cohort: alpha\n",
          [`${ROOT}/.arc/backlog/ROADMAP.md`]: roadmap,
        }),
      },
    );

    expect(result.state).toBe("ready");
  });

  it("does not treat the local-ref project view as exact-head readiness authority", async () => {
    const roadmap = `${composeProjectReadinessView({
      title: "Roadmap: Project Status",
      renderedRef: "abc1234",
      records: [],
    })}\nUnexpected stale content.\n`;
    const result = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "with-integration" }),
      {
        fs: buildFs({
          [`${ROOT}/.arc/completed/2026-q3/07_demo/meta-demo.md`]: shippedMeta(),
          [`${ROOT}/.arc/backlog/ROADMAP.md`]: roadmap,
        }),
      },
    );

    expect(result.state).toBe("ready");
  });

  it.each([
    ["wrong slug", { headBranch: "feat/other" }, "vehicle-branch-mismatch"],
    ["stale head", { headSha: "b".repeat(40) }, "stale-head"],
    ["closed PR", { state: "closed" as const }, "pull-request-closed"],
    ["wrong repository", { repository: "owner/other" }, "pull-request-mismatch"],
    ["wrong PR number", { number: 43 }, "pull-request-mismatch"],
  ])("rejects %s before reading lifecycle products", async (_case, pullRequest, code) => {
    const result = await evaluateReviewReadiness(
      readinessRequest(
        { kind: "work-unit", slug: "demo", archiveCadence: "manual" },
        pullRequest,
      ),
      { fs: buildFs({ [`${ROOT}/.arc/active/meta-demo.md`]: manualMeta() }) },
    );

    expect(result).toMatchObject({
      state: "invalid",
      payload: { facts: expect.arrayContaining([expect.objectContaining({ code })]) },
    });
  });

  it("rejects cadence-specific PR and branch identity mismatches", async () => {
    const manualResult = await evaluateReviewReadiness(
      readinessRequest(
        { kind: "work-unit", slug: "demo", archiveCadence: "manual" },
        { headBranch: "fix/demo" },
      ),
      { fs: buildFs({ [`${ROOT}/.arc/active/meta-demo.md`]: manualMeta() }) },
    );
    const archived = shippedMeta().replace(
      "https://github.com/owner/repo/pull/42",
      "https://github.com/owner/repo/pull/41",
    );
    const archiveResult = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "with-integration" }),
      {
        fs: buildFs({
          [`${ROOT}/.arc/completed/2026-q3/07_demo/meta-demo.md`]: archived,
        }),
      },
    );

    expect(manualResult).toMatchObject({
      state: "invalid",
      payload: { facts: [{ code: "branch-mismatch" }] },
    });
    expect(archiveResult).toMatchObject({
      state: "invalid",
      payload: { facts: expect.arrayContaining([expect.objectContaining({ code: "pr-url-mismatch" })]) },
    });
  });
});

describe("evaluateReviewReadiness with a delivery-member vehicle", () => {
  it("parses a well-formed member vehicle", () => {
    expect(ReviewVehicleSchema.parse(memberVehicle())).toEqual(memberVehicle());
  });

  it.each([
    ["plan id", memberVehicle({ planId: "not-a-uuid" })],
    ["deliverable id", memberVehicle({ deliverableId: `sha256:${"b".repeat(63)}` })],
    ["deliverable digest algorithm", memberVehicle({ deliverableId: `sha1:${"b".repeat(64)}` })],
    ["work-unit slug", memberVehicle({ workUnitSlug: "Demo_Unit" })],
  ])("rejects a malformed %s", (_field, vehicle) => {
    assertSchemaRefuses(ReviewVehicleSchema, vehicle);
  });

  it.each([
    ["base", { ...memberVehicle(), base: "main" }],
    ["archive cadence", { ...memberVehicle(), archiveCadence: "manual" }],
  ])("rejects a member vehicle carrying a %s", (_field, vehicle) => {
    assertSchemaRefuses(ReviewVehicleSchema, vehicle);
  });

  it("echoes the member vehicle unchanged in both the ready and the invalid payload", async () => {
    const readyResult = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      { fs: buildFs({}), deliveryMemberLookup: memberLookup(resolvedMember()) },
    );
    const invalidResult = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03", state: "closed" }),
      { fs: buildFs({}) },
    );

    expect(readyResult).toMatchObject({ state: "ready", payload: { vehicle: memberVehicle() } });
    expect(invalidResult).toMatchObject({ state: "invalid", payload: { vehicle: memberVehicle() } });
  });

  it.each([
    ["a delivery projection", "delivery/plan/03"],
    ["a bare ref with no type prefix", "member-03"],
    ["a feature branch naming another slug", "feat/unrelated"],
  ])("never produces the branch-mismatch fact for a member on %s", async (_case, headBranch) => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch }),
      { fs: buildFs({}), deliveryMemberLookup: memberLookup(resolvedMember()) },
    );

    expect(result.state).toBe("ready");
  });

  it("keeps the branch-mismatch and Errand-branch facts for the slug-bearing kinds", async () => {
    const workUnitResult = await evaluateReviewReadiness(
      readinessRequest(
        { kind: "work-unit", slug: "demo", archiveCadence: "manual" },
        { headBranch: "delivery/plan/03" },
      ),
      { fs: buildFs({ [`${ROOT}/.arc/active/meta-demo.md`]: manualMeta() }) },
    );
    const errandResult = await evaluateReviewReadiness(
      readinessRequest({ kind: "errand", slug: "demo" }, { headBranch: "delivery/plan/03" }),
      { fs: buildFs({}) },
    );

    expect(workUnitResult).toMatchObject({
      state: "invalid",
      payload: { facts: [{ code: "vehicle-branch-mismatch", path: "pullRequest.headBranch" }] },
    });
    expect(errandResult).toMatchObject({
      state: "invalid",
      payload: {
        facts: [
          { code: "vehicle-branch-mismatch" },
          { code: "errand-branch-mismatch" },
        ],
      },
    });
  });

  it.each([
    [
      "pull-request-mismatch",
      { number: 41 } as const,
    ],
    [
      "pull-request-closed",
      { state: "closed" } as const,
    ],
    [
      "stale-head",
      { headSha: "c".repeat(40) } as const,
    ],
  ])("applies the %s fact to a member as to the other kinds", async (code, pullRequest) => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03", ...pullRequest }),
      { fs: buildFs({}) },
    );

    expect(result).toMatchObject({
      state: "invalid",
      payload: { facts: [expect.objectContaining({ code })] },
    });
  });

  it("reaches its own arm rather than either work-unit cadence arm", async () => {
    const memberResult = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      { fs: buildFs({}), deliveryMemberLookup: memberLookup(resolvedMember()) },
    );
    const manualResult = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "manual" }),
      { fs: buildFs({}) },
    );
    const archivedResult = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "with-integration" }),
      { fs: buildFs({}) },
    );

    expect(memberResult.state).toBe("ready");
    expect(manualResult).toMatchObject({
      state: "invalid",
      payload: { facts: [{ path: ".arc/active/meta-demo.md" }] },
    });
    expect(archivedResult).toMatchObject({
      state: "invalid",
      payload: { facts: [{ path: ".arc/completed" }] },
    });
  });
});

describe("delivery-member authentication against delivery state", () => {
  it("refuses a member as unavailable when no lookup port is bound", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      { fs: buildFs({}) },
    );

    expect(result).toMatchObject({
      state: "invalid",
      payload: { facts: [{ code: "delivery-state-unavailable" }] },
    });
  });

  it("leaves work-unit and Errand evaluation unchanged when no lookup port is bound", async () => {
    const workUnitResult = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "manual" }),
      { fs: buildFs({ [`${ROOT}/.arc/active/meta-demo.md`]: manualMeta() }) },
    );
    const errandResult = await evaluateReviewReadiness(
      readinessRequest({ kind: "errand", slug: "demo" }, { headBranch: "fix/demo" }),
      { fs: buildFs({}) },
    );

    expect(workUnitResult.state).toBe("ready");
    expect(errandResult.state).toBe("ready");
  });

  it.each([
    ["unavailable", { status: "unavailable" } as const, "delivery-state-unavailable"],
    ["in-plan-unbound", { status: "in-plan-unbound" } as const, "delivery-member-unbound"],
  ])("refuses an %s lookup answer with its own fact", async (_case, answer, code) => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      { fs: buildFs({}), deliveryMemberLookup: memberLookup(answer) },
    );

    expect(result).toMatchObject({
      state: "invalid",
      payload: { facts: [{ code, path: "pullRequest.headSha" }] },
    });
  });

  it.each([
    ["no plan carries the work unit", { status: "no-plan" } as const, "delivery-plan-absent", "vehicle.workUnitSlug"],
    ["the resolved plan is another", { status: "plan-mismatch" } as const, "delivery-plan-mismatch", "vehicle.planId"],
    [
      "the plan omits the deliverable",
      { status: "not-in-plan" } as const,
      "delivery-member-not-in-plan",
      "vehicle.deliverableId",
    ],
  ])("refuses an identity miss where %s under its own code", async (_case, answer, code, path) => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      { fs: buildFs({}), deliveryMemberLookup: memberLookup(answer) },
    );

    expect(result).toMatchObject({
      state: "invalid",
      payload: { facts: [{ code, path }] },
    });
  });

  it.each([
    ["no-plan", { status: "no-plan" } as const],
    ["plan-mismatch", { status: "plan-mismatch" } as const],
    ["not-in-plan", { status: "not-in-plan" } as const],
  ])("names a route out of the %s miss rather than the condition alone", async (_case, answer) => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      { fs: buildFs({}), deliveryMemberLookup: memberLookup(answer) },
    );

    expect(result.state).toBe("invalid");
    if (result.state !== "invalid") return;
    // Each miss is cleared differently, so a shared remedy would direct two of the three at inputs that
    // cannot reach what failed — the same defect as sharing one code.
    expect(result.payload.facts[0]?.message).toMatch(/Reserve|Re-read/u);
  });

  it("emits the retired shared code on no identity miss at all", async () => {
    for (const answer of [
      { status: "no-plan" } as const,
      { status: "plan-mismatch" } as const,
      { status: "not-in-plan" } as const,
      { status: "in-plan-unbound" } as const,
      { status: "unavailable" } as const,
    ]) {
      const result = await evaluateReviewReadiness(
        readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
        { fs: buildFs({}), deliveryMemberLookup: memberLookup(answer) },
      );

      expect(JSON.stringify(result)).not.toContain("delivery-member-mismatch");
    }
  });

  it("reports at most one identity miss, because the lookup answers with one arm", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest(
        memberVehicle({
          planId: "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e",
          deliverableId: `sha256:${"c".repeat(64)}`,
          workUnitSlug: "other-unit",
        }),
        { headBranch: "delivery/plan/03" },
      ),
      { fs: buildFs({}), deliveryMemberLookup: identityLookup(memberIdentity()) },
    );

    expect(result).toMatchObject({
      state: "invalid",
      payload: { facts: [{ code: "delivery-plan-absent", path: "vehicle.workUnitSlug" }] },
    });
  });

  it("hands the vehicle's own identity to the lookup, renaming the work unit it spells as a slug", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      { fs: buildFs({}), deliveryMemberLookup: identityLookup(memberIdentity()) },
    );

    expect(result.state).toBe("ready");
  });

  it("hands the asserted plan id through as written, leaving the admission to the lookup", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest(
        memberVehicle({ planId: PLAN_ID.toUpperCase() }),
        { headBranch: "delivery/plan/03" },
      ),
      {
        fs: buildFs({}),
        deliveryMemberLookup: identityLookup(memberIdentity({ planId: PLAN_ID.toUpperCase() })),
      },
    );

    expect(result.state).toBe("ready");
  });

  it("admits a member whose recorded head the head under review descends from", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      {
        fs: buildFs({}),
        deliveryMemberLookup: memberLookup(resolvedMember({ head: MEMBER_ADVANCED_HEAD })),
        // Two reads, not one: the head under review sits above this member's recorded head and below the
        // next member's, which is the only span that belongs to this member alone.
        readDeliveryAncestry: async (ancestor) =>
          ancestor === MEMBER_ADVANCED_HEAD ? "ancestor" : "not-ancestor",
      },
    );

    expect(result.state).toBe("ready");
  });

  /**
   * Members stack, so a head placed above one member's recorded head is placed above every earlier member's
   * too. Without the upper bound the member selected from the request's own identity would admit a sibling's
   * head, and the review of one member's change request would be credited to another's vehicle.
   */
  it.each([
    ["carries the next member's recorded head", "ancestor" as const,
      "delivery-member-successor-reached", "vehicle.deliverableId"],
    ["cannot be placed against it", "unresolvable" as const,
      "delivery-member-successor-unavailable", "pullRequest.headSha"],
  ])("refuses an advance that %s", async (_case, successorAnswer, code, path) => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      {
        fs: buildFs({}),
        deliveryMemberLookup: memberLookup(resolvedMember({ head: MEMBER_ADVANCED_HEAD })),
        readDeliveryAncestry: async (ancestor) =>
          ancestor === MEMBER_ADVANCED_HEAD ? "ancestor" : successorAnswer,
      },
    );

    expect(result).toMatchObject({ state: "invalid", payload: { facts: [{ code, path }] } });
  });

  /**
   * The heads bound above a member are not ordered among themselves: an approved review fix republishes one
   * member's coordinates alone, so a member two positions up can record a head that no longer descends from
   * the one immediately above. Reading only the nearest would clear exactly that head.
   */
  it("refuses an advance that reaches a head bound above the nearest one", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      {
        fs: buildFs({}),
        deliveryMemberLookup: memberLookup(resolvedMember({ head: MEMBER_ADVANCED_HEAD })),
        // The nearest head above is not carried — that is the republished one — while the head two positions
        // up is. A bound that stopped at the nearest would read this as this member's own advance.
        readDeliveryAncestry: async (ancestor) =>
          ancestor === SUCCESSOR_SHA ? "not-ancestor" : "ancestor",
      },
    );

    expect(result).toMatchObject({
      state: "invalid",
      payload: { facts: [{ code: "delivery-member-successor-reached", path: "vehicle.deliverableId" }] },
    });
  });

  it("admits an advance over a member the state binds nothing above", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      {
        fs: buildFs({}),
        deliveryMemberLookup: memberLookup(resolvedMember({ head: MEMBER_ADVANCED_HEAD, successorHeads: [] })),
        // Answering every read "ancestor" would refuse if anything were compared. Nothing is: with no
        // head recorded above, there is no sibling head the head under review could be.
        readDeliveryAncestry: async () => "ancestor",
      },
    );

    expect(result.state).toBe("ready");
  });

  it("leaves an exact member head admitted without reading for a successor", async () => {
    const readDeliveryAncestry = vi.fn(async () => "ancestor" as const);
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      { fs: buildFs({}), deliveryMemberLookup: memberLookup(resolvedMember()), readDeliveryAncestry },
    );

    // The head under review is this member's recorded head, which is identity rather than topology, so the
    // bound has nothing to add and the successor is never asked about.
    expect(result.state).toBe("ready");
    expect(readDeliveryAncestry).not.toHaveBeenCalledWith(SUCCESSOR_SHA, expect.anything());
  });

  // One read and two refusals. Both leave the member unadmitted, so a single code reads as harmless until the
  // operator acts on it: the stale one asserts the head under review does not descend from the binding, which
  // only the `not-ancestor` answer establishes, and it draws a rebind the unread case does not need.
  it.each([
    ["the review head does not descend from it", "not-ancestor" as const, "delivery-member-stale"],
    ["ancestry could not be established", "unresolvable" as const, "delivery-member-relation-unavailable"],
  ])("refuses a moved binding where %s, under its own reason", async (_case, answer, code) => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      {
        fs: buildFs({}),
        deliveryMemberLookup: memberLookup(resolvedMember({ head: MEMBER_ADVANCED_HEAD })),
        readDeliveryAncestry: async () => answer,
      },
    );

    expect(result).toMatchObject({
      state: "invalid",
      payload: { facts: [{ code, path: "pullRequest.headSha" }] },
    });
  });

  it("states the unread direction as unread rather than as a head that moved", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      {
        fs: buildFs({}),
        deliveryMemberLookup: memberLookup(resolvedMember({ head: MEMBER_ADVANCED_HEAD })),
        readDeliveryAncestry: async () => "unresolvable",
      },
    );

    // The prose is the whole remedy here — the fact carries no dispatchable act — so the refusal has to say
    // what it could not read and name the fetch that clears it, not assert a descent nobody established.
    expect(result).toMatchObject({
      payload: {
        facts: [{
          message: "The member's recorded head is not the head under review, and whether the head under "
            + "review descends from it could not be read. Fetch the member's recorded head and rerun.",
        }],
      },
    });
  });

  it("leaves an unmoved binding admitted with no ancestry reader supplied", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      { fs: buildFs({}), deliveryMemberLookup: memberLookup(resolvedMember()) },
    );

    expect(result.state).toBe("ready");
  });

  it("refuses a moved binding with no ancestry reader, rather than admitting the movement", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      {
        fs: buildFs({}),
        deliveryMemberLookup: memberLookup(resolvedMember({ head: MEMBER_ADVANCED_HEAD })),
      },
    );

    // An absent reader answers `unresolvable`, so this refuses under the unread reason for the same cause the
    // injected reader reports it under: nobody established which way the pair relates.
    expect(result).toMatchObject({
      state: "invalid",
      payload: { facts: [{ code: "delivery-member-relation-unavailable", path: "pullRequest.headSha" }] },
    });
  });

  it("still names the terminal member when the head under review advanced past its binding", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      {
        fs: buildFs({}),
        deliveryMemberLookup: memberLookup(resolvedMember({ head: MEMBER_ADVANCED_HEAD, isFinalMember: true })),
        readDeliveryAncestry: async () => "ancestor",
      },
    );

    expect(result).toMatchObject({
      state: "invalid",
      payload: { facts: [{ code: "delivery-member-terminal", path: "vehicle.deliverableId" }] },
    });
  });

  it("refuses the plan's final member and admits a non-final one", async () => {
    const finalResult = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      {
        fs: buildFs({}),
        deliveryMemberLookup: memberLookup(resolvedMember({ isFinalMember: true })),
      },
    );
    const nonFinalResult = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      {
        fs: buildFs({}),
        deliveryMemberLookup: memberLookup(resolvedMember({ isFinalMember: false })),
      },
    );

    expect(finalResult).toMatchObject({
      state: "invalid",
      payload: { facts: [{ code: "delivery-member-terminal", path: "vehicle.deliverableId" }] },
    });
    expect(nonFinalResult.state).toBe("ready");
  });
});

describe("delivery-member evaluation without work-unit lifecycle readiness", () => {
  it("admits a member over a tree carrying no lifecycle artifacts", async () => {
    const reads: string[] = [];
    const bare = buildFs({});
    const watched: ReviewReadinessFs = {
      stat: async (path) => {
        reads.push(path);
        return bare.stat(path);
      },
      readFile: async (path) => {
        reads.push(path);
        return bare.readFile(path);
      },
      readdir: async (path) => {
        reads.push(path);
        return bare.readdir(path);
      },
    };

    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      { fs: watched, deliveryMemberLookup: memberLookup(resolvedMember()) },
    );

    expect(result.state).toBe("ready");
    expect(reads.map(fixturePath).filter((path) => path !== ROOT)).toEqual([]);
  });

  it.each([
    ["missing", { missingRoot: true }, "missing-root"],
    ["non-directory", { kinds: { [ROOT]: "file" as const } }, "non-directory-root"],
  ])("refuses a %s supplied root with the same fact the other kinds produce", async (_case, options, code) => {
    const fs = buildFs({}, options);
    const memberResult = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      { fs, deliveryMemberLookup: memberLookup(resolvedMember()) },
    );
    const errandResult = await evaluateReviewReadiness(
      readinessRequest({ kind: "errand", slug: "demo" }, { headBranch: "fix/demo" }),
      { fs },
    );

    expect(memberResult).toMatchObject({ state: "invalid", diagnostics: [{ code, path: ROOT }] });
    expect(errandResult).toMatchObject({ state: "invalid", diagnostics: [{ code, path: ROOT }] });
  });

  it("admits a symbolic-link root consistently for member and local vehicles", async () => {
    const fs = buildFs({}, { kinds: { [ROOT]: "symlink" } });
    const memberResult = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      { fs, deliveryMemberLookup: memberLookup(resolvedMember()) },
    );
    const errandResult = await evaluateReviewReadiness(
      readinessRequest({ kind: "errand", slug: "demo" }, { headBranch: "fix/demo" }),
      { fs },
    );

    expect(memberResult.state).toBe("ready");
    expect(errandResult.state).toBe("ready");
  });

  it("reports an unusable root ahead of the delivery fault", async () => {
    const result = await evaluateReviewReadiness(
      readinessRequest(memberVehicle(), { headBranch: "delivery/plan/03" }),
      {
        fs: buildFs({}, { missingRoot: true }),
        deliveryMemberLookup: memberLookup({ status: "in-plan-unbound" }),
      },
    );

    expect(result).toMatchObject({
      state: "invalid",
      diagnostics: [{ code: "missing-root" }],
    });
  });

  it("leaves both work-unit cadence arms and the Errand arm unchanged", async () => {
    const lookup = memberLookup({ status: "unavailable" });
    const manualResult = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "manual" }),
      { fs: buildFs({ [`${ROOT}/.arc/active/meta-demo.md`]: manualMeta() }), deliveryMemberLookup: lookup },
    );
    const archivedResult = await evaluateReviewReadiness(
      readinessRequest({ kind: "work-unit", slug: "demo", archiveCadence: "with-integration" }),
      {
        fs: buildFs({ [`${ROOT}/.arc/completed/2026-q3/07_demo/meta-demo.md`]: shippedMeta() }),
        deliveryMemberLookup: lookup,
      },
    );
    const errandResult = await evaluateReviewReadiness(
      readinessRequest({ kind: "errand", slug: "demo" }, { headBranch: "fix/demo" }),
      { fs: buildFs({}), deliveryMemberLookup: lookup },
    );

    expect(manualResult.state).toBe("ready");
    expect(archivedResult.state).toBe("ready");
    expect(errandResult.state).toBe("ready");
  });
});

it("keeps delivery-member readiness independent of the native lifecycle store", async () => {
  const h = createReviewHarness();
  h.store.read = async () => { throw new Error("Unexpected lifecycle read"); };
  h.store.list = async () => { throw new Error("Unexpected lifecycle listing"); };
  expect((await evaluateReviewReadiness(readinessRequest(memberVehicle()), {
    fs: buildFs({}), store: h.store, deliveryMemberLookup: memberLookup(resolvedMember()),
  })).state).toBe("ready");
});

async function nativeErrandFixture() {
  const h = createReviewHarness(), projectId = "123e4567-e89b-42d3-a456-426614174099", branch = "fix/demo-0a1b2c3d";
  await h.seedProject(projectId);
  const record = TransientIdentityRecordSchema.parse({ version: 3, kind: "errand", purpose: "errand", slug: "demo",
    claimId: "1".repeat(32), owner: "test-user", intent: "Fix the demo", origin: "description", originEntry: null, branch, state: "open",
    savedHead: null, changeRequest: null, createdAt: "2026-11-13T12:00:00Z", updatedAt: "2026-11-13T12:00:00Z" });
  if (record.kind !== "errand" || record.purpose !== "errand") throw new Error("Expected ordinary Errand");
  const primary = await h.seedErrand(record, { branches: [{ repository: projectId, ref: branch, linkedAs: "created", excluded: [] }] });
  const check = (headBranch = branch) => evaluateReviewReadiness(
    readinessRequest({ kind: "errand", slug: record.slug }, { headBranch, headRepository: "owner/repo" }),
    { fs: buildFs({}), store: h.store },
  );
  return { store: h.store, primary, check, record, branch, projectId };
}

it("reads a native Errand's own record and no lifecycle record", async () => {
  const h = await nativeErrandFixture();
  const read = h.store.read.bind(h.store), list = h.store.list.bind(h.store);
  h.store.read = async input => {
    if (input.reference.kind !== "work-item/record") throw new Error("Unexpected lifecycle read");
    return read(input);
  };
  h.store.list = async input => {
    if (input.kind !== "project-registry/identity") throw new Error("Unexpected lifecycle listing");
    return list(input);
  };
  expect((await h.check()).state).toBe("ready");
});

it("refuses a completed Errand even when its retained branch matches", async () => {
  const { store, primary, check } = await nativeErrandFixture();
  lifecycleSuccess(await store.write({ ...recordPut(primary, { links: primary.links,
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }),
    provenance: { verb: "errand", lifecycleAction: "retire" } }));
  expect((await check()).state).toBe("invalid");
});

it("prefers the live Errand when a completed Errand retains the full branch ref", async () => {
  const { store, record, branch, projectId, check } = await nativeErrandFixture();
  const slug = SlugSchema.parse("previous");
  lifecycleSuccess(await store.write({
    action: "put", expected: null,
    reference: recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: slug })),
    content: serializeTransientIdentityRecord({ ...record, slug, branch: "fix/previous-abcdef02", claimId: "2".repeat(32) }),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") },
    links: { branches: [{ repository: projectId, ref: `refs/heads/${branch}`, linkedAs: "created", excluded: [] }] },
    provenance: { verb: "seed", lifecycleAction: "create" },
  }));
  expect(await check()).toMatchObject({ state: "ready", diagnostics: [] });
});

it("refuses the promoted work unit's branch when an Errand lookup precedes promotion", async () => {
  const { store, primary, check } = await nativeErrandFixture();
  const lookup = store.lookup.bind(store);
  vi.spyOn(store, "lookup").mockImplementationOnce(async input => {
    const found = await lookup(input);
    lifecycleSuccess(await store.write({ action: "put", reference: recordReferences["work-item/meta"](primary.reference.owner),
      expected: primary.version, content: renderMetaFile("demo", { state: "Active", owner: "test-user", currentWorkflow: "process-task-loop" }),
      placement: { kind: "active" }, links: primary.links,
      provenance: { verb: "errand-promote", lifecycleAction: "promote" } }));
    return found;
  });
  const read = vi.spyOn(store, "read");
  expect(await check()).toMatchObject({ state: "invalid", diagnostics: [expect.objectContaining({
    code: "malformed-artifact", message: expect.stringContaining("work-item/meta"),
  })] });
  expect(read).toHaveBeenCalledWith({ reference: primary.reference });
});

it("refuses a matching branch when the active record lacks an ordinary Errand identity", async () => {
  const { store, primary, check } = await nativeErrandFixture();
  lifecycleSuccess(await store.write({ ...recordPut(primary, { content: '{"version":3}', links: primary.links }),
    provenance: { verb: "seed-lifecycle", lifecycleAction: "update" } }));
  expect(await check()).toMatchObject({ state: "invalid", diagnostics: [expect.objectContaining({
    code: "malformed-artifact", message: expect.stringContaining("Restore its valid identity"),
  })] });
  const malformed = lifecycleSuccess(await store.read({ reference: primary.reference }));
  lifecycleSuccess(await store.write({ ...recordPut(malformed, { content: primary.content, links: primary.links }),
    provenance: { verb: "restore", lifecycleAction: "update" } }));
  expect((await check()).state).toBe("ready");
});

it("refuses a matching active Errand with no owner and admits it after repair", async () => {
  const { store, primary, record, check } = await nativeErrandFixture();
  lifecycleSuccess(await store.write({ ...recordPut(primary, { content: JSON.stringify({ ...record, owner: undefined }) }),
    provenance: { verb: "seed-lifecycle", lifecycleAction: "update" } }));
  const refused = await check();
  const ownerless = lifecycleSuccess(await store.read({ reference: primary.reference }));
  lifecycleSuccess(await store.write({ ...recordPut(ownerless, { content: primary.content }),
    provenance: { verb: "restore", lifecycleAction: "update" } }));
  expect((await check()).state).toBe("ready");
  expect(refused).toMatchObject({ state: "invalid", diagnostics: [expect.objectContaining({
    code: "malformed-artifact", message: expect.stringMatching(/owner.*restor|owner.*repair/iu),
  })] });
});

it("rejects a matching Errand branch when the primary has an open conflict", async () => {
  const { store, primary, check } = await nativeErrandFixture();
  const { reference, content, version, formatVersion, placement, links } = primary;
  const conflict = recordReferences["work-item/conflict-record"](reference.owner, "subject-conflict");
  const time = "2026-11-13T12:00:00Z";
  lifecycleSuccess(await store.write({ action: "put", reference: conflict, expected: null,
    content: JSON.stringify({ record: reference, location: { kind: "record" }, base: null,
      current: { value: { reference, content, version, formatVersion, placement, links }, label: { actor: "alice", time } },
      incoming: { value: null, label: { actor: "bob", time } } }), provenance: { verb: "merge", lifecycleAction: "capture" } }));
  expect(await store.read({ reference })).toMatchObject({ status: "ok", result: { conflicts: [conflict] } });
  const result = await check();
  expect(result.state).toBe("invalid");
  expect(result.diagnostics).toContainEqual(expect.objectContaining({ code: "errand-record-conflict", path: "work-item/record:demo",
    message: expect.stringContaining(JSON.stringify(conflict)) }));
  expect(result.diagnostics[0]?.message).toContain("Resolve the named conflict records");
  const conflicted = lifecycleSuccess(await store.read({ reference }));
  lifecycleSuccess(await store.write({ ...recordPut(conflicted, { links }), resolves: [conflict],
    provenance: { verb: "resolve", lifecycleAction: "resolve" } }));
  expect((await check()).state).toBe("ready");
});
