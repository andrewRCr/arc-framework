import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";
import { assertSchemaRefuses } from "../../helpers/schema-assertion.js";
import { fixturePath } from "../../helpers/fixture-path.js";

import {
  TaskListCursorReaderSchema,
  TaskListCursorResultSchema,
  TaskListCursorSchema,
  resolveLastCompletedTask,
  resolveTaskListCursor,
} from "../../../src/lib/task-list/cursor.js";
import {
  TaskListCursorFileResultSchema,
  resolveTaskListCursorFromFile,
} from "../../../src/lib/task-list/file-cursor.js";

function taskList(lines: readonly string[]): string {
  return lines.join("\n");
}

async function passthroughRealpath(path: string): Promise<string> {
  return path;
}

describe("task-list cursor schemas", () => {
  const cursor = {
    section: { id: "4.R", title: "Recover", lineHint: 12 },
    leaf: { id: "4.R.a", title: "Inspect state", lineHint: 18 },
  };

  it.each([
    { status: "found", cursor },
    { status: "no-open-task" },
    { status: "malformed", error: { line: 8, message: "invalid task marker" } },
  ])("accepts the cursor result branch $status", (value) => {
    expect(TaskListCursorResultSchema.parse(value)).toEqual(value);
  });

  it("accepts the file-backed missing branch", () => {
    const value = { status: "missing", path: ".arc/active/tasks-fixture.md" };
    expect(TaskListCursorFileResultSchema.parse(value)).toEqual(value);
  });

  it.each([
    { ...cursor, section: { ...cursor.section, id: "invalid" } },
    { ...cursor, section: { ...cursor.section, id: "1.2.3" } },
    { ...cursor, leaf: { ...cursor.leaf, title: " " } },
    { ...cursor, leaf: { ...cursor.leaf, lineHint: 0 } },
    { ...cursor, leaf: { ...cursor.leaf, lineHint: 1.5 } },
    { ...cursor, leaked: true },
  ])("rejects malformed cursors and strict field leakage", (value) => {
    assertSchemaRefuses(TaskListCursorSchema, value);
  });

  it("strips persisted cursor unknown keys recursively", () => {
    expect(TaskListCursorReaderSchema.parse({
      ...cursor,
      ignored: true,
      section: { ...cursor.section, ignored: true },
      leaf: { ...cursor.leaf, ignored: true },
    })).toEqual(cursor);
  });

  it("rejects cross-branch leakage on result records", () => {
    assertSchemaRefuses(TaskListCursorResultSchema, {
      status: "no-open-task",
      cursor,
    });
    assertSchemaRefuses(TaskListCursorFileResultSchema, {
      status: "missing",
      path: ".arc/active/tasks-fixture.md",
      error: { line: 1, message: "leak" },
    });
  });
});

