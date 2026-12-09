/** The synchronization adapter projects one selected Store's results without losing partial evidence. */
import { expect, it } from "vitest";
import { bindStoreSyncPort } from "../../../../src/lib/store/operational-sync.js";
import { PullResultSchema } from "../../../../src/lib/store/sync.js";
import { createReferenceFixture } from "../../../helpers/store/reference-fixture.js";
import { readStateHistory } from "../../../../src/lib/handoff/state-history.js";
import { HistoryRefSchema, StoreRefusalSchema } from "../../../../src/lib/store/refusal.js";

const remedy = { text: "Repair the remote and retry.", argv: ["arc", "store", "remote"] };
const pulled = { status: "pulled", remote: "origin", role: "state", families: ["work-item"], notices: [] };
const notice = { kind: "end-pending", item: { type: "work-item", name: "alpha" },
  ref: "refs/arc/work/11111111-1111-4111-8111-111111111111", condition: "The end remains pending.", remedy };
const unreachable = { code: "unreachable", class: "recoverable", cause: "network", condition: "Remote offline.", remedy };
const refused = { code: "refused", class: "terminal", message: "Policy refusal.", condition: "Policy refusal.", remedy };

function binding(value: unknown) {
  const f = createReferenceFixture();
  const result = PullResultSchema.parse(value);
  f.store.pull = async () => ({ status: "ok", result });
  return { port: bindStoreSyncPort(f.store), result };
}

it.each([
  { value: { states: [{ status: "no-remote" }], pulls: [] }, expected: { status: "no-remote" } },
  { value: { states: [], pulls: [pulled] }, expected: { status: "pulled" } },
  { value: { states: [], pulls: [{ ...pulled, status: "noop" }] }, expected: { status: "noop" } },
  { value: { states: [{ status: "no-identity", families: ["personal"], remedy }], pulls: [] }, expected: { status: "no-identity", remedy } },
  { value: { states: [{ status: "designation-needed", remote: "backup", choices: ["push", "read", "off"], remedy }], pulls: [] },
    expected: { status: "designation-needed", remote: "backup", choices: ["push", "read", "off"], remedy } },
  { value: { states: [], pulls: [{ ...pulled, notices: [notice] }] }, expected: { status: "pulled", notices: [notice] } },
])("projects the selected Store's $expected.status outcome", async ({ value, expected }) => {
  expect(await binding(value).port.pull()).toEqual(expected);
});

it.each([
  { value: { states: [], pulls: [{ ...pulled, status: "failed", failure: unreachable }] }, status: "unreachable", condition: "Remote offline." },
  { value: { states: [], pulls: [{ ...pulled, status: "failed", failure: refused, notices: [notice] }] }, status: "incomplete", condition: "Policy refusal." },
  { value: { states: [], pulls: [pulled, { ...pulled, remote: "backup", status: "failed", failure: unreachable, notices: [notice] }] },
    status: "incomplete", condition: "Remote offline." },
  { value: { states: [{ status: "move-incomplete", condition: "Move not complete.", remedy }], pulls: [] }, status: "incomplete", condition: "Move not complete." },
])("preserves a partial result as $status with its condition and remedy", async ({ value, status, condition }) => {
  const { port, result } = binding(value);
  expect(await port.pull()).toEqual({ status, condition, remedy, partial: result });
});

const unfinished = { status: "move-unfinished", condition: "Move unfinished.", remedy };
const advisory = { condition: "Move unfinished.", remedy };
const readPulled = { ...pulled, remote: "upstream", role: "read" };

it.each([
  { value: { states: [unfinished], pulls: [pulled] }, expected: { status: "pulled", advisories: [advisory] } },
  { value: { states: [unfinished], pulls: [{ ...pulled, status: "noop" }] }, expected: { status: "noop", advisories: [advisory] } },
  { value: { states: [{ status: "no-remote" }, unfinished], pulls: [] }, expected: { status: "no-remote", advisories: [advisory] } },
  { value: { states: [unfinished], pulls: [{ ...pulled, notices: [notice] }] },
    expected: { status: "pulled", notices: [notice], advisories: [advisory] } },
])("reports an unfinished move beside a synchronized $expected.status pull as advisory, never incomplete", async ({ value, expected }) => {
  expect(await binding(value).port.pull()).toEqual(expected);
});

it.each([
  { value: { states: [{ status: "designation-needed", remote: "origin", choices: ["push", "read", "off"], remedy }], pulls: [readPulled] },
    expected: { status: "designation-needed", remote: "origin", choices: ["push", "read", "off"], remedy } },
  { value: { states: [{ status: "no-identity", families: ["personal"], remedy }], pulls: [readPulled] },
    expected: { status: "no-identity", remedy } },
  { value: { states: [{ status: "designation-needed", remote: "origin", choices: ["push", "read", "off"], remedy }, unfinished],
    pulls: [{ ...readPulled, notices: [notice] }] },
  expected: { status: "designation-needed", remote: "origin", choices: ["push", "read", "off"], remedy, notices: [notice], advisories: [advisory] } },
])("keeps the $expected.status question beside a read source's pull", async ({ value, expected }) => {
  expect(await binding(value).port.pull()).toEqual(expected);
});

