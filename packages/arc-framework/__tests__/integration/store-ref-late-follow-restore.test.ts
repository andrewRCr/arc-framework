/** The late-follow template restores a self-contained native working copy. */
import { readdir, readFile, readlink, realpath, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { makeGitProcessError } from "../helpers/git-exec-fake.js";
import { lateFollowFixture, prepareLateFollowFixture } from "../helpers/store/follow.js";
import { invokeStoreMigrate } from "../helpers/store/migrate-command.js";
import { invokeStoreRemote } from "../helpers/store/remote-command.js";
import { personal, provenance } from "../helpers/store/remote-move.js";
import { success } from "../helpers/store/suite-tools.js";
import { makeTempRoot, removeGitBackedDir } from "../helpers/temp-repo.js";
import { timeLimit } from "../helpers/time-limit.js";

let temp: string;
let templateRoots: string[];
let restore: Awaited<ReturnType<typeof prepareLateFollowFixture>>;

beforeAll(async () => {
  temp = await makeTempRoot("arc-late-follow-restore-");
  for (const name of ["TMPDIR", "TEMP", "TMP"]) vi.stubEnv(name, temp);
  try {
    restore = await prepareLateFollowFixture();
    templateRoots = (await readdir(temp)).map(name => join(temp, name));
    expect(templateRoots).toHaveLength(2);
  } finally {
    vi.unstubAllEnvs();
  }
}, timeLimit("derived65685ms"));

afterAll(async () => {
  if (temp !== undefined) await removeGitBackedDir(temp);
});

it("restores the exact pointer and migration target with local remotes and store state", async () => {
  const h = await restore();
  const root = dirname(h.a.root);
  const destination = join(root, "cloneA", "destination.git");
  expect(h.follower.config).toBe(join(root, "cloneB", ".arc", "system", "arc-config.yml"));
  expect(h.destinationDirectory).toBe(destination);
  expect(h.to).toBe(h.destinationDirectory);
  expect(await h.follower.ports.backingRepository()).toBe(h.to);
  expect(await readFile(h.follower.config, "utf8")).toBe(h.follower.pointer);

  const origin = join(root, "origin");
  expect(h.origin).toBe(origin);
  for (const checkout of [h.a, h.b]) {
    expect(resolve((await checkout.exec("git", ["remote", "get-url", "origin"])).stdout)).toBe(origin);
  }
  expect(await h.ports.backingRepository()).toBe(h.to);
  expect((await h.a.git(["remote", "get-url", "--push", "backing"])).stdout).toBe(h.destinationDirectory);
  expect(success(await h.store.read({ reference: personal })).content).toBe("Shared state.\n");
  expect(success(await h.follower.store.read({ reference: h.follower.unpublished })).content).toBe("Unpublished follower data.\n");
  const remotes = (await invokeStoreRemote(["--json"], { cwd: h.a.root, ports: h.ports })).result;
  expect(remotes).toMatchObject({ status: "ok", result: { remotes: expect.arrayContaining([
    expect.objectContaining({ name: "backing", role: "push", url: destination }),
  ]) } });
  const moved = await invokeStoreMigrate(["--leave-source", "--to", h.to], h.follower.ports);
  expect(moved.status, JSON.stringify(moved)).toBe("ok");
});

it("leaves no reference to either template anywhere in the copy", async () => {
  const h = await restore();
  const templates = await Promise.all(templateRoots.map(async root =>
    [root, await realpath(root)].flatMap(path => [path, path.replaceAll("\\", "/"), path.replaceAll("\\", "\\\\").replaceAll('"', '\\"')])));
  const needles = [...new Set(templates.flat())].map(form => Buffer.from(form));
  expect(await templateReferences(dirname(h.origin), needles)).toEqual([]);
});

async function templateReferences(root: string, needles: Buffer[]): Promise<string[]> {
  const references: string[] = [];
  const directories = [root];
  for (let directory = directories.pop(); directory !== undefined; directory = directories.pop()) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) directories.push(path);
      if (entry.isFile() || entry.isSymbolicLink()) {
        const content = entry.isFile() ? await readFile(path) : Buffer.from(await readlink(path));
        if (needles.some(needle => content.includes(needle))) references.push(path);
      }
    }
  }
  return references;
}