describe("resolveTaskListCursor", () => {
  it("starts at Task 1.1 after a task-shaped provisional Delivery Plan", () => {
    const result = resolveTaskListCursor(taskList([
      "## Delivery Plan",
      "",
      "### `[ ]` **9.9 Provisional member**",
      "",
      "## **Phase 1:** Build",
      "",
      "### `[ ]` **1.1 First executable task**",
    ]));

    expect(result).toMatchObject({
      status: "found",
      cursor: { section: { id: "1.1" }, leaf: { id: "1.1" } },
    });
  });

  it("returns the parent section and first open subtask leaf", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "## **Phase 1:** Build",
      "",
      "### `[ ]` **1.1 Implement cursor projection**",
      "",
      "- _Goal:_ Derive the cursor.",
      "",
      "    - `[x]` **1.1.a Parse parent tasks**",
      "",
      "    - `[ ]` **1.1.b Parse subtasks**",
    ]));

    expect(result).toEqual({
      status: "found",
      cursor: {
        section: {
          id: "1.1",
          title: "Implement cursor projection",
          lineHint: 5,
        },
        leaf: {
          id: "1.1.b",
          title: "Parse subtasks",
          lineHint: 11,
        },
      },
    });
  });

  it("uses a standalone open parent as both section and leaf", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### `[x]` **1.1 Completed setup**",
      "",
      "### `[ ]` **1.2 Add standalone behavior**",
    ]));

    expect(result).toEqual({
      status: "found",
      cursor: {
        section: {
          id: "1.2",
          title: "Add standalone behavior",
          lineHint: 5,
        },
        leaf: {
          id: "1.2",
          title: "Add standalone behavior",
          lineHint: 5,
        },
      },
    });
  });

  it("accepts documented trailing notes on parent task headings", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "## **Phase 7:** Verification",
      "",
      "### `[ ]` **7.1 Complete verification** — load and follow `verify-design-unit.md`",
    ]));

    expect(result).toEqual({
      status: "found",
      cursor: {
        section: {
          id: "7.1",
          title: "Complete verification",
          lineHint: 5,
        },
        leaf: {
          id: "7.1",
          title: "Complete verification",
          lineHint: 5,
        },
      },
    });
  });

  it("supports revision task identifiers", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "## **Phase 4.R:** Recovery authority revision",
      "",
      "### `[ ]` **4.R.2 Implement the shared task-list cursor projection**",
      "",
      "    - `[ ]` **4.R.2.a Cover revision identifiers**",
    ]));

    expect(result).toEqual({
      status: "found",
      cursor: {
        section: {
          id: "4.R.2",
          title: "Implement the shared task-list cursor projection",
          lineHint: 5,
        },
        leaf: {
          id: "4.R.2.a",
          title: "Cover revision identifiers",
          lineHint: 7,
        },
      },
    });
  });

  it("supports accepted revision and fourth-level identifier shapes", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "## **Phase 3.R:** Revision",
      "",
      "### `[x]` **3.R.k Parent revision letter**",
      "",
      "### `[ ]` **4.2.R Remaining subtask-level work**",
      "",
      "    - `[ ]` **4.2.R.1 Rare numbered child after revision marker**",
      "",
      "    - `[ ]` **4.2.a.1 Rare fourth-level child after letter**",
    ]));

    expect(result).toEqual({
      status: "found",
      cursor: {
        section: {
          id: "4.2.R",
          title: "Remaining subtask-level work",
          lineHint: 7,
        },
        leaf: {
          id: "4.2.R.1",
          title: "Rare numbered child after revision marker",
          lineHint: 9,
        },
      },
    });
  });

  it("skips completed and deferred markers before the first open task", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### `[x]` **1.1 Completed**",
      "",
      "### `[~]` **1.2 Deferred**",
      "",
      "### `[ ]` **1.3 Continue here**",
    ]));

    expect(result).toMatchObject({
      status: "found",
      cursor: {
        section: { id: "1.3", title: "Continue here", lineHint: 7 },
        leaf: { id: "1.3", title: "Continue here", lineHint: 7 },
      },
    });
  });

  it("accepts trailing notes on bold subtask titles", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### `[ ]` **2.1 Parent**",
      "",
      "    - `[ ]` **2.1.a Wire the check** — project copy",
    ]));

    expect(result).toMatchObject({
      status: "found",
      cursor: {
        section: { id: "2.1", title: "Parent", lineHint: 3 },
        leaf: { id: "2.1.a", title: "Wire the check", lineHint: 5 },
      },
    });
  });

  it("accepts plain single-line subtask titles", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### `[ ]` **2.1 Parent**",
      "",
      "    - `[ ]` 2.1.a Plain subtask title",
    ]));

    expect(result).toMatchObject({
      status: "found",
      cursor: {
        section: { id: "2.1", title: "Parent", lineHint: 3 },
        leaf: { id: "2.1.a", title: "Plain subtask title", lineHint: 5 },
      },
    });
  });

  it("ignores root-level success criteria checkboxes after an open verification task", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "## **Phase 7:** Verification",
      "",
      "### `[ ]` **7.1 Complete verification**",
      "",
      "- _Note:_ Validate success criteria.",
      "",
      "---",
      "",
      "## Success Criteria",
      "",
      "- `[ ]` On Claude Code and Codex, forcing a compaction injects recovery",
      "- `[ ]` All quality gates pass",
    ]));

    expect(result).toEqual({
      status: "found",
      cursor: {
        section: {
          id: "7.1",
          title: "Complete verification",
          lineHint: 5,
        },
        leaf: {
          id: "7.1",
          title: "Complete verification",
          lineHint: 5,
        },
      },
    });
  });

  it("returns malformed for task-shaped checkbox bullets at root level", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### `[ ]` **1.1 Parent task**",
      "",
      "- `[ ]` **1.1.a Root task-shaped checkbox**",
    ]));

    expect(result).toEqual({
      status: "malformed",
      error: {
        line: 5,
        message: "task checkbox marker appeared at root level",
      },
    });
  });

  it("returns malformed for non-executable numeric-third task markers at root level", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### `[ ]` **1.1 Parent task**",
      "",
      "- `[ ]` **1.1.1 Child-shaped marker**",
    ]));

    expect(result).toEqual({
      status: "malformed",
      error: {
        line: 5,
        message: "task checkbox marker appeared at root level",
      },
    });
  });

  it("returns malformed for id-only checkbox bullets at root level", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### `[ ]` **1.1 Parent task**",
      "",
      "- `[ ]` **1.1.a**",
    ]));

    expect(result).toEqual({
      status: "malformed",
      error: {
        line: 5,
        message: "task checkbox marker appeared at root level",
      },
    });
  });

  it("returns malformed for empty checkbox bullets at root level", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### `[ ]` **1.1 Parent task**",
      "",
      "- `[ ]`",
    ]));

    expect(result).toEqual({
      status: "malformed",
      error: {
        line: 5,
        message: "task marker must include a valid id and title",
      },
    });
  });

  it("returns no-open-task when every task is terminal", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### `[x]` **1.1 Completed**",
      "",
      "### `[~]` **1.2 Deferred**",
    ]));

    expect(result).toEqual({ status: "no-open-task" });
  });

  it("returns malformed for a parent marker without an id and title", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### `[ ]` **1.1**",
    ]));

    expect(result).toEqual({
      status: "malformed",
      error: {
        line: 3,
        message: "task marker must include a valid id and title",
      },
    });
  });

  it("returns malformed for a marked heading without a task id", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### `[ ]` **Complete verification now**",
    ]));

    expect(result).toEqual({
      status: "malformed",
      error: {
        line: 3,
        message: "task marker must include a valid id and title",
      },
    });
  });

  it("returns malformed for checkbox task headings without backticks", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### [ ] **1.2 Missing code marker**",
      "",
      "### `[ ]` **1.3 Later valid task**",
    ]));

    expect(result).toEqual({
      status: "malformed",
      error: {
        line: 3,
        message: "parent task marker does not match task-list heading grammar",
      },
    });
  });

  it("returns malformed for checkbox task headings at the wrong level", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "#### `[ ]` **1.2 Misleveled task**",
      "",
      "### `[ ]` **1.3 Later valid task**",
    ]));

    expect(result).toEqual({
      status: "malformed",
      error: {
        line: 3,
        message: "parent task marker does not match task-list heading grammar",
      },
    });
  });

  it("returns malformed for numeric third-level task identifiers", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### `[ ]` **1.1.1 Use a numeric third segment**",
    ]));

    expect(result).toEqual({
      status: "malformed",
      error: {
        line: 3,
        message: "task marker must include a valid id and title",
      },
    });
  });

  it("returns malformed for a subtask before any parent task", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "    - `[ ]` **1.1.a Orphan subtask**",
    ]));

    expect(result).toEqual({
      status: "malformed",
      error: {
        line: 3,
        message: "subtask marker appeared before any parent task",
      },
    });
  });

  it("returns malformed instead of hiding an open subtask beneath a completed parent", () => {
    const result = resolveTaskListCursor(taskList([
      "### `[x]` **1.1 Completed parent**",
      "",
      "    - `[ ]` **1.1.a Hidden open child**",
      "",
      "### `[ ]` **1.2 Later visible task**",
    ]));

    expect(result).toEqual({
      status: "malformed",
      error: {
        line: 3,
        message: "open subtask 1.1.a at line 3 appears beneath completed parent 1.1 at line 1",
      },
    });
  });

  it("returns malformed for empty indented checkbox bullets", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### `[ ]` **1.1 Parent task**",
      "",
      "    - `[ ]`",
    ]));

    expect(result).toEqual({
      status: "malformed",
      error: {
        line: 5,
        message: "task marker must include a valid id and title",
      },
    });
  });

  it("returns malformed for likely subtasks with invalid indentation", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### `[ ]` **1.1 Parent task**",
      "",
      "  - `[ ]` **1.1.a Bad indentation**",
    ]));

    expect(result).toEqual({
      status: "malformed",
      error: {
        line: 5,
        message: "subtask marker does not match task-list bullet grammar",
      },
    });
  });

  it("returns malformed for id-only subtasks with invalid indentation", () => {
    const result = resolveTaskListCursor(taskList([
      "# Task List: Cursor",
      "",
      "### `[ ]` **1.1 Parent task**",
      "",
      "  - `[ ]` **1.1.a**",
    ]));

    expect(result).toEqual({
      status: "malformed",
      error: {
        line: 5,
        message: "subtask marker does not match task-list bullet grammar",
      },
    });
  });
});

