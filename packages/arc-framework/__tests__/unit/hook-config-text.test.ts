/** hook setup and upgrades leave a commented configuration's own text in place */
import { describe, expect, it } from "vitest";
import yaml from "js-yaml";
import { ARC_GIT_HOOKS_DIR, integrateHooks, upgradeGeneratedHooks } from "../../src/lib/hook-integration.js";
import type { HookManagerResult } from "../../src/lib/hook-manager.js";

type Yaml = Record<string, unknown>;
const lefthook: HookManagerResult = { manager: "lefthook", configPath: "/repo/lefthook.yml" };
const preCommit: HookManagerResult = { manager: "pre-commit", configPath: "/repo/.pre-commit-config.yaml" };

const LEFTHOOK = `# Ask before changing these.
min_version: 1.5.0   # needed for use_stdin

pre-commit:
  parallel: true
  commands:
    # staged files only
    lint:
      glob: "*.{js,ts}"
      run: npx eslint {staged_files}   # no --fix on purpose

    format:
      run: npx prettier --check {staged_files}

# commit messages are checked in CI
`;
const PRE_COMMIT = `# See https://pre-commit.com for more information
default_install_hook_types: [pre-commit, 'post-checkout']  # keep post-checkout

repos:
-   repo: https://github.com/pre-commit/pre-commit-hooks
    rev: v5.0.0   # pinned
    hooks:
    -   id: trailing-whitespace
    # disabled: rewrites fixtures
    # -   id: end-of-file-fixer

-   repo: local
    hooks:
    -   id: unit
        entry: make test
        types_or: ['python', "pyi"]
    # -   id: slow
    #     entry: make slow

# end of file
`;

/** a file in memory, with a count of its writes */
function memoryFile(initial: string) {
  const file = { content: initial, writes: 0 };
  return { file, read: async () => file.content, write: async (_path: string, content: string) => { file.content = content; file.writes += 1; } };
}

