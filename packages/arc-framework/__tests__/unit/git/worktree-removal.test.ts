import { describe, expect, it } from "vitest";
import type { GitExec } from "../../../src/lib/git/exec.js";
import { describeRemovalRefusal, checkWorktreeRemoval, clearMissingWorktreeRegistrations, describeSpawnLock, removeWorktreeCheckout, releaseWorktreeCheckout, passingProjectionRemovalSlots, PROJECTION_LOCK_REASON } from "../../../src/lib/git/worktree-removal.js";

function fixture(options: { present?: boolean; lock?: string | null; status?: string; fail?: string } = {}) {
  let registered = true;
  let persisted = false;
  let unlocked = false;
  let head = "abc";
  const exec: GitExec = async (_file, args) => {
    if (args[0] === "status") { if (options.fail === "status") throw Error("status unavailable"); return { stdout: options.status ?? "", stderr: "" }; }
    if (args[0] === "worktree" && args[1] === "list") return { stdout: registered ? `worktree /checkout\0HEAD ${head}\0branch refs/heads/topic\0${options.lock === undefined || unlocked ? "" : `locked${options.lock === null ? "" : ` ${options.lock}`}\0`}\0` : "", stderr: "" };
    if (args[1] === "unlock") { if (options.fail === "unlock") throw Error("unlock failed"); if (options.lock === undefined) throw Error("not locked"); unlocked = true; }
    if (args[1] === "lock") unlocked = false;
    if (args[1] === "remove") { if (options.fail === "remove") throw Error("remove failed"); if (options.lock !== undefined && !unlocked) throw Error("still locked"); registered = false; }
    return { stdout: "", stderr: "" };
  };
  const slots = { ...passingProjectionRemovalSlots, persist: async () => { if (options.fail === "persist") throw Error("persist failed"); persisted = true; return { kind: "persisted" as const }; } };
  return { exec, checkoutPath: "/checkout", primaryWorktreePath: "/primary", folderExists: async () => options.present !== false, slots, commit: () => { head = "def"; }, state: () => ({ registered, persisted, unlocked }) };
}

describe("checkout removal authorization", () => {
  it("permits clean checkouts and reports every dirty path including quoted names", async () => {
    expect(await checkWorktreeRemoval({ ...fixture(), disposition: "remove" })).toEqual({ kind: "removable" });
    expect(await checkWorktreeRemoval({ ...fixture({ status: ' M tracked\n?? "tab\\tfile"\nR  old -> new\n' }), disposition: "remove" })).toEqual({ kind: "refused", reason: "dirty", paths: ["tracked", "tab\tfile", "old", "new"] });
  });
  it("reports failed status as unobservable", async () => {
    expect(await checkWorktreeRemoval({ ...fixture({ fail: "status" }), disposition: "remove" })).toMatchObject({ kind: "refused", reason: "unobservable", detail: "status unavailable" });
  });
  it.each([true, false])("reports another owner's lock with folder fact %s", async (present) => {
    expect(await checkWorktreeRemoval({ ...fixture({ present, lock: "owner" }), disposition: "remove" })).toEqual({ kind: "refused", reason: "locked", path: "/checkout", lockReason: "owner", folderPresent: present });
  });
  it("treats a bare Git lock as owned by its operator", async () => {
    expect(await checkWorktreeRemoval({ ...fixture({ lock: null }), disposition: "remove" })).toEqual({ kind: "refused", reason: "locked", path: "/checkout", lockReason: null, folderPresent: true });
  });
  it("quotes spaces and apostrophes in a locked checkout repair", () => {
    const path = "/checkout/owner's topic";
    expect(describeRemovalRefusal({ kind: "refused", reason: "locked", path, lockReason: "operator", folderPresent: true })).toBe(
      `worktree is locked (operator): ${path}; its owner may run git worktree unlock '/checkout/owner'"'"'s topic'`,
    );
  });
  it("reports missing folders and accepts projection locks", async () => {
    expect(await checkWorktreeRemoval({ ...fixture({ present: false }), disposition: "remove" })).toEqual({ kind: "missing" });
    expect(await checkWorktreeRemoval({ ...fixture({ lock: PROJECTION_LOCK_REASON }), disposition: "remove" })).toEqual({ kind: "removable" });
  });
  it("does not ask the projection to observe a folder that is gone", async () => {
    expect(await checkWorktreeRemoval({ ...fixture({ present: false }), disposition: "remove", check: async () => { throw Error("projection cannot read missing folder"); } })).toEqual({ kind: "missing" });
  });
  it.each(["remove", "release"] as const)("preserves projection refusals and uncertainty for %s", async (disposition) => {
    expect(await checkWorktreeRemoval({ ...fixture(), disposition, check: async () => ({ kind: "would-refuse", remedy: { text: "repair" } }) })).toEqual({ kind: "refused", reason: "persist-would-refuse", remedy: { text: "repair" } });
    expect(await checkWorktreeRemoval({ ...fixture(), disposition, check: async () => ({ kind: "unobservable", detail: "store unreadable" }) })).toEqual({ kind: "refused", reason: "unobservable", detail: "store unreadable" });
  });
  it("release ignores dirty paths and Git locks, and keeps checkout unchanged", async () => {
    const f = fixture({ status: " M dirty\n", lock: "owner" });
    expect(await releaseWorktreeCheckout(f)).toEqual({ kind: "released" });
    expect(f.state()).toEqual({ registered: true, persisted: false, unlocked: false });
  });
  it("refusing release hooks stop before marker removal can proceed", async () => {
    expect(await releaseWorktreeCheckout({ ...fixture(), slots: { ...passingProjectionRemovalSlots, release: async () => ({ kind: "refused", remedy: { text: "repair" } }) } })).toMatchObject({ kind: "refused", check: { reason: "persist-would-refuse" } });
  });
});