it("keeps an unfinished move advisory beside a failed remote's incomplete pull", async () => {
  const { port, result } = binding({ states: [unfinished], pulls: [pulled, { ...pulled, remote: "backup", status: "failed", failure: refused }] });
  expect(await port.pull()).toEqual({ status: "incomplete", condition: "Policy refusal.", remedy, partial: result, advisories: [advisory] });
});

it("retains every independent configuration and remote failure in an incomplete pull", async () => {
  const { port, result } = binding({ states: [{ status: "designation-ambiguous", remotes: ["origin", "backup"], remedy },
    { status: "moved", remote: "new-home", remedy: { text: "Follow the forwarding record." } }],
  pulls: [{ ...pulled, status: "failed", failure: refused }] });
  const outcome = await port.pull();
  expect(outcome).toMatchObject({ status: "incomplete", partial: result, condition: expect.stringContaining("origin"),
    remedy: { text: expect.stringContaining("Follow the forwarding record.") } });
  expect(JSON.stringify(outcome)).toContain("Policy refusal.");
});

it("orients a moved state by the remote the state left", async () => {
  const { port, result } = binding({ states: [{ status: "moved", remote: "old-home", remedy }], pulls: [] });
  expect(await port.pull()).toEqual({ status: "incomplete", condition: "State moved from old-home.", remedy, partial: result });
});

it.each([null, [{ ref: "refs/arc/project/inbox", commits: 2, diskBytes: 42 }]])("returns the selected Store's actual maintenance measurements: %j", async measurements => {
  const f = createReferenceFixture();
  f.store.maintain = async () => ({ status: "ok", result: { measurements } });
  expect(await bindStoreSyncPort(f.store).maintain()).toEqual({ measurements });
});

it("retries a saved read after pulling exactly its named history refs", async () => {
  const f = createReferenceFixture();
  const ref = HistoryRefSchema.parse("refs/arc/history/work/11111111-1111-4111-8111-111111111111");
  let available = false;
  f.store.pull = async input => {
    available = input?.history?.length === 1 && input.history[0] === ref;
    return { status: "ok", result: PullResultSchema.parse({ states: [], pulls: [pulled] }) };
  };
  const read = () => Promise.resolve(available ? { status: "ok" as const, result: "saved state" } : { status: "refused" as const,
    refusal: { code: "state-unresolvable" as const, class: "recoverable" as const, condition: "Saved state unavailable.",
      remedy: { text: "Restore the named history." }, historyRefs: [ref] } });
  expect(await readStateHistory(read, bindStoreSyncPort(f.store))).toBe("saved state");
});

it.each([false, true])("retries Missing once after repair with ended=%s and only its provider-owned history route", async ended => {
  const f = createReferenceFixture(), ref = HistoryRefSchema.parse("refs/arc/history/work/11111111-1111-4111-8111-111111111111");
  const refusal = StoreRefusalSchema.parse({ code: "state-unresolvable", class: "recoverable", historyRefs: ended ? [ref] : [],
    condition: "A saved object is unavailable locally.", remedy: { text: "Restore or fetch the missing object, then retry." } });
  let available = false, reads = 0;
  f.store.pull = async input => {
    if (!ended || input?.history?.length !== 1 || input.history[0] !== ref) throw new Error("The provider named no such history pull");
    available = true;
    return { status: "ok", result: PullResultSchema.parse({ states: [], pulls: [pulled] }) };
  };
  const read = async () => {
    reads++;
    if (available) return { status: "ok" as const, result: "restored state" };
    // Model a local repair between attempts where no history pull is useful.
    if (!ended) available = true;
    return { status: "refused" as const, refusal };
  };
  expect(await readStateHistory(read, bindStoreSyncPort(f.store))).toBe("restored state");
  expect(reads).toBe(2);
});

it("retains Missing after the single retry without inventing a history pull", async () => {
  const f = createReferenceFixture();
  const refusal = StoreRefusalSchema.parse({ code: "state-unresolvable", class: "recoverable", historyRefs: [],
    condition: "The original object remains unavailable.", remedy: { text: "Restore or fetch the original object, then retry." } });
  f.store.pull = async () => { throw new Error("No retained history was named"); };
  let reads = 0;
  await expect(readStateHistory(async () => { reads++; return { status: "refused", refusal }; }, bindStoreSyncPort(f.store)))
    .rejects.toMatchObject({ name: "StateHistoryRefusal", refusal });
  expect(reads).toBe(2);
});

