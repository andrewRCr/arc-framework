/** GitHub review threads that still need resolution */

import { z } from "zod";

import type { OpenThreadsPort } from "../../host-hold.js";
import { readGhReviewThreadPages, type HostedProcessRunner } from "../../hosted/gh-process.js";

const ThreadListSchema = z.array(z.discriminatedUnion("isResolved", [
  z.object({ isResolved: z.literal(true) }),
  z.object({
    isResolved: z.literal(false),
    comments: z.object({ nodes: z.array(z.object({ url: z.string().min(1) })) }),
  }),
]));

/** create the port for reading open review threads on a GitHub pull request */
export function createGhOpenThreadsPort(runner: HostedProcessRunner): OpenThreadsPort {
  return {
    async readOpen(repository, pullRequest, signal) {
      const nodes = await readGhReviewThreadPages(runner, { repository, pullRequest }, { signal });
      const threads = ThreadListSchema.safeParse(nodes);
      if (!threads.success) throw new Error("GitHub returned incomplete review thread data.");
      return threads.data.flatMap((thread) =>
        thread.isResolved ? [] : [{ url: thread.comments.nodes[0]?.url ?? null }]);
    },
  };
}
