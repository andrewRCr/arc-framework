/** a session starts over an Errand whose grant only a newer build can read */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { runHandlerAt } from "../helpers/handler.js";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";
import { configureEngineCheckout } from "../helpers/store/projection/engine-fixture.js";
import { errandRecord, newerBuild, newerGrant, put, sharedErrand } from "../helpers/store/shared-errand.js";

// two session starts through the whole command tree, each of which imports it anew
const TWO_STARTS_MS = 90_000;

it("starts and finds the Errand, also once the Errand has changed", async () => {
  const { h, primary, grant, share } = await sharedErrand(), newer = newerBuild(h.a);
  await put(newer, grant, newerGrant(3));
  await share();
  await configureEngineCheckout(h.cloneB);
  await mkdir(join(h.cloneB, ".arc/system"), { recursive: true });
  await writeFile(join(h.cloneB, ".arc/system/arc-config.yml"), "branch.base: main\nbranch.protection: full\n");
  await h.b.exec("git", ["add", "."]);
  await h.b.exec("git", ["commit", "-m", "Configure the project"]);
  for (const intent of ["Sort each import.", "Sort every import."]) {
    await put(newer, primary, errandRecord(intent), { kind: "active" });
    await share();
    const started = await runHandlerAt(h.cloneB, () => dispatchRegisteredCli(["--no-input", "status", "--session-init", "--json"]));
    expect(started.exitCode, started.stderr).toBe(0);
    expect(JSON.parse(started.stdout)).toMatchObject({ mode: "session-init",
      derivedLocusState: { value: { identityDiscovery: { errands: { identities: [{ key: "tidy-imports" }] } } } } });
  }
}, TWO_STARTS_MS);