describe("resolveLastCompletedTask", () => {
  it("returns the deepest completed leaf when the terminal parent has subtasks", () => {
    const result = resolveLastCompletedTask(taskList([
      "# Task List: Cursor",
      "",
      "## **Phase 1:** Build",
      "",
      "### `[x]` **1.1 Implement cursor projection**",
      "",
      "    - `[x]` **1.1.a Parse parent tasks**",
      "",
      "    - `[x]` **1.1.b Parse subtasks**",
      "",
      "### `[ ]` **1.2 Later work**",
    ]));

    expect(result).toEqual({
      status: "found",
      item: { id: "1.1.b", title: "Parse subtasks", lineHint: 9 },
    });
  });

  it("returns the terminal completed parent when it carries no subtasks", () => {
    const result = resolveLastCompletedTask(taskList([
      "# Task List: Cursor",
      "",
      "### `[x]` **1.1 Completed setup**",
      "",
      "### `[x]` **1.2 Completed follow-up**",
      "",
      "### `[ ]` **1.3 Open work**",
    ]));

    expect(result).toEqual({
      status: "found",
      item: { id: "1.2", title: "Completed follow-up", lineHint: 5 },
    });
  });

  it("passes over a deferred marker to the last genuinely completed task", () => {
    const result = resolveLastCompletedTask(taskList([
      "### `[x]` **1.1 Completed setup**",
      "",
      "### `[~]` **1.2 Superseded by a later design**",
    ]));

    expect(result).toEqual({
      status: "found",
      item: { id: "1.1", title: "Completed setup", lineHint: 1 },
    });
  });

  it("reports none when nothing is complete", () => {
    expect(resolveLastCompletedTask(taskList([
      "### `[ ]` **1.1 Open work**",
    ]))).toEqual({ status: "none" });
  });

  it("reports the malformed marker rather than a completed task before it", () => {
    expect(resolveLastCompletedTask(taskList([
      "### `[x]` **1.1 Completed setup**",
      "",
      "- `[x]` **1.2 Root-level checkbox**",
    ]))).toEqual({
      status: "malformed",
      error: { line: 3, message: "task checkbox marker appeared at root level" },
    });
  });
});

