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
    expect(message).toContain(`${detection.configPath}: ARC only adds lines to this file`);
    expect(message).toContain(entry);
    const shown = yaml.load(message.slice(message.indexOf("\n\n"))) as Yaml;
    const applied = memoryFile(yaml.dump(shown));
    expect(await integrateHooks(detection, applied.read, applied.write)).toEqual([]);
    expect(applied.file.writes).toBe(0);
  });

  it.each(["[{id: unit, entry: make test}]", "\n  - id: unit\n    entry: make test"])("is content with its hooks in a second local repository beside %j", async (hooks) => {
    const original = `repos:\n- repo: local\n  hooks: ${hooks}\n`, { file, read, write } = memoryFile(original);
    const flow = memoryFile("repos: [{repo: local, hooks: [{id: unit}]}]\n"), [message = ""] = await integrateHooks(preCommit, flow.read, flow.write);
    const shown = yaml.load(message.slice(message.indexOf("\n\n"))) as { default_install_hook_types: string[]; repos: unknown[] };
    file.content = yaml.dump({ ...shown, repos: [...(yaml.load(original) as { repos: unknown[] }).repos, ...shown.repos] });
    expect(await integrateHooks(preCommit, read, write)).toEqual([]);
    expect(file.writes).toBe(0);
  });

  it.each([
    { name: "a blank repository", detection: preCommit, original: "repos:\n- repo: local\n  hooks: []\n- # disabled\n" },
    { name: "a blank hook in a later repository", detection: preCommit, original: "repos:\n- repo: local\n  hooks: []\n- repo: local\n  hooks:\n  - # disabled\n" },
    { name: "one of its hooks outside a list", detection: preCommit, original: "repos:\n- repo: local\n  hooks: []\n- repo: local\n  hooks: {id: arc-pre-push}\n" },
    { name: "a number for the hook types", detection: preCommit, original: "default_install_hook_types: 1\nrepos: []\n" },
    { name: "text for a Git event", detection: lefthook, original: "pre-push: none\n" },
  ])("shows its entries for a file that holds $name", async ({ detection, original }) => {
    const { file, read, write } = memoryFile(original);
    const [message = ""] = await integrateHooks(detection, read, write);
    expect(message).toContain("arc-pre-push");
    expect(file).toEqual({ content: original, writes: 0 });
  });

  it.each(["[{id: unit}]", "{id: unit}"])("shows its entries whatever shape the hooks have, with %j as its own", async (hooks) => {
    const original = `default_install_hook_types: pre-commit\nrepos:\n- repo: https://example.com/lint\n  hooks: {id: lint}\n- repo: local\n  hooks: ${hooks}\n`;
    const { file, read, write } = memoryFile(original);
    const [message = ""] = await integrateHooks(preCommit, read, write);
    expect(yaml.load(message.slice(message.indexOf("\n\n")))).toMatchObject({ default_install_hook_types: ["pre-commit", "commit-msg", "pre-push"] });
    expect(file).toEqual({ content: original, writes: 0 });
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
      expect(message).toContain("Edit it so that its ARC entries match these");
      expect(file).toEqual({ content: original, writes: 0 });
    });

  it("shows nothing the project wrote", async () => {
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
        files: .  # every file
      - id: arc-commit-msg
        entry: ${ARC_GIT_HOOKS_DIR}/commit-msg
        # its own stage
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
    { detection: lefthook, original: OLD_LEFTHOOK, added: ["use_stdin: true"] },
    { detection: preCommit, original: OLD_PRE_COMMIT,
      added: ["        pass_filenames: false", "        require_serial: true", "        always_run: true", "default_install_hook_types:"] },
  ])("adds only to $detection.manager's ARC entries and settles in one run", async ({ detection, original, added }) => {
    const { file, read, write } = memoryFile(original);
    expect(await upgradeGeneratedHooks(detection, read, write)).toMatchObject({ files: [detection.configPath], warnings: [] });
    expect(lostLines(original, file.content)).toEqual([]);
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

  it("leaves a file alone when the hook to change lends its fields to another", async () => {
    const original = `default_install_hook_types: [pre-commit, commit-msg, pre-push]
repos:
- repo: local
  hooks:
  - &message
    id: arc-pre-push
    entry: ${ARC_GIT_HOOKS_DIR}/pre-push
  - <<: *message
    id: ours
    entry: ./ours.sh
`;
    const { file, read, write } = memoryFile(original);
    const { files, warnings: [manual] } = await upgradeGeneratedHooks(preCommit, read, write);
    expect(manual).toContain("Edit it so that its ARC entries match these");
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
    expect(manual).toContain("Edit it so that its ARC entries match these");
    expect(manual).toContain("arc-pre-push");
    expect(manual).not.toContain("blue");
    expect(file).toEqual({ content: original, writes: 0 });
  });

  it("shows its entries when an old one has a filter to take out", async () => {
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
    expect(manual).toContain("Edit it so that its ARC entries match these, apart from what you changed on purpose");
    const { repos: [local] } = yaml.load(manual.slice(manual.indexOf("\n\n"))) as { repos: { hooks: Yaml[] }[] };
    expect(local?.hooks[1]).toEqual({ id: "arc-commit-msg", name: "ARC Commit Message", entry: `${ARC_GIT_HOOKS_DIR}/commit-msg`, language: "unsupported_script", stages: ["commit-msg"] });
  });
});
