import { describe, it, expect, vi } from "vitest";

import { canonicalize } from "../../../src/lib/kernel/canonical/canonical-json.js";
import {
  createIndexProjectViewFs,
  renderRoadmapFromIndex,
  renderRoadmapFromIndexViewResult,
  resolveStagedTransitionOverlays,
} from "../../../src/lib/status/roadmap-regeneration-assert.js";
import type { ExecResult, GitExec } from "../../../src/lib/git/exec.js";
import { collectLifecycleMetaFiles } from "../../../src/lib/work-unit/lifecycle-index.js";
import {
  resolveTransitionRecordRelativePath,
} from "../../../src/lib/work-unit/transition-record-store.js";
import { LineageRecordSchema, type LineageRecord } from "../../../src/lib/store/kinds/lineage/index.js";
import { worktreePorcelainZ } from "../../helpers/worktree-porcelain.js";

function meta(slug: string, fields: { priority?: string } = {}): string {
  return [
    `# Metadata: ${slug}`,
    "",
    "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
    "| --------- | --------- | ---------- | --------- | ------------ |",
    `| \`Planning\` | \`andrew\` | [none] | \`Heavy\` | \`${fields.priority ?? "P3"}\` |`,
    "",
    "- **Cohort:** [none]",
    "- **Depends On:** [none]",
    "",
    "---",
    "",
  ].join("\n");
}

function transitionMeta(slug: string, state: string, branch: string): string {
  return [
    `# Metadata: ${slug}`,
    "",
    "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
    "| --------- | --------- | ---------- | --------- | ------------ |",
    `| ${state} | andrew | ${branch} | — | P1 |`,
    "",
    "- **Cohort:** [none]",
    "- **Depends On:** [none]",
    "",
    "---",
    "",
  ].join("\n");
}

function isStagedTransitionList(args: readonly string[]): boolean {
  return args.join("\0") === [
    "diff",
    "--cached",
    "--name-only",
    "--diff-filter=AM",
    "-z",
    "--",
    ".arc/system/.internal/transitions",
  ].join("\0");
}

function transition(origin = "retired"): LineageRecord {
  return LineageRecordSchema.parse({ schemaVersion: 2, origin: { name: origin }, kind: "decompose", successors: [{ name: "member" }], incoming: [] , outgoing: []});
}

interface StagedTransition {
  record: LineageRecord;
  path: string;
}

function makeStagedTransitionsExec(records: readonly StagedTransition[]): GitExec {
  return vi.fn(async (_cmd, args): Promise<ExecResult> => {
    if (isStagedTransitionList(args)) {
      return { stdout: records.map(({ path }) => path).join("\0") + "\0", stderr: "" };
    }
    if (args[0] === "ls-tree" && args[2] === "HEAD") {
      return { stdout: "", stderr: "" };
    }
    if (args[0] === "show") {
      const record = records.find(({ path }) => args[1] === `:${path}`);
      if (record !== undefined) return { stdout: canonicalize(record.record), stderr: "" };
    }
    throw new Error(`unexpected git args: ${args.join(" ")}`);
  });
}

function makeStagedTransitionExec(
  record: LineageRecord,
  path = resolveTransitionRecordRelativePath(record.origin.name),
): GitExec {
  return makeStagedTransitionsExec([{ record, path }]);
}

function makeIndexExec(files: Record<string, string>): GitExec {
  return vi.fn(async (_cmd, args): Promise<ExecResult> => {
    if (isStagedTransitionList(args)) return { stdout: "", stderr: "" };
    if (args[0] === "ls-files") {
      const dir = args.at(-1) ?? "";
      const lines = Object.keys(files)
        .filter((path) => path === dir || path.startsWith(`${dir}/`))
        .sort()
        .map((path) => `100644 object-id 0\t${path}`);
      return { stdout: lines.join("\n"), stderr: "" };
    }
    if (args[0] === "show") {
      const target = args[1] ?? "";
      if (!target.startsWith(":")) throw new Error(`unexpected show target: ${target}`);
      const path = target.slice(1);
      const content = files[path];
      if (content === undefined) throw new Error(`missing index file: ${path}`);
      return { stdout: content, stderr: "" };
    }
    if (args[0] === "for-each-ref" || args[0] === "worktree") {
      return { stdout: "", stderr: "" };
    }
    throw new Error(`unexpected git args: ${args.join(" ")}`);
  });
}

