/** A forced fetch of ARC's state is reported by every command, stops what would write over it, and is undone or accepted by hand. */
import { chmod, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { git, runArcWithStdin } from "./helpers.js";
import { lifecycleRepository, LIFECYCLE_TIMEOUT_MS } from "../helpers/store-lifecycle-fixture.js";

// each case runs over a dozen commands, and starting a process takes many times longer on Windows
const CASE_TIMEOUT_MS = process.platform === "win32" ? 600_000 : LIFECYCLE_TIMEOUT_MS;
type Run = { exitCode: number; stdout: string; stderr: string };

/** Two started design units, one handed off twice since its last sync, whose unpublished saves a forced fetch then drops. */
async function rolledBackCheckout() {
  const h = await lifecycleRepository({ remote: true });
  for (const name of ["design", "other"]) expect((await h.run(["start", name, "--new"])).exitCode).toBe(0);
  const checkout = h.checkoutPath("design"), other = h.checkoutPath("other");
  const handoff = (text: string, at = checkout): Promise<Run> => runArcWithStdin(["handoff", "write", "-"], at,
    JSON.stringify({ schemaVersion: 1, sessionType: "planning", sessionContext: text, nextAction: text }));
  expect((await handoff("published")).exitCode).toBe(0);
  expect((await h.run(["sync"], checkout)).exitCode).toBe(0);
  for (const text of ["unpublished one", "unpublished two"]) {
    const written = await handoff(text);
    expect(written).toMatchObject({ exitCode: 0, stderr: "" });
  }
  await git(checkout, ["fetch", "origin", "+refs/arc/*:refs/arc/*"]);
  const meta = (await h.run(["view", "meta", "--for", "design", "--path"], checkout)).stdout.trim();
  return { ...h, checkout, other, handoff, meta };
}

async function edit(path: string, text: string): Promise<void> {
  const next = `${(await readFile(path, "utf8")).trimEnd()}\n\n${text}\n`;
  await writeFile(`${path}.tmp`, next);
  await chmod(path, 0o600);
  await rename(`${path}.tmp`, path);
}

/** Run every command a report prints under one heading. */
async function follow(checkout: string, report: string, heading: string): Promise<void> {
  const lines = report.slice(report.indexOf(heading)).split("\n").slice(1);
  for (const line of lines.slice(0, lines.findIndex((each) => !each.startsWith("git ")))) await git(checkout, line.split(" ").slice(1));
}

const report = /\(design\) went back outside ARC from \w+ to \w+, which lacks 2 saves\./u;

it("warns on reads, stops saves, syncs and writes of the record, and stores a pending edit once the saves are restored", async () => {
  const h = await rolledBackCheckout();
  await edit(h.meta, "An edit made after the fetch.");
  const status = await h.run(["status", "design"], h.checkout);
  expect(status.exitCode).toBe(0);
  expect(status.stderr).toMatch(report);
  const tips = (): Promise<string> => git(h.checkout, ["for-each-ref", "refs/arc/work/"]);
  const rolledBack = await tips();
  for (const [name, stopped] of [["save", await h.run(["save"], h.checkout)], ["handoff", await h.handoff("on top")]] as const) {
    expect(stopped.exitCode, name).not.toBe(0);
    expect(stopped.stdout + stopped.stderr, name).toMatch(report);
  }
  // a sync still exchanges every other record
  expect(await h.run(["sync"], h.checkout)).toMatchObject({ exitCode: 0, stderr: expect.stringMatching(report) as string });
  expect(await tips()).toBe(rolledBack);
  expect(await h.handoff("another record", h.other)).toMatchObject({ exitCode: 0, stderr: expect.stringMatching(report) as string });
  expect(await readFile(h.meta, "utf8")).toContain("An edit made after the fetch.");

  await follow(h.checkout, status.stderr, "Restore the lost saves:");
  expect(await h.run(["save"], h.checkout)).toMatchObject({ exitCode: 0, stderr: "" });
  const stored = await h.run(["view", "meta", "--for", "design"], h.other);
  expect(stored).toMatchObject({ exitCode: 0, stderr: "" });
  for (const text of ["unpublished two", "An edit made after the fetch."]) expect(stored.stdout).toContain(text);
  expect(await h.run(["sync"], h.checkout)).toMatchObject({ exitCode: 0 });
  expect(await git(h.origin, ["for-each-ref", "refs/arc-lost/", "refs/arc-kept/"])).toBe("");
}, CASE_TIMEOUT_MS);

it("goes on from the older version once the lost saves are set aside, leaving a pending edit in its file", async () => {
  const h = await rolledBackCheckout();
  await edit(h.meta, "An edit made after the fetch.");
  const status = await h.run(["status", "design"], h.checkout);
  await follow(h.checkout, status.stderr, "Or keep what is there now");
  expect(await h.run(["save"], h.other)).toMatchObject({ exitCode: 0, stderr: "" });
  // the edit started from a version the record no longer holds, so it waits in its file with its way out
  expect(await h.run(["save"], h.checkout)).toMatchObject({ exitCode: 0, stderr: expect.stringContaining("Copy the edit elsewhere, delete the file, run arc sync") as string });
  expect(await readFile(h.meta, "utf8")).toContain("An edit made after the fetch.");
  await rm(h.meta);
  expect(await h.run(["sync"], h.checkout)).toMatchObject({ exitCode: 0, stderr: "" });
  expect(await readFile(h.meta, "utf8")).toContain("**Next Action:** published");
  expect(await h.handoff("after")).toMatchObject({ exitCode: 0, stderr: "" });
}, CASE_TIMEOUT_MS);

it("removes a deleted record's file once the deletion is accepted, but never an unsaved edit", async () => {
  const h = await lifecycleRepository({ remote: true });
  expect((await h.run(["start", "design", "--new"])).exitCode).toBe(0);
  const checkout = h.checkoutPath("design"), file = (name: string): string => join(checkout, ".arc", "user", "test-user", name);
  expect((await h.run(["status"], checkout)).exitCode).toBe(0);
  await edit(file("WORKING-MEMORY.md"), "An edit nobody has saved.");
  await git(checkout, ["update-ref", "-d", "refs/arc/user/test-user/personal"]);
  const status = await h.run(["status"], checkout);
  expect(status.stderr).toMatch(/was deleted outside ARC at/u);
  await expect(readFile(file("INBOX.USER.md"), "utf8")).resolves.toContain("# User Inbox");
  await follow(checkout, status.stderr, "Or keep what is there now");
  expect((await h.run(["status"], checkout)).exitCode).toBe(0);
  await expect(readFile(file("INBOX.USER.md"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  expect(await readFile(file("WORKING-MEMORY.md"), "utf8")).toContain("An edit nobody has saved.");
}, CASE_TIMEOUT_MS);
