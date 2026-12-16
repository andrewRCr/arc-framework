/** Export the exact record versions a test publishes to its store ref. */
import { statSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { resolveGitCommonDir } from "../../src/lib/git/exec.js";
import { createExecaGitExec, createExecaRawGitExec } from "../../src/lib/git/process-executor.js";
import { KIND_REGISTRY } from "../../src/lib/store/registry.js";

const capturedKinds = ["review/outcome", "review/evidence", "review/evidence-root-selection", "review/decision",
  "review/candidate", "review/integration-boundary"] as const;

type RecordKind = (typeof capturedKinds)[number];
type ReadGit = (args: string[]) => Promise<Buffer>;
interface ReviewBlob { path: string; kind: RecordKind; oid: string }

interface ReviewRecordCapture {
  /** Mark the end of fixture setup, before running the review steps under test. */
  markSeeded(): Promise<void>;
  /** Materialize the capture before the temporary repository is removed. */
  finish(): Promise<string | undefined>;
}

const recordPaths = capturedKinds.map(kind => {
  const template = KIND_REGISTRY[kind].ref?.path;
  if (template === undefined) throw new Error(`Missing store path for ${kind}`);
  const pattern = template.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")
    .replace("<uid>", "[^/]+").replace("<key>", "[^/]+");
  return { kind, pattern: new RegExp(`^${pattern}$`, "u") };
});

/** Start before seeding review records on the test's work-item ref. */
export async function beginReviewRecordCapture(cwd: string, testKey: string, storeRef: string): Promise<ReviewRecordCapture> {
  const output = process.env.ARC_TEST_REVIEW_CAPTURE_DIR;
  if (!output) return { markSeeded: async () => {}, finish: async () => undefined };
  if (!/^[a-z0-9][a-z0-9_-]*$/u.test(testKey)) throw new Error(`Invalid review capture key: ${testKey}`);

  const common = await resolveGitCommonDir(createExecaGitExec(), cwd);
  const separateDir = join(common, "arc", "store");
  const raw = createExecaRawGitExec(cwd);
  const readGit = (): ReadGit => {
    const location = statSync(separateDir, { throwIfNoEntry: false })?.isDirectory() ? separateDir : common;
    return async args => Buffer.from((await raw([`--git-dir=${location}`, ...args])).stdout);
  };

  const start = await tipOf(readGit(), storeRef);
  let seeded: string | null | undefined;
  return {
    async markSeeded() {
      if (seeded !== undefined) throw new Error("Review capture setup was already marked.");
      seeded = await tipOf(readGit(), storeRef);
    },
    async finish() {
      if (seeded === undefined) throw new Error("Mark review capture setup before finishing.");
      const git = readGit();
      const tip = await tipOf(git, storeRef);
      const history = tip === null ? [] : (await git(["rev-list", "--first-parent", "--reverse", tip]))
        .toString("utf8").trim().split("\n");
      const startAt = historyIndex(history, start, storeRef);
      const seededAt = historyIndex(history, seeded, storeRef);
      if (seededAt < startAt) throw new Error(`Review setup rewound ${storeRef}.`);

      await mkdir(output, { recursive: true });
      const directory = await mkdtemp(join(output, `${testKey}-`));
      await captureVersions({ git, storeRef, directory, history, startAt, seededAt });
      return directory;
    },
  };
}

async function tipOf(git: ReadGit, storeRef: string): Promise<string | null> {
  const refs = (await git(["for-each-ref", "--format=%(refname) %(objectname)", storeRef])).toString("utf8").trim().split("\n");
  return refs.find(line => line.startsWith(`${storeRef} `))?.slice(storeRef.length + 1) ?? null;
}

function historyIndex(history: readonly string[], tip: string | null, storeRef: string): number {
  if (tip === null) return -1;
  const index = history.indexOf(tip);
  if (index === -1) throw new Error(`Review capture cannot find ${tip} in ${storeRef}'s first-parent history.`);
  return index;
}

async function reviewTree(git: ReadGit, commit: string): Promise<Map<string, ReviewBlob>> {
  const tree = (await git(["ls-tree", "-r", "-z", commit, "--", "review/"])).toString("utf8");
  const blobs = new Map<string, ReviewBlob>();
  for (const entry of tree.split("\0")) {
    const tab = entry.indexOf("\t");
    const path = entry.slice(tab + 1);
    const kind = recordPaths.find(({ pattern }) => pattern.test(path))?.kind;
    if (kind === undefined) continue;
    const [, type, oid] = entry.slice(0, tab).split(" ");
    if (type !== "blob" || oid === undefined) throw new Error(`Expected a stored review blob for ${commit}:${path}.`);
    blobs.set(path, { path, kind, oid });
  }
  return blobs;
}

async function captureVersions(input: {
  git: ReadGit;
  storeRef: string;
  directory: string;
  history: readonly string[];
  startAt: number;
  seededAt: number;
}): Promise<void> {
  const { git, storeRef, directory, history, startAt, seededAt } = input;
  const manifest: string[] = [];
  const start = history[startAt];
  let previous = start === undefined ? new Map<string, ReviewBlob>() : await reviewTree(git, start);
  // One ref commit publishes all its record changes together. Tree order breaks ties within that commit.
  for (const [index, commit] of history.entries()) {
    if (index <= startAt) continue;
    const current = await reviewTree(git, commit);
    for (const { path, kind, oid } of current.values()) {
      if (previous.get(path)?.oid === oid) continue;
      const seq = manifest.length;
      const file = `${seq}.json`;
      await writeFile(join(directory, file), await git(["cat-file", "blob", oid]), { flag: "wx" });
      manifest.push(JSON.stringify({ seq, phase: index <= seededAt ? "seeded" : "written", kind, storeRef, path, file }));
    }
    previous = current;
  }
  await writeFile(join(directory, "manifest.jsonl"), manifest.map(line => `${line}\n`).join(""), { flag: "wx" });
}
