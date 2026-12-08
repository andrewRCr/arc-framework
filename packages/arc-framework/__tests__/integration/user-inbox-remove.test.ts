/** Integration coverage for lock-serialized mutations of the in-repo personal inbox. */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { readFile, writeFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  runUserInboxMutation,
  unmarkCurrentInboxEntry,
  withLockedUserInbox,
  type UserIOContext,
} from "../../src/commands/user.js";
import { acquireAdvisoryLock, releaseAdvisoryLock } from "../../src/lib/advisory-lock.js";
import { contentDigest } from "../../src/lib/canonical/content-digest.js";
import { inboxEntrySourceDigest } from "../../src/lib/user-sync/inbox-writer.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { scriptGitExec } from "../helpers/git-exec-fake.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";

// The USER-INBOX.md file and its execute-bound marks are the in-repo implementation's personal inbox.
useInRepoStoreForEach();

const IDENTITY = "tester";

const INBOX = `# User Inbox

## Errand

> _Single-step captures._

### \`[ ]\` **Fix the flaky log assertion**

- _Observation:_ the errand target.

### \`[ ]\` **Keep me**

- _Observation:_ unrelated capture.
`;

const MARKED_INBOX = INBOX.replace(
  "### `[ ]` **Keep me**",
  "### `[ ]` **Keep me**\n\n- _Disposition:_ `execute-bound`",
);

let cwd: string;
let inboxPath: string;

function io(exec: GitExec = scriptGitExec([
  { match: ["rev-parse", "--git-common-dir"],
    responses: [{ stdout: join(cwd, ".git") + "\n", stderr: "" }] },
]).exec): UserIOContext {
  return {
    exec,
    readFile: (path) => readFile(path, "utf-8"),
    writeFile: (path, content) => writeFile(path, content, "utf-8"),
    mkdir: (path, opts) => mkdir(path, opts).then(() => undefined),
    readDir: async () => [],
    writeNote: async () => undefined,
    readNote: async () => null,
  };
}

beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), "arc-inbox-remove-"));
  const userDir = join(cwd, ".arc", "user", IDENTITY);
  await mkdir(userDir, { recursive: true });
  inboxPath = join(userDir, "USER-INBOX.md");
  await writeFile(inboxPath, INBOX, "utf-8");
});

afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});

describe("runUserInboxMutation", () => {
  it("preserves replacement and release failures, leaves the preimage intact, and permits retry", async () => {
    await writeFile(inboxPath, MARKED_INBOX, "utf8");
    const operation = new Error("atomic inbox replacement failed");
    const release = new Error("inbox lock release reported a failure");
    const mutation = {
      kind: "unmark" as const, title: "Keep me", sourceDigest: inboxEntrySourceDigest(INBOX, "Keep me"),
    };
    const options = { cwd, io: io(), identity: IDENTITY, mutations: [mutation] };
    let lockPath: string | undefined;
    const failure = await runUserInboxMutation(options, {
      acquireLock: async (path) => {
        const handle = await acquireAdvisoryLock(path, { token: "inbox-failure-owner" });
        lockPath = handle.path;
        return handle;
      },
      atomicReplace: async () => {
        if (lockPath === undefined) throw new Error("expected the injected acquisition");
        expect(JSON.parse(await readFile(lockPath, "utf8"))).toMatchObject({ token: "inbox-failure-owner" });
        throw operation;
      },
      releaseLock: async (handle) => { await releaseAdvisoryLock(handle); throw release; },
    }).then(() => undefined, (error: unknown) => error);

    expect(failure).toBeInstanceOf(AggregateError);
    expect(failure).toMatchObject({ errors: [operation, release], message: operation.message, cause: operation });
    expect(await readFile(inboxPath, "utf8")).toBe(MARKED_INBOX);
    await expect(runUserInboxMutation(options)).resolves.toMatchObject({ changed: true });
    expect(await readFile(inboxPath, "utf8")).toBe(INBOX);
  });

  it("digests an exact locked post-image without interpreting its contents", async () => {
    const malformed = "# User Inbox\n\n## Errand\n\n### malformed managed entry\n";
    await writeFile(inboxPath, malformed, "utf-8");

    const transaction = await withLockedUserInbox(
      { cwd, io: io(), identity: IDENTITY },
      ({ content }) => ({ result: content }),
    );

    expect(transaction.result).toBe(malformed);
    expect(transaction.postImage).toEqual({
      state: "present",
      content: malformed,
      digest: contentDigest(Buffer.from(malformed, "utf8")),
    });
  });

  it("leaves the preimage intact when atomic replacement fails and releases the lock for retry", async () => {
    await writeFile(inboxPath, MARKED_INBOX, "utf8");
    const mutation = {
      kind: "unmark" as const,
      title: "Keep me",
      sourceDigest: inboxEntrySourceDigest(INBOX, "Keep me"),
    };

    await expect(runUserInboxMutation(
      { cwd, io: io(), identity: IDENTITY, mutations: [mutation] },
      { atomicReplace: async () => { throw new Error("replacement failed"); } },
    )).rejects.toThrow("replacement failed");
    expect(await readFile(inboxPath, "utf-8")).toBe(MARKED_INBOX);

    const retry = await runUserInboxMutation({ cwd, io: io(), identity: IDENTITY, mutations: [mutation] });
    expect(retry.changed).toBe(true);
    expect(await readFile(inboxPath, "utf-8")).toBe(INBOX);
  });

  it("clears only the execute-bound flag and keeps the capture", async () => {
    await writeFile(inboxPath, MARKED_INBOX, "utf8");
    const title = "Keep me";

    const cleared = await unmarkCurrentInboxEntry({
      cwd,
      io: io(),
      identity: IDENTITY,
      title,
    });
    expect(cleared.changed).toBe(true);
    expect(await readFile(inboxPath, "utf-8")).toBe(INBOX);

    await expect(unmarkCurrentInboxEntry({
      cwd,
      io: io(),
      identity: IDENTITY,
      title,
    })).resolves.toMatchObject({ changed: false });
  });
});
