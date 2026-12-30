/** a rewrite remedy needs no push address without a personal publication answer */

import { join } from "node:path";
import { expect, it } from "vitest";
import { createRefStore } from "../../src/lib/store/index.js";
import { clearPersonalAnswer } from "../helpers/store/personal-answer.js";
import { personalRef, personalTimeout } from "../helpers/store/personal-publication.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { personal, provenance } from "../helpers/store/remote-move.js";
import { success } from "../helpers/store/suite-tools.js";

it("reports a personal rewrite without reading the push address when there is no answer", async () => {
  const h = await refSyncFixture("separate");
  const first = success(await h.b.store.write({ action: "put", reference: personal, expected: null, content: "First remote.\n", provenance }));
  if (!first.version) throw new Error("Expected the created record version");
  success(await h.b.store.push());
  const remoteTip = async () => (await h.remote("git", ["rev-parse", personalRef])).stdout.trim();
  const older = await remoteTip();
  success(await h.b.store.write({ action: "put", reference: personal, expected: first.version, content: "Second remote.\n", provenance }));
  success(await h.b.store.push());
  success(await h.a.store.pull());
  await h.remote("git", ["update-ref", personalRef, older, await remoteTip()]);
  await clearPersonalAnswer(join(h.a.root, ".git"));
  await h.a.git(["config", "remote.backing.pushurl", `${h.origin}\nextra`]);
  const addressReads: string[][] = [];
  const store = createRefStore({ ...h.a.ports, exec: (command, args, options) => {
    if (args.includes("--push") && args.includes("get-url") || args.includes("remote.backing.pushurl")) addressReads.push(args);
    return h.a.ports.exec(command, args, options);
  } });
  const { pulls } = success(await store.pull());
  expect(addressReads).toEqual([]);
  expect(pulls).toContainEqual(expect.objectContaining({ remote: "backing", status: expect.stringMatching(/^(?:noop|pulled)$/u) }));
  const rewrite = pulls.flatMap(({ notices }) => notices).find(notice => notice.kind === "history-diverged" && notice.ref === personalRef);
  expect(rewrite?.remedy.text).toContain("Take theirs");
  expect(rewrite?.remedy.text).not.toContain("Keep ours");
}, personalTimeout);
