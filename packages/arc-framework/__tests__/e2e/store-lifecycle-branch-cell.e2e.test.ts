/** The meta's Branch cell names the work branch through store-backed activation, rename and archive. */
import { expect, it } from "vitest";

import { lifecycleRepository, LIFECYCLE_TIMEOUT_MS, readLifecycleMeta } from "../helpers/store-lifecycle-fixture.js";
import { git } from "./helpers.js";
import { parseMetaRecord } from "../../src/lib/active/meta-reader.js";

it("writes the activated branch, keeps it on deactivation, follows a rename and clears at archive", async () => {
  const h = await lifecycleRepository({ protection: "full", remote: true });
  const checkout = h.checkoutPath("example");
  const started = await h.run(["start", "example", "--new", "--yes"]);
  expect(started.exitCode, started.output).toBe(0);
  const branch = async (name: string) => parseMetaRecord((await readLifecycleMeta(h.repo, name)).content).branch;
  expect(await branch("example")).toBeNull();

  const activated = await h.run(["activate", "example", "--type", "feat", "--action", "Continue the work"], checkout);
  expect(activated.exitCode, activated.output).toBe(0);
  expect(await branch("example")).toBe("feat/example");

  const deactivated = await h.run(["deactivate", "example"], checkout);
  expect(deactivated.exitCode, deactivated.output).toBe(0);
  expect(await branch("example")).toBe("feat/example");

  const reactivated = await h.run(["activate", "example", "--type", "feat", "--action", "Continue the work"], checkout);
  expect(reactivated.exitCode, reactivated.output).toBe(0);
  const renamed = await h.run(["rename", "example", "renamed"], checkout);
  expect(renamed.exitCode, renamed.output).toBe(0);
  expect(await branch("renamed")).toBe("feat/renamed");

  const worktrees = (await git(h.repo, ["worktree", "list", "--porcelain"])).split(/\r?\n\r?\n/u);
  const held = worktrees.find(entry => entry.includes("branch refs/heads/feat/renamed"))?.match(/^worktree (.+)$/mu)?.[1];
  expect(held, worktrees.join("\n\n")).toBeDefined();
  const archived = await h.run(["archive", "renamed", "--pr-url", "https://github.com/owner/repo/pull/1", "--yes"], held);
  expect(archived.exitCode, archived.output).toBe(0);
  expect(await branch("renamed")).toBeNull();
}, LIFECYCLE_TIMEOUT_MS);