it.each([unreachable, refused])("keeps the original saved-state repair actionable after $code fetch failure", async failure => {
  const { port } = binding({ states: [], pulls: [{ ...pulled, status: "failed", failure }] });
  const read = () => Promise.resolve({ status: "refused" as const, refusal: { code: "state-unresolvable" as const,
    class: "recoverable" as const, condition: "Saved state unavailable.", remedy: { text: "Restore the named history." },
    historyRefs: [HistoryRefSchema.parse("refs/arc/history/work/11111111-1111-4111-8111-111111111111")] } });
  await expect(readStateHistory(read, port)).rejects.toThrow(
    /Saved state unavailable\..*Restore the named history\..*(?:Remote offline\.|Policy refusal\.).*Repair the remote and retry\./u);
});

it.each([unreachable, { code: "namespace-corrupt", class: "terminal", namespace: "project", condition: "Project namespace corrupt.", remedy }] as const)(
  "retains an outer $code refusal and succeeds after the selected store is repaired", async refusal => {
    const f = createReferenceFixture();
    f.store.pull = async () => ({ status: "refused", refusal: StoreRefusalSchema.parse(refusal) });
    const port = bindStoreSyncPort(f.store);
    expect(await port.pull()).toEqual({ status: refusal.code === "unreachable" ? "unreachable" : "incomplete", condition: refusal.condition, remedy });
    f.store.pull = async () => ({ status: "ok", result: PullResultSchema.parse({ states: [], pulls: [pulled] }) });
    expect(await port.pull()).toEqual({ status: "pulled" });
  });

it("preserves a maintenance refusal's condition and remedy and returns measurements after repair", async () => {
  const f = createReferenceFixture();
  f.store.maintain = async () => ({ status: "refused", refusal: { code: "lock-held", class: "recoverable", lock: "maintenance",
    condition: "Maintenance is locked.", remedy: { text: "Release the maintenance lock and retry." } } });
  const port = bindStoreSyncPort(f.store);
  await expect(port.maintain()).rejects.toThrow("Maintenance is locked. Release the maintenance lock and retry.");
  f.store.maintain = async () => ({ status: "ok", result: { measurements: [] } });
  expect(await port.maintain()).toEqual({ measurements: [] });
});

it("retries a saved read whose history pulled while a read source failed, and writes the failure", async () => {
  const f = createReferenceFixture();
  const ref = HistoryRefSchema.parse("refs/arc/history/work/11111111-1111-4111-8111-111111111111");
  let available = false;
  f.store.pull = async () => {
    available = true;
    return { status: "ok", result: PullResultSchema.parse({ states: [], pulls: [pulled, { ...readPulled, status: "failed", failure: unreachable }] }) };
  };
  const read = () => Promise.resolve(available ? { status: "ok" as const, result: "saved state" } : { status: "refused" as const,
    refusal: { code: "state-unresolvable" as const, class: "recoverable" as const, condition: "Saved state unavailable.",
      remedy: { text: "Restore the named history." }, historyRefs: [ref] } });
  const written: string[] = [];
  expect(await readStateHistory(read, bindStoreSyncPort(f.store), line => written.push(line))).toBe("saved state");
  expect(written).toEqual([`Read source upstream was not pulled: Remote offline. ${remedy.text} ${remedy.argv.join(" ")}`]);
});

it.each([{ beside: "alone", pulls: [] }, { beside: "beside a failed read source", pulls: [{ ...readPulled, status: "failed", failure: unreachable }] }])(
  "explains a saved read's history retry by the state remote's designation question $beside, then reads once it is answered", async ({ pulls }) => {
    const f = createReferenceFixture();
    const ref = HistoryRefSchema.parse("refs/arc/history/work/11111111-1111-4111-8111-111111111111");
    let available = false, reads = 0;
    f.store.pull = async () => ({ status: "ok", result: PullResultSchema.parse({ states: [{ status: "designation-needed", remote: "backup",
      choices: ["push", "read", "off"], remedy }], pulls }) });
    const read = () => { reads += 1; return Promise.resolve(available ? { status: "ok" as const, result: "saved state" } : { status: "refused" as const,
      refusal: { code: "state-unresolvable" as const, class: "recoverable" as const, condition: "Saved state unavailable.",
        remedy: { text: "Restore the named history." }, historyRefs: [ref] } }); };
    const written: string[] = [];
    await expect(readStateHistory(read, bindStoreSyncPort(f.store), line => written.push(line))).rejects.toThrow(
      `Saved state unavailable. Restore the named history. Remote backup needs a store designation. ${remedy.text} ${remedy.argv.join(" ")}`);
    expect(reads).toBe(1);
    expect(written).toEqual(pulls.length ? [`Read source upstream was not pulled: Remote offline. ${remedy.text} ${remedy.argv.join(" ")}`] : []);
    f.store.pull = async () => {
      available = true;
      return { status: "ok", result: PullResultSchema.parse({ states: [], pulls: [pulled] }) };
    };
    expect(await readStateHistory(read, bindStoreSyncPort(f.store))).toBe("saved state");
  });
