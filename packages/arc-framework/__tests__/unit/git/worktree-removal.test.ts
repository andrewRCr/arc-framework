import { describe, expect, it } from "vitest";
import type { GitExec } from "../../../src/lib/git/exec.js";
import { describeRemovalRefusal, checkWorktreeRemoval, clearMissingWorktreeRegistrations, describeSpawnLock, removeWorktreeCheckout, releaseWorktreeCheckout, passingProjectionRemovalSlots, PROJECTION_LOCK_REASON } from "../../../src/lib/git/worktree-removal.js";

function fixture(options: { present?: boolean; lock?: string | null; status?: string; fail?: string; branch?: string } = {}) {
  let registered = true;
  let persisted = false;
  let unlocked = false;
  let head = "abc";
  let branch = options.branch ?? "topic";
  let listed = "/checkout";
  const exec: GitExec = async (_file, args) => {
    if (args[0] === "status") { if (options.fail === "status") throw Error("status unavailable"); return { stdout: options.status ?? "", stderr: "" }; }
    if (args[0] === "worktree" && args[1] === "list") return { stdout: registered ? `worktree ${listed}\0HEAD ${head}\0${branch === "" ? "detached" : `branch refs/heads/${branch}`}\0${options.lock === undefined || unlocked ? "" : `locked${options.lock === null ? "" : ` ${options.lock}`}\0`}\0` : "", stderr: "" };
    if (args[1] === "unlock") { if (options.fail === "unlock") throw Error("unlock failed"); if (options.lock === undefined) throw Error("not locked"); unlocked = true; }
    if (args[1] === "lock") unlocked = false;
    if (args[1] === "remove") { if (options.fail === "remove") throw Error("remove failed"); if (options.lock !== undefined && !unlocked) throw Error("still locked"); registered = false; }
    return { stdout: "", stderr: "" };
  };
  const slots = { ...passingProjectionRemovalSlots, persist: async () => { if (options.fail === "persist") throw Error("persist failed"); persisted = true; return { kind: "persisted" as const }; } };
  return { exec, checkoutPath: "/checkout", primaryWorktreePath: "/primary", folderExists: async () => options.present !== false, slots, commit: (on = branch) => { head = "def"; branch = on; }, moveAway: () => { listed = "/elsewhere"; }, state: () => ({ registered, persisted, unlocked }) };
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
    let lastChecks = 0;
    const result = await removeWorktreeCheckout({ ...f,
      slots: { ...f.slots, check: async () => { if (during === "the clean check") f.commit(); return { kind: "passes" }; },
        persist: async () => { if (during === "the save") f.commit(); return f.slots.persist(); } },
      beforeRetire: async () => { if (++lastChecks === 2 && during === "the caller's last check") f.commit(); } });
    expect(result).toMatchObject({ kind: "failed", step: "remove", detail: expect.stringMatching(/\/checkout moved from commit abc to def/u) });
    expect(f.state()).toMatchObject({ registered: true, unlocked: false });
  });
  it.each([
    { was: "topic", now: "", steps: "Run git branch <name> def to keep that commit, run git switch 'topic' in that checkout, then retry." },
    { was: "", now: "", steps: "Run git branch <name> def to keep that commit, run git switch --detach abc in that checkout, then retry." },
    { was: "topic", now: "topic", steps: "Branch topic holds that commit. Retry." },
    { was: "", now: "keep", steps: "Branch keep holds that commit. Run git switch --detach abc in that checkout, then retry." },
    { was: "it's", now: "", steps: `Run git branch <name> def to keep that commit, run git switch 'it'"'"'s' in that checkout, then retry.` },
  ])("names the steps that finish a removal when a checkout on '$was' gains a commit on '$now'", async ({ was, now, steps }) => {
    const f = fixture({ branch: was });
    const result = await removeWorktreeCheckout({ ...f, slots: { ...f.slots, persist: async () => { f.commit(now); return f.slots.persist(); } } });
    expect(result).toMatchObject({ kind: "failed", detail: expect.stringContaining(steps) });
  });
  it("keeps and relocks a checkout that Git stops listing at its path before removal", async () => {
    const f = fixture({ lock: PROJECTION_LOCK_REASON });
    const result = await removeWorktreeCheckout({ ...f, beforeRetire: async () => { if (f.state().unlocked) f.moveAway(); } });
    expect(result).toMatchObject({ kind: "failed", step: "remove", detail: expect.stringMatching(/no longer lists a checkout at \/checkout.*git worktree list.*retry/su) });
    expect(f.state()).toMatchObject({ registered: true, unlocked: false });
  });
  it("refuses before saving when Git lists two checkouts at one path", async () => {
    const f = fixture();
    const exec: GitExec = async (file, args, options) => { const { stdout } = await f.exec(file, args, options); return { stdout: args[1] === "list" ? stdout + stdout.replace("abc", "other") : stdout }; };
    expect(await removeWorktreeCheckout({ ...f, exec })).toMatchObject({ kind: "refused", check: { reason: "unobservable", detail: expect.stringMatching(/more than one checkout as \/checkout.*git worktree move/su) } });
    expect(f.state()).toEqual({ registered: true, persisted: false, unlocked: false });
  });
  it("keeps and relocks a missing checkout whose folder returns during the last listing", async () => {
    const f = fixture({ present: false, lock: PROJECTION_LOCK_REASON }); let present = false;
    const exec: GitExec = async (file, args, options) => { const result = await f.exec(file, args, options); if (args[1] === "list" && f.state().unlocked) present = true; return result; };
    expect(await removeWorktreeCheckout({ ...f, exec, folderExists: async () => present }))
      .toMatchObject({ kind: "failed", step: "remove", detail: expect.stringMatching(/folder has returned at \/checkout.*retry/isu) });
    expect(f.state()).toEqual({ registered: true, persisted: false, unlocked: false });
  });
  it("refuses with the listing's own error when the checkout's commit can't be read first", async () => {
    const f = fixture(); let listings = 0;
    const exec: GitExec = async (file, args, options) => { if (args[1] === "list" && ++listings === 1) throw Error("listing failed"); return f.exec(file, args, options); };
    expect(await removeWorktreeCheckout({ ...f, exec })).toMatchObject({ kind: "refused", check: { reason: "unobservable", detail: "listing failed" } });
    expect(f.state()).toEqual({ registered: true, persisted: false, unlocked: false });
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
  it("keeps a checkout whose folder returns during the last listing", async () => {
    const f = fixture({ present: false }); let present = false, listings = 0;
    const exec: GitExec = async (file, args, options) => { const result = await f.exec(file, args, options); if (args[1] === "list" && ++listings === 5) present = true; return result; };
    expect(await clearMissingWorktreeRegistrations({ ...f, exec, branch: "topic", folderExists: async () => present }))
      .toMatchObject({ kind: "refused", reason: expect.stringContaining("folder has returned") });
    expect(f.state().registered).toBe(true);
  });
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
