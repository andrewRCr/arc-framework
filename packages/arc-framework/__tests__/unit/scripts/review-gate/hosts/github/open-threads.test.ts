import { describe, expect, it } from "vitest";

import type { HostedProcessRunner } from "../../../../../../src/scripts/review-gate/hosted/gh-process.js";
import { createGhOpenThreadsPort } from "../../../../../../src/scripts/review-gate/hosts/github/open-threads.js";

const repository = "owner/repo";
const pullRequest = 42;
const url = (id: number) => `https://github.com/${repository}/pull/${pullRequest}#discussion_r${id}`;

function comment(id: number) {
  return {
    id: `PRRC_${id}`, fullDatabaseId: String(id), body: "review note", url: url(id), path: "src/a.ts",
    line: 4, originalLine: 4, commit: { oid: "a".repeat(40) },
    pullRequestReview: { id: "PRR_1" }, replyTo: null, author: { databaseId: 123 },
  };
}

function thread(id: number, isResolved: boolean, comments: ReturnType<typeof comment>[]) {
  return {
    id: `PRRT_${id}`, isResolved, comments: { nodes: comments, pageInfo: { hasNextPage: false, endCursor: null } },
  };
}

function page(nodes: ReturnType<typeof thread>[], endCursor: string | null) {
  return { data: { repository: { pullRequest: { reviewThreads: {
    nodes, pageInfo: { hasNextPage: endCursor !== null, endCursor },
  } } } } };
}

describe("GitHub open review threads", () => {
  it("reads open threads across pages and uses the first comment URL when present", async () => {
    const pages = new Map([
      [undefined, page([thread(1, false, [comment(1), comment(2)]), thread(2, true, [comment(3)])], "NEXT")],
      ["threadCursor=NEXT", page([thread(3, false, []), thread(4, false, [comment(4)])], null)],
    ]);
    const runner: HostedProcessRunner = {
      async run(args) {
        const cursor = args.find((arg) => arg.startsWith("threadCursor="));
        const response = pages.get(cursor);
        if (response === undefined) throw new Error("Unknown review thread page.");
        return { stdout: JSON.stringify(response), stderr: "" };
      },
    };

    await expect(createGhOpenThreadsPort(runner).readOpen(repository, pullRequest, new AbortController().signal))
      .resolves.toEqual([{ url: url(1) }, { url: null }, { url: url(4) }]);
  });

  it("sends a repository named like a number as text", async () => {
    const asked: (readonly string[])[] = [];
    const runner: HostedProcessRunner = { run: async (args) => {
      asked.push(args);
      return { stdout: JSON.stringify(page([], null)), stderr: "" };
    } };
    await createGhOpenThreadsPort(runner).readOpen("404/2048", pullRequest, new AbortController().signal);
    // gh reads a number, a boolean or null out of a value that `-F` passes
    const sentAsText = asked[0]?.filter((_, index, args) => args[index - 1] === "--raw-field");
    expect(sentAsText).toEqual(expect.arrayContaining(["owner=404", "repo=2048"]));
  });

  it("reports pagination failure instead of returning a partial list of threads", async () => {
    const runner: HostedProcessRunner = {
      async run() {
        return { stdout: JSON.stringify(page([thread(1, false, [comment(1)])], "REPEATED")), stderr: "" };
      },
    };

    await expect(createGhOpenThreadsPort(runner).readOpen(repository, pullRequest, new AbortController().signal))
      .rejects.toThrow("repeated pagination cursor");
  });
});