describe("resolveTaskListCursorFromFile", () => {
  it("returns missing when the task-list file is absent", async () => {
    const enoent = Object.assign(new Error("ENOENT"), { code: "ENOENT" });

    const result = await resolveTaskListCursorFromFile({
      cwd: "/repo",
      taskListPath: ".arc/active/tasks-widget.md",
      realpath: passthroughRealpath,
      readFile: async () => {
        throw enoent;
      },
    });

    expect(result).toEqual({
      status: "missing",
      path: ".arc/active/tasks-widget.md",
    });
  });

  it("returns missing when the absent task-list path stays inside the repository", async () => {
    const enoent = Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    const readFile = async (): Promise<string> => {
      throw new Error("read should not be called");
    };

    const result = await resolveTaskListCursorFromFile({
      cwd: "/repo",
      taskListPath: ".arc/active/tasks-widget.md",
      realpath: async (path) => {
        const normalized = path.replaceAll("\\", "/");
        if (normalized === "/repo" || normalized === "/repo/.arc" || normalized === "/repo/.arc/active") {
          return normalized;
        }
        if (normalized === "/repo/.arc/active/tasks-widget.md") throw enoent;
        throw new Error(`unexpected path: ${path}`);
      },
      lstat: async () => ({ isSymbolicLink: () => false }),
      readFile,
    });

    expect(result).toEqual({
      status: "missing",
      path: ".arc/active/tasks-widget.md",
    });
  });

  it("throws when the repository root is missing", async () => {
    const enoent = Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    const readFile = async (): Promise<string> => {
      throw new Error("read should not be called");
    };

    await expect(resolveTaskListCursorFromFile({
      cwd: "/missing-repo",
      taskListPath: ".arc/active/tasks-widget.md",
      realpath: async (path) => {
        if (path === "/missing-repo") throw enoent;
        throw new Error(`unexpected path: ${path}`);
      },
      readFile,
    })).rejects.toThrow("Repository root not found: /missing-repo");
  });

  it("rejects absolute task-list paths before reading", async () => {
    const readFile = async (): Promise<string> => {
      throw new Error("read should not be called");
    };

    await expect(resolveTaskListCursorFromFile({
      cwd: "/repo",
      taskListPath: "/tmp/tasks-widget.md",
      readFile,
    })).rejects.toThrow("Task list path must be repository-relative: /tmp/tasks-widget.md");
  });

  it("rejects parent-escaping task-list paths before reading", async () => {
    const readFile = async (): Promise<string> => {
      throw new Error("read should not be called");
    };

    await expect(resolveTaskListCursorFromFile({
      cwd: "/repo",
      taskListPath: ".arc/active/../../outside.md",
      readFile,
    })).rejects.toThrow(
      "Task list path must be repository-relative: .arc/active/../../outside.md",
    );
  });

  it("rejects symlink escapes before reading", async () => {
    const root = await mkdtemp(join(tmpdir(), "arc-cursor-"));
    const outside = await mkdtemp(join(tmpdir(), "arc-cursor-outside-"));

    try {
      await mkdir(join(root, ".arc", "active"), { recursive: true });
      await writeFile(
        join(outside, "tasks-widget.md"),
        taskList([
          "# Task List: Widget",
          "",
          "### `[ ]` **1.1 Build widget**",
        ]),
      );
      await symlink(
        outside,
        join(root, ".arc", "active", "linked"),
        process.platform === "win32" ? "junction" : "dir",
      );

      await expect(resolveTaskListCursorFromFile({
        cwd: root,
        taskListPath: ".arc/active/linked/tasks-widget.md",
      })).rejects.toThrow(
        "Task list path must stay within the repository: .arc/active/linked/tasks-widget.md",
      );
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(outside, { recursive: true, force: true });
    }
  });

  it("rejects symlink escapes when the target file is absent", async () => {
    const root = await mkdtemp(join(tmpdir(), "arc-cursor-"));
    const outside = await mkdtemp(join(tmpdir(), "arc-cursor-outside-"));

    try {
      await mkdir(join(root, ".arc", "active"), { recursive: true });
      await symlink(
        outside,
        join(root, ".arc", "active", "linked"),
        process.platform === "win32" ? "junction" : "dir",
      );

      await expect(resolveTaskListCursorFromFile({
        cwd: root,
        taskListPath: ".arc/active/linked/missing.md",
      })).rejects.toThrow(
        "Task list path must stay within the repository: .arc/active/linked/missing.md",
      );
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(outside, { recursive: true, force: true });
    }
  });

  it("rejects dangling symlink escapes before returning missing", async () => {
    const enoent = Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    const taskListPath = ".arc/active/linked/tasks-widget.md";

    await expect(resolveTaskListCursorFromFile({
      cwd: "/repo",
      taskListPath,
      realpath: async (path) => {
        if (fixturePath(path) === "/repo") return "/repo";
        if (fixturePath(path) === "/repo/.arc/active/linked/tasks-widget.md") throw enoent;
        if (fixturePath(path) === "/repo/.arc/active/linked") throw enoent;
        throw new Error(`unexpected realpath: ${path}`);
      },
      lstat: async (path) => {
        if (fixturePath(path) === "/repo/.arc/active/linked") {
          return { isSymbolicLink: () => true };
        }
        throw enoent;
      },
      readFile: async () => {
        throw new Error("read should not be called");
      },
    })).rejects.toThrow(
      `Task list path must stay within the repository: ${taskListPath}`,
    );
  });

  it("rejects symlink escapes before an injected reader can read", async () => {
    await expect(resolveTaskListCursorFromFile({
      cwd: "/repo",
      taskListPath: ".arc/active/linked/tasks-widget.md",
      realpath: async (path) => path === "/repo" ? "/repo" : "/tmp/outside/tasks-widget.md",
      readFile: async () => {
        throw new Error("read should not be called");
      },
    })).rejects.toThrow(
      "Task list path must stay within the repository: .arc/active/linked/tasks-widget.md",
    );
  });

  it("reads from the verified realpath", async () => {
    const reads: string[] = [];
    const result = await resolveTaskListCursorFromFile({
      cwd: "/repo-link",
      taskListPath: ".arc/active/tasks-widget.md",
      realpath: async (path) =>
        path === "/repo-link"
          ? "/repo-real"
          : "/repo-real/.arc/active/tasks-widget.md",
      readFile: async (path) => {
        reads.push(path);
        return taskList([
          "# Task List: Widget",
          "",
          "### `[ ]` **1.1 Build widget**",
        ]);
      },
    });

    expect(result).toMatchObject({ status: "found" });
    expect(reads).toEqual(["/repo-real/.arc/active/tasks-widget.md"]);
  });

  it("rethrows non-ENOENT read failures", async () => {
    const eacces = Object.assign(new Error("EACCES"), { code: "EACCES" });

    await expect(resolveTaskListCursorFromFile({
      cwd: "/repo",
      taskListPath: ".arc/active/tasks-widget.md",
      realpath: passthroughRealpath,
      readFile: async () => {
        throw eacces;
      },
    })).rejects.toThrow("EACCES");
  });
});
