import { readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { createExecaRawGitExec } from "../../src/lib/git/process-executor.js";
import { createTempRepoCore, removeGitBackedDir } from "../helpers/temp-repo.js";
import { beginReviewRecordCapture } from "../helpers/review-record-capture.js";
import { timeLimit } from "../helpers/time-limit.js";

const storeRef = "refs/arc/work/123e4567-e89b-42d3-a456-426614174099";
const uid = "123e4567-e89b-42d3-a456-426614174099";
const evidence = `evidence-test-${uid}.json`;

it("captures exact review record versions in store write order across setup and review", async () => {
  const cwd = await createTempRepoCore();
  onTestFinished(() => removeGitBackedDir(cwd));
  // Use a separate store so capture cannot accidentally read the code repository's history.
  const exec = createExecaRawGitExec(cwd);
  const { stdout } = await exec(["rev-parse", "--absolute-git-dir"]);
  const commonDir = Buffer.from(stdout).toString("utf8").trim();
  const gitDir = join(commonDir, "arc", "store");
  await exec(["init", "--bare", gitDir]);
  const git = async (args: string[], bytes?: string) => {
    const result = await exec([`--git-dir=${gitDir}`, ...args], { input: bytes === undefined ? undefined : Buffer.from(bytes) });
    return Buffer.from(result.stdout).toString("utf8").trim();
  };
  const config = async (key: string, value: string) => git(["config", key, value]);
  await config("user.name", "Test User");
  await config("user.email", "test@example.test");
  const blobs = new Map<string, string>();
  let parent: string | undefined;
  const write = async (file: string, content: string) => {
    blobs.set(file, await git(["hash-object", "-w", "--stdin"], content));
    const tree = await git(["mktree"], [...blobs].map(([name, oid]) => `100644 blob ${oid}\t${name}\n`).join(""));
    const root = await git(["mktree"], `040000 tree ${tree}\treview\n`);
    parent = await git(["commit-tree", root, ...(parent === undefined ? [] : ["-p", parent]), "-m", "Store fixture write"]);
    await git(["update-ref", storeRef, parent]);
  };
  await write(evidence, '{"value":"outside test"}');
  const captureRoot = process.env.ARC_TEST_REVIEW_CAPTURE_DIR ?? join(cwd, "captures");
  vi.stubEnv("ARC_TEST_REVIEW_CAPTURE_DIR", captureRoot);
  onTestFinished(() => { vi.unstubAllEnvs(); });
  const capture = await beginReviewRecordCapture(cwd, "store-review", storeRef);
  const writes = [
    ["seeded", "review/evidence", evidence, '{ "value": "seeded" }\r\n'],
    ["written", "review/evidence", evidence, '{ "value": "first" }\r\n'],
    ["written", "review/outcome", `outcome-test-${uid}.json`, '{"value":"outcome"}'],
    ["written", "review/evidence", evidence, '{"value":"second"}\n'],
    ["written", "review/evidence-root-selection", `root-selection-test-${uid}.json`, '{"value":"selection"}'],
    ["written", "review/decision", `decision-test-${uid}.json`, '{"value":"decision"}'],
    ["written", "review/candidate", `candidate-${uid}.json`, '{"value":"candidate"}'],
    ["written", "review/integration-boundary", `integration-boundary-${uid}.json`, '{"value":"boundary"}'],
  ] as const;
  for (const [phase, , path, bytes] of writes) {
    await write(path, bytes);
    if (phase === "seeded") await capture.markSeeded();
  }
  await write(`adversarial-pass-test-${uid}.json`, '{"value":"excluded"}');
  const testDirectory = await capture.finish();
  if (testDirectory === undefined) throw new Error("Expected a capture directory");
  expect(dirname(testDirectory)).toBe(captureRoot);
  expect(basename(testDirectory)).toMatch(/^store-review-/u);
  const manifest = await readFile(join(testDirectory, "manifest.jsonl"), "utf8");
  const rows = manifest.trimEnd().split("\n").map((line) => JSON.parse(line) as { file: string });
  expect(rows).toEqual(writes.map(([phase, kind, path], seq) => ({
    seq, phase, kind, path: `review/${path}`, storeRef, file: expect.any(String),
  })));
  expect(new Set(rows.map(({ file }) => file)).size).toBe(writes.length);
  expect(await Promise.all(rows.map(({ file }) => readFile(join(testDirectory, file))))).toEqual(
    writes.map(([, , , bytes]) => Buffer.from(bytes)),
  );
}, timeLimit("derived43790ms"));