it("restores independent refs, pointer files, and clocks from the same checkpoint", async () => {
  const first = await restore();
  const checkpoint = first.b.carry();
  expect(first.follower.ports.clock().getTime()).toBe(checkpoint.clock + 1);
  const record = success(await first.follower.store.read({ reference: first.follower.unpublished }));
  success(await first.follower.store.write({
    action: "put", reference: record.reference, expected: record.version, content: "A change in the first copy.\n", provenance,
  }));
  await writeFile(first.follower.config, "");
  expect(first.b.carry().clock).toBeGreaterThan(checkpoint.clock);

  const second = await restore();
  expect(second.origin).not.toBe(first.origin);
  expect(second.b.carry()).toEqual(checkpoint);
  expect(await second.follower.ports.actor(SlugSchema.parse("andrew"))).toBe(checkpoint.actor);
  expect(await second.follower.ports.backingRepository()).toBe(second.to);
  expect(success(await second.follower.store.read({ reference: second.follower.unpublished })).content).toBe(record.content);
  expect(success(await first.follower.store.read({ reference: first.follower.unpublished })).content).toBe("A change in the first copy.\n");
});

it("restores without starting Git", async () => {
  const trace = join(temp, "restore-trace.json");
  await writeFile(trace, "");
  vi.stubEnv("GIT_TRACE2_EVENT", trace);
  try {
    const h = await restore();
    expect(await readFile(trace, "utf8")).toBe("");
    await h.a.exec("git", ["--version"]);
    expect(await readFile(trace, "utf8")).toContain('"event":"start"');
  } finally {
    vi.unstubAllEnvs();
  }
});

const lateRef = "refs/arc/user/beth/personal";

it("can land the saved late publication in the copy", async () => {
  const h = await restore();
  const landed = await h.remote("git", ["rev-parse", "--verify", lateRef]);
  await h.remote("git", ["update-ref", "-d", lateRef]);
  await h.landLate();
  expect((await h.remote("git", ["rev-parse", "--verify", lateRef])).stdout).toBe(landed.stdout);
  expect((await h.remote("git", ["grep", "-F", "Prepared late publication.", lateRef])).stdout).toContain("Prepared late publication.");
});

const pushFixtureSetupTimeout = timeLimit("derived65685ms");

describe.each(["restored", "fresh"] as const)("unlanded destination push on a %s copy", fixture => {
  let h: Awaited<ReturnType<typeof lateFollowFixture>>;

  beforeEach(async () => {
    h = await (fixture === "restored" ? restore() : lateFollowFixture());
  }, pushFixtureSetupTimeout);

  it("refuses and retries the push", () => expectUnlandedPushRetry(h));
});

async function expectUnlandedPushRetry(h: Awaited<ReturnType<typeof lateFollowFixture>>): Promise<void> {
  const { ports, root } = h.follower;
  const pending = "refs/arc/tmp/migrate/pending-copy/";
  const destinationRefs = async () => (await h.a.exec("git", [
    `--git-dir=${h.destinationDirectory}`, "for-each-ref", "--format=%(refname) %(objectname)", "refs/arc/",
  ])).stdout;
  const before = await destinationRefs();
  let intercepted = false;
  const refused = await invokeStoreRemote(["backing", "push", "--json"], { cwd: root, ports: {
    ...ports,
    exec: async (command, args, options) => {
      if (args.includes("push") && args.includes(h.destinationDirectory)) {
        intercepted = true;
        throw makeGitProcessError({ command, args, timedOut: true, stderr: "No send before timeout." });
      }
      return ports.exec(command, args, options);
    },
  } });
  expect(intercepted).toBe(true);
  expect(refused.result).toMatchObject({ status: "refused" });
  expect(await destinationRefs()).toBe(before);
  const journal = async () => (await h.follower.exec("git", ["for-each-ref", "--format=%(refname)", pending])).stdout;
  expect(await journal()).toContain(pending + "record");

  const retried = await invokeStoreRemote(["backing", "push", "--json"], { cwd: root, ports });
  expect(retried.result).toMatchObject({ status: "ok" });
  expect(await journal()).toBe("");
  expect(await destinationRefs()).toContain(lateRef);
}