describe("physical removal", () => {
  it("preserves a literal path in a failed relock's repair command", async () => {
    const checkoutPath = "/tmp/alice's checkout";
    const exec: GitExec = async (_command, args) => {
      if (args[1] === "list") return { stdout: `worktree ${checkoutPath}\0HEAD abc\0branch refs/heads/topic\0locked ${PROJECTION_LOCK_REASON}\0\0` };
      if (args[1] === "remove" || args[1] === "lock") throw new Error("permission denied");
      return { stdout: "" };
    };
    const result = await removeWorktreeCheckout({ exec, checkoutPath, primaryWorktreePath: "/tmp", folderExists: async () => true });
    expect(result).toMatchObject({ kind: "failed", detail: expect.stringContaining("'/tmp/alice'\"'\"'s checkout'") });
  });
  it("persists and removes a clean checkout", async () => {
    const f = fixture(); expect(await removeWorktreeCheckout(f)).toEqual({ kind: "removed" }); expect(f.state()).toEqual({ registered: false, persisted: true, unlocked: false });
  });
  it("refuses before writes", async () => {
    const f = fixture({ status: " M dirty\n" }); expect(await removeWorktreeCheckout(f)).toMatchObject({ kind: "refused", check: { reason: "dirty" } }); expect(f.state()).toEqual({ registered: true, persisted: false, unlocked: false });
  });
  it.each([true, false])("unlocks only projection locks, with folder present %s", async (present) => {
    const f = fixture({ present, lock: PROJECTION_LOCK_REASON }); expect(await removeWorktreeCheckout(f)).toEqual({ kind: present ? "removed" : "pruned" }); expect(f.state()).toEqual({ registered: false, persisted: present, unlocked: true });
  });
  it.each(["persist", "unlock", "remove"])("reports a failure at %s", async (fail) => {
    expect(await removeWorktreeCheckout(fixture({ fail, lock: PROJECTION_LOCK_REASON }))).toMatchObject({ kind: "failed", step: fail });
  });
  it.each(["the clean check", "the save", "the caller's last check"] as const)("keeps and relocks a checkout whose commit changes during %s", async (during) => {
    const f = fixture({ lock: PROJECTION_LOCK_REASON });
    const result = await removeWorktreeCheckout({ ...f,
      slots: { ...f.slots, check: async () => { if (during === "the clean check") f.commit(); return { kind: "passes" }; },
        persist: async () => { if (during === "the save") f.commit(); return f.slots.persist(); } },
      beforeRetire: async () => { if (during === "the caller's last check") f.commit(); } });
    expect(result).toMatchObject({ kind: "failed", step: "remove", detail: expect.stringMatching(/\/checkout.*moved to commit def.*git switch -c <name>.*retry/su) });
    expect(f.state()).toMatchObject({ registered: true, unlocked: false });
  });
});

describe("spawn lock recovery commands", () => {
  it("quotes a literal checkout path when the spawn lock fails", () => {
    expect(describeSpawnLock("/tmp/alice's checkout", { kind: "failed", detail: "permission denied" }))
      .toContain("'/tmp/alice'\"'\"'s checkout'");
  });

  it("quotes a literal checkout path when another tool owns its lock", () => {
    expect(describeSpawnLock("/tmp/alice's checkout", { kind: "kept", lockReason: "owner" }))
      .toContain("git worktree unlock '/tmp/alice'\"'\"'s checkout'");
  });
});

describe("stale registration clearing", () => {
  it("keeps a checkout whose folder returns before stale removal", async () => {
    const f = fixture({ present: false }); let probes = 0;
    const result = await clearMissingWorktreeRegistrations({ ...f, branch: "topic", folderExists: async () => ++probes >= 3 });
    expect(result).toMatchObject({ kind: "refused", reason: expect.stringContaining("folder has returned") });
    expect(f.state()).toEqual({ registered: true, persisted: false, unlocked: false });
  });
  it("clears only a missing matching registration and respects foreign locks", async () => {
    const f = fixture({ present: false });
    expect(await clearMissingWorktreeRegistrations({ ...f, branch: "topic" })).toEqual({ kind: "clear", prunedPaths: ["/checkout"] });
    expect(f.state().registered).toBe(false);
    const locked = fixture({ present: false, lock: "operator" });
    expect(await clearMissingWorktreeRegistrations({ ...locked, branch: "topic" })).toMatchObject({ kind: "refused", reason: expect.stringContaining("git worktree unlock '/checkout'") });
    expect(locked.state().registered).toBe(true);
  });
});