function makeTransitionExec(
  files: Record<string, string>,
  input: { branch: string; slug: string; atRefState: string },
): GitExec {
  const metaPath = `.arc/active/meta-${input.slug}.md`;
  return vi.fn(async (_cmd, args): Promise<ExecResult> => {
    if (isStagedTransitionList(args)) return { stdout: "", stderr: "" };
    if (args[0] === "ls-files") {
      const dir = args.at(-1) ?? "";
      return {
        stdout: Object.keys(files)
          .filter((path) => path === dir || path.startsWith(`${dir}/`))
          .sort()
          .map((path) => `100644 object-id 0\t${path}`)
          .join("\n"),
        stderr: "",
      };
    }
    if (args[0] === "show") {
      const target = args[1] ?? "";
      if (target.startsWith(":")) {
        const content = files[target.slice(1)];
        if (content === undefined) throw new Error(`missing index file: ${target.slice(1)}`);
        return { stdout: content, stderr: "" };
      }
      if (target === `${input.branch}:${metaPath}`) {
        return { stdout: transitionMeta(input.slug, input.atRefState, input.branch), stderr: "" };
      }
    }
    if (args[0] === "for-each-ref") {
      return { stdout: `refs/heads/${input.branch}\t${"1".repeat(40)}`, stderr: "" };
    }
    if (args[0] === "worktree") {
      return {
        stdout: worktreePorcelainZ(
          `worktree /repo\nHEAD ${"1".repeat(40)}\nbranch refs/heads/${input.branch}\n`,
        ),
        stderr: "",
      };
    }
    if (args[0] === "ls-tree") return { stdout: metaPath, stderr: "" };
    throw new Error(`unexpected git args: ${args.join(" ")}`);
  });
}

describe("createIndexProjectViewFs", () => {
  it("lists and reads meta files from the staged index", async () => {
    const exec = makeIndexExec({
      ".arc/backlog/planned/ready/meta-ready.md": meta("ready", { priority: "P1" }),
    });
    const fs = createIndexProjectViewFs({ cwd: "/repo", exec });

    const entries = await fs.readdir("/repo/.arc/backlog/planned");
    const ready = entries.find((entry) => entry.name === "ready");

    expect(ready?.isDirectory()).toBe(true);
    await expect(fs.readFile("/repo/.arc/backlog/planned/ready/meta-ready.md")).resolves.toContain("P1");
    expect(exec).toHaveBeenCalledWith("git", [
      "show",
      ":.arc/backlog/planned/ready/meta-ready.md",
    ], { cwd: "/repo" });
  });

  it("lists a staged symlink as neither file nor directory, so the lifecycle walk skips it", async () => {
    const link = ".arc/active/meta-linked twin.md";
    const real = ".arc/active/meta-real.md";
    const exec: GitExec = vi.fn(async (_cmd, args): Promise<ExecResult> => {
      if (args[0] !== "ls-files") throw new Error(`unexpected git args: ${args.join(" ")}`);
      const dir = args.at(-1) ?? "";
      const rows = [`120000 object-id 0\t${link}`, `100755 object-id 0\t${real}`];
      return { stdout: rows.filter((row) => row.includes(`\t${dir}/`)).join("\n"), stderr: "" };
    });
    const fs = createIndexProjectViewFs({ cwd: "/repo", exec });

    const entries = await fs.readdir("/repo/.arc/active");

    expect(entries.map((entry) => [entry.name, entry.isFile(), entry.isDirectory()])).toEqual([
      ["meta-linked twin.md", false, false],
      ["meta-real.md", true, false],
    ]);
    await expect(collectLifecycleMetaFiles("/repo", fs)).resolves.toEqual([
      { location: "active", path: `/repo/${real}` },
    ]);
  });
});