/** the original lines that are missing afterwards, counting repeats */
function lostLines(before: string, after: string): string[] {
  const left = after.split("\n");
  return before.split("\n").filter((line) => {
    const at = left.indexOf(line);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
}

describe("adding ARC's hooks to a commented configuration", () => {
  it.each([
    { detection: lefthook, original: LEFTHOOK, changed: [] },
    { detection: lefthook, original: LEFTHOOK.replaceAll("\n", "\r\n"), changed: [] },
    { detection: preCommit, original: PRE_COMMIT, changed: ["default_install_hook_types: [pre-commit, 'post-checkout']  # keep post-checkout"] },
  ])("keeps every other line of $detection.manager's file and settles in one run", async ({ detection, original, changed }) => {
    const { file, read, write } = memoryFile(original);
    await integrateHooks(detection, read, write);
    expect(lostLines(original, file.content)).toEqual(changed);
    expect(file.content.match(/#.*$/gmu)?.filter((comment) => original.includes(comment))).toEqual(original.match(/#.*$/gmu));
    expect(file.writes).toBe(1);
    await integrateHooks(detection, read, write);
    expect(file.writes).toBe(1);
  });

  it("puts each Lefthook command in its section and leaves the rest of the content alone", async () => {
    const { file, read, write } = memoryFile(LEFTHOOK), before = yaml.load(LEFTHOOK) as { "pre-commit": { commands: Yaml } };
    expect(await integrateHooks(lefthook, read, write)).toEqual([]);
    expect(yaml.load(file.content)).toEqual({ ...before,
      "pre-commit": { ...before["pre-commit"], commands: { ...before["pre-commit"].commands, "arc-pre-commit": { run: `${ARC_GIT_HOOKS_DIR}/pre-commit` } } },
      "commit-msg": { commands: { "arc-commit-msg": { run: `${ARC_GIT_HOOKS_DIR}/commit-msg "{1}"` } } },
      "pre-push": { commands: { "arc-pre-push": { run: `${ARC_GIT_HOOKS_DIR}/pre-push {1} {2}`, use_stdin: true } } } });
  });

  it("adds pre-commit hooks in the file's own indentation, after the comments that belong to the last hook", async () => {
    const { file, read, write } = memoryFile(PRE_COMMIT);
    expect(await integrateHooks(preCommit, read, write)).toEqual(["Run pre-commit install to activate the configured Git hook types."]);
    expect(file.content).toContain("default_install_hook_types: [pre-commit, 'post-checkout', commit-msg, pre-push]  # keep post-checkout\n");
    expect(file.content).toContain("    #     entry: make slow\n    -   id: arc-pre-commit\n        name: ARC Pre-Commit\n");
    const { repos } = yaml.load(file.content) as { repos: { hooks: { id: string }[] }[] };
    expect(repos.map(({ hooks }) => hooks.map(({ id }) => id))).toEqual([["trailing-whitespace"], ["unit", "arc-pre-commit", "arc-commit-msg", "arc-pre-push"]]);
  });

  it.each([
    { detection: lefthook, original: "# one line each\npre-commit: {commands: {lint: {run: npm test}}}\n", entry: `run: ${ARC_GIT_HOOKS_DIR}/pre-commit` },
    { detection: preCommit, original: "# one line each\nrepos:\n- repo: local\n  hooks: [{id: unit, entry: make test}]\n", entry: `entry: ${ARC_GIT_HOOKS_DIR}/pre-commit` },
  ])("leaves $detection.manager's file alone and shows the entries when they can't be added on their own", async ({ detection, original, entry }) => {
    const { file, read, write } = memoryFile(original);
    const [message = ""] = await integrateHooks(detection, read, write);
    expect(file).toEqual({ content: original, writes: 0 });
    expect(message).toContain(`${detection.configPath}: ARC's hook entries could not be added or updated`);
    expect(message).toContain(entry);
    const shown = yaml.load(message.slice(message.indexOf("\n\n"))) as Yaml;
    const applied = memoryFile(yaml.dump(shown));
    expect(await integrateHooks(detection, applied.read, applied.write)).toEqual([]);
    expect(applied.file.writes).toBe(0);
  });

  it("adds nothing to another event that shares its commands", async () => {
    const original = "post-checkout:\n  commands: &checks\n    lint:\n      run: npm test\npre-commit:\n  commands: *checks\n";
    const { file, read, write } = memoryFile(original);
    const [message = ""] = await integrateHooks(lefthook, read, write);
    expect(file).toEqual({ content: original, writes: 0 });
    expect(yaml.load(message.slice(message.indexOf("\n\n")))).toMatchObject({ "pre-commit": { commands: { "arc-pre-commit": {} } } });
  });

  it.each([["integrates", integrateHooks], ["upgrades", async (...args: Parameters<typeof upgradeGeneratedHooks>) => (await upgradeGeneratedHooks(...args)).warnings]] as const)(
    "%s by showing the entries when another part of the file holds itself", async (_, run) => {
      const original = `ours: &loop\n  - *loop\npre-push:\n  commands:\n    arc-pre-push:\n      run: ${ARC_GIT_HOOKS_DIR}/pre-push {1} {2}\n`;
      const { file, read, write } = memoryFile(original);
      const [message] = await run(lefthook, read, write);
      expect(message).toContain("Edit it so that it has these entries:");
      expect(file).toEqual({ content: original, writes: 0 });
    });

  it("shows only the entries that are missing", async () => {
    const original = `pre-commit: {commands: {arc-pre-commit: {run: ./mine.sh, env: {TOKEN: ours}}}}\npre-push: {commands: {}}\n`;
    const { read, write } = memoryFile(original);
    const [message = ""] = await integrateHooks(lefthook, read, write);
    expect(message).toContain("arc-pre-push");
    expect(message).not.toContain("mine.sh");
  });
});

describe("upgrading ARC's entries in a commented configuration", () => {
  const OLD_LEFTHOOK = `# hooks
pre-push:
  commands:
    # ARC
    arc-pre-push:
      run: ${ARC_GIT_HOOKS_DIR}/pre-push {1} {2}  # keep
    test:
      run: npm test   # slow
`;
  const OLD_PRE_COMMIT = `# hooks
repos:
  - repo: local
    hooks:
      # ARC's own
      - id: arc-pre-commit
        entry: ${ARC_GIT_HOOKS_DIR}/pre-commit
        pass_filenames: true  # was the default
      - id: arc-commit-msg
        entry: ${ARC_GIT_HOOKS_DIR}/commit-msg
        files: ^$
        # after the filter
        stages: [commit-msg]
      - id: arc-pre-push
        entry: ${ARC_GIT_HOOKS_DIR}/pre-push

  # ours
  - repo: local
    hooks:
      - id: unit   # fast
        entry: make test
`;
  it.each([
    { detection: lefthook, original: OLD_LEFTHOOK, changed: [], added: ["use_stdin: true"] },
    { detection: preCommit, original: OLD_PRE_COMMIT, changed: ["        pass_filenames: true  # was the default", "        files: ^$"],
      added: ["        pass_filenames: false  # was the default", "        require_serial: true", "        always_run: true", "default_install_hook_types:"] },
  ])("changes only $detection.manager's ARC entries and settles in one run", async ({ detection, original, changed, added }) => {
    const { file, read, write } = memoryFile(original);
    expect(await upgradeGeneratedHooks(detection, read, write)).toMatchObject({ files: [detection.configPath], warnings: [] });
    expect(lostLines(original, file.content)).toEqual(changed);
    for (const line of added) expect(file.content).toContain(line);
    expect(await upgradeGeneratedHooks(detection, read, write)).toEqual({ files: [], warnings: [], instructions: [] });
    expect(file.writes).toBe(1);
  });

  it("reports the entries and leaves the file alone when they can't be changed on their own", async () => {
    const original = `# one line\npre-push: {commands: {arc-pre-push: {run: "${ARC_GIT_HOOKS_DIR}/pre-push {1} {2}"}}}\n`;
    const { file, read, write } = memoryFile(original);
    const report = await upgradeGeneratedHooks(lefthook, read, write);
    expect(file).toEqual({ content: original, writes: 0 });
    expect(report).toEqual({ files: [], instructions: [], warnings: [expect.stringContaining("use_stdin: true")] });
  });

  it("leaves a command alone that is shared with another place in the file", async () => {
    const original = `ours: &push\n  run: ${ARC_GIT_HOOKS_DIR}/pre-push {1} {2}\npre-push:\n  commands:\n    arc-pre-push: *push\n`;
    const { file, read, write } = memoryFile(original);
    expect(await upgradeGeneratedHooks(lefthook, read, write)).toMatchObject({ files: [], warnings: [expect.stringContaining("use_stdin: true")] });
    expect(file).toEqual({ content: original, writes: 0 });
  });

  it("shows a hook to change when the file also holds an up-to-date copy of it", async () => {
    const entry = `${ARC_GIT_HOOKS_DIR}/pre-push`;
    const original = `default_install_hook_types: [pre-commit, commit-msg, pre-push]
repos:
  - repo: local
    hooks: [{id: arc-pre-push, entry: ${entry}}]
  - repo: local
    hooks: [{id: arc-pre-push, entry: ${entry}, always_run: true}]
`;
    const { file, read, write } = memoryFile(original);
    const { warnings: [manual = ""] } = await upgradeGeneratedHooks(preCommit, read, write);
    expect(file).toEqual({ content: original, writes: 0 });
    expect(yaml.load(manual.slice(manual.indexOf("\n\n")))).toEqual({ repos: [{ repo: "local",
      hooks: [{ id: "arc-pre-push", name: "ARC Pre-Push", entry, language: "unsupported_script", stages: ["pre-push"], files: "^$", always_run: true }] }] });
  });

  it("leaves a file alone when the hook to change lends its fields to another", async () => {
    const original = `default_install_hook_types: [pre-commit, commit-msg, pre-push]
repos:
- repo: local
  hooks:
  - &message
    id: arc-commit-msg
    entry: ${ARC_GIT_HOOKS_DIR}/commit-msg
    files: ^$
  - <<: *message
    id: ours
    entry: ./ours.sh
`;
    const { file, read, write } = memoryFile(original);
    const { files, warnings: [manual] } = await upgradeGeneratedHooks(preCommit, read, write);
    expect(manual).toContain("Edit it so that it has these entries:");
    expect({ file, files }).toEqual({ file: { content: original, writes: 0 }, files: [] });
  });

  it.each([
    { manager: lefthook, original: `pre-push:
  commands:
    arc-pre-push: {run: '${ARC_GIT_HOOKS_DIR}/pre-push {1} {2}', env: {TEAM: blue}, tags: &tags [*tags]}
` },
    { manager: preCommit, original: `repos:
  - repo: local
    hooks: [{id: arc-pre-push, entry: ${ARC_GIT_HOOKS_DIR}/pre-push, args: [--team, blue], meta: &meta [*meta]}]
` },
  ])("shows its own part of a $manager.manager entry, not what the project added", async ({ manager, original }) => {
    const { file, read, write } = memoryFile(original);
    const { warnings: [manual] } = await upgradeGeneratedHooks(manager, read, write);
    expect(manual).toContain("Edit it so that it has these entries:");
    expect(manual).toContain("arc-pre-push");
    expect(manual).not.toContain("blue");
    expect(file).toEqual({ content: original, writes: 0 });
  });

  it("keeps a comment beside a filter it would remove, and shows only the hook to change", async () => {
    const original = `default_install_hook_types: [pre-commit, commit-msg, pre-push]
repos:
  - repo: local
    hooks:
      - id: arc-commit-msg
        entry: ${ARC_GIT_HOOKS_DIR}/commit-msg
        files: ^$  # why it never matched
        stages: [commit-msg]
  - repo: local
    hooks:
      - id: arc-pre-push
        entry: ./mine.sh
`;
    const { file, read, write } = memoryFile(original);
    const { files, warnings: [unrecognized, manual = ""] } = await upgradeGeneratedHooks(preCommit, read, write);
    expect(file).toEqual({ content: original, writes: 0 });
    expect(files).toEqual([]);
    expect(unrecognized).toContain("arc-pre-push is not a recognized generated entry");
    expect(yaml.load(manual.slice(manual.indexOf("\n\n")))).toEqual({ repos: [{ repo: "local",
      hooks: [{ id: "arc-commit-msg", name: "ARC Commit Message", entry: `${ARC_GIT_HOOKS_DIR}/commit-msg`, language: "unsupported_script", stages: ["commit-msg"] }] }] });
  });
});