describe("resolveStagedTransitionOverlays", () => {
  it("derives suppression authority from a path-bound decomposition transition", async () => {
    const record = transition();

    await expect(resolveStagedTransitionOverlays({
      cwd: "/repo",
      exec: makeStagedTransitionExec(record),
    })).resolves.toMatchObject([{
      kind: "validated",
      origin: record.origin.name,
      sourceBranch: "plan/retired",
    }]);
  });

  it("derives direct-transition suppression from the origin meta branch at HEAD", async () => {
    const record: LineageRecord = LineageRecordSchema.parse({
      schemaVersion: 2,
      origin: { name: "retired" },
      kind: "rename",
      successors: [{ name: "renamed" }],
      incoming: [],
    });
    const path = resolveTransitionRecordRelativePath(record.origin.name);
    const metaPath = ".arc/backlog/planned/retired/meta-retired.md";
    const exec: GitExec = async (_command, args) => {
      if (isStagedTransitionList(args)) return { stdout: `${path}\0`, stderr: "" };
      if (args[0] === "show" && args[1] === `:${path}`) {
        return { stdout: canonicalize(record), stderr: "" };
      }
      if (args[0] === "ls-tree" && args[1] === "-z") return { stdout: "", stderr: "" };
      if (args[0] === "ls-tree" && args[1] === "-r") {
        return { stdout: `${metaPath}\0`, stderr: "" };
      }
      if (args[0] === "show" && args[1] === `HEAD:${metaPath}`) {
        return { stdout: transitionMeta(record.origin.name, "Planning", "feat/retired"), stderr: "" };
      }
      throw new Error(`unexpected git args: ${args.join(" ")}`);
    };

    await expect(resolveStagedTransitionOverlays({ cwd: "/repo", exec })).resolves.toMatchObject([{
      kind: "validated",
      origin: record.origin.name,
      sourceBranch: "feat/retired",
    }]);
  });

  it("rejects suppression authority when the staged path does not match the content origin", async () => {
    const record = transition();
    const mismatchedPath = resolveTransitionRecordRelativePath("other");

    await expect(resolveStagedTransitionOverlays({
      cwd: "/repo",
      exec: makeStagedTransitionExec(record, mismatchedPath),
    })).resolves.toEqual([]);
  });

  it("admits every terminal transition carried by one staged merge", async () => {
    const records = [
      transition(),
      transition("other"),
    ];

    await expect(resolveStagedTransitionOverlays({
      cwd: "/repo",
      exec: makeStagedTransitionsExec(records.map((record) => ({
        record,
        path: resolveTransitionRecordRelativePath(record.origin.name),
      }))),
    })).resolves.toMatchObject([
      { kind: "validated", origin: "retired", sourceBranch: "plan/retired" },
      { kind: "validated", origin: "other", sourceBranch: "plan/other" },
    ]);
  });

});

describe("renderRoadmapFromIndex", () => {
  it("renders the planned work unit from the staged index", async () => {
    const exec = makeIndexExec({
      ".arc/backlog/planned/ready/meta-ready.md": meta("ready", { priority: "P1" }),
    });
    const rendered = await renderRoadmapFromIndex({
      cwd: "/repo",
      exec,
      baseBranch: "main",
      renderedRef: "abc1234",
    });

    expect(rendered).toMatch(/\| ready\s+\| P1\s+\|/);
  });
});

describe("renderRoadmapFromIndexViewResult", () => {
  it("composes the same Markdown as the index renderer and includes structured facts", async () => {
    const exec = makeIndexExec({
      ".arc/backlog/planned/ready/meta-ready.md": meta("ready", { priority: "P1" }),
    });
    const options = { cwd: "/repo", exec, baseBranch: "main", renderedRef: "abc1234" } as const;

    const view = await renderRoadmapFromIndexViewResult(options);
    const markdown = await renderRoadmapFromIndex(options);

    expect(`${view.result.markdown}\n`).toBe(markdown);
    expect(view.result.facts.some((fact) => fact.slug === "ready")).toBe(true);
    expect(exec).not.toHaveBeenCalledWith(
      "git",
      expect.arrayContaining(["diff", "--cached"]),
      expect.anything(),
    );
  });

  it.each([
    ["Active", "Planning", ".arc/active/meta-transition.md", "| `Active` | transition"],
    ["Integrating", "Active", ".arc/active/meta-transition.md", "| `Integrating` | transition"],
    ["Shipped", "Integrating", ".arc/completed/2026-q3/meta-transition.md", null],
  ] as const)(
    "renders the same Markdown for a staged %s transition over an at-ref %s state",
    async (stagedState, atRefState, path, activeRow) => {
      const branch = "feat/transition";
      const exec = makeTransitionExec(
        { [path]: transitionMeta("transition", stagedState, branch) },
        { branch, slug: "transition", atRefState },
      );
      const options = {
        cwd: "/repo",
        exec,
        baseBranch: "main",
        currentBranch: branch,
        renderedRef: "abc1234",
      } as const;

      const view = await renderRoadmapFromIndexViewResult(options);
      const markdown = await renderRoadmapFromIndex(options);

      expect(`${view.result.markdown}\n`).toBe(markdown);
      if (activeRow === null) expect(markdown).not.toContain("| transition");
      else expect(markdown).toContain(activeRow);
    },
  );
});
