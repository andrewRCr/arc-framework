/** inbox and Errand date stamps, and the today they are aged against, follow the local calendar in the evening */

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createInboxHarness, entry } from "../../helpers/inbox-harness.js";
import { success } from "../../helpers/store/suite-tools.js";
import { resolveNudgeState } from "../../../src/handlers/status/session-evidence.js";
import { prepareErrandAdoption } from "../../../src/lib/inbox/errand-adoption.js";
import { listInbox, rowsInList } from "../../../src/lib/inbox/listing.js";
import { resolveEntryList } from "../../../src/lib/inbox/lists.js";
import { prepareEntryMove } from "../../../src/lib/inbox/mover.js";
import { inboundPendingFigures } from "../../../src/lib/inbox/pending.js";
import { localCalendarDate } from "../../../src/lib/local-calendar-date.js";
import { runErrandStalenessSweep } from "../../../src/lib/session-init/errand-staleness-sweep.js";

// 7:46 pm on 2026-12-03 in US Central, already 2026-12-04 in UTC
const evening = new Date("2026-12-04T01:46:00Z");
const previousTimeZone = process.env.TZ;

beforeAll(() => {
  process.env.TZ = "America/Chicago";
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(() => {
  if (previousTimeZone === undefined) delete process.env.TZ;
  else process.env.TZ = previousTimeZone;
});

describe("local calendar date stamps", () => {
  it("reads the evening instant as the local day", () => {
    expect(evening.getHours()).toBe(19);
    expect(localCalendarDate(evening)).toBe("2026-12-03");
  });

  it("stamps a routed entry that has no date with the local day", async () => {
    const h = createInboxHarness();
    h.context.now = () => evening;
    await h.inbox("personal", entry().replace("- _Created:_ `2026-01-01`\n", ""));
    const target = await h.workUnit();
    const source = await resolveEntryList("personal", h.context);
    const destination = await resolveEntryList(target.reference.owner.name, h.context);
    if (source.status !== "ok" || destination.status !== "ok") throw new Error("fixture lists must resolve");
    const rows = rowsInList(source.result);
    if (rows.status !== "ok" || rows.result[0] === undefined) throw new Error("fixture needs one entry");
    const prepared = await prepareEntryMove({ source: source.result, destination: destination.result, entry: rows.result[0], section: "Inbound" }, h.context);
    if (prepared.status !== "ok") throw new Error(prepared.refusal.condition);
    success(await h.fixture.store.batch({ writes: prepared.result.writes, provenance: { verb: "route", lifecycleAction: "route" } }));
    expect(await listInbox({ list: target.reference.owner.name }, h.context)).toMatchObject({ entries: [{ fields: { Created: "2026-12-03" } }] });
  });

  it("stamps an Errand's adopted description with the local day", async () => {
    const h = createInboxHarness();
    h.context.now = () => evening;
    const plan = await prepareErrandAdoption({ slug: "dated-concern", intent: "Concern" }, h.context);
    if (plan.status !== "ok") throw new Error(plan.refusal.condition);
    const written = plan.result.writes.map((write) => "content" in write ? String(write.content) : "").join("\n");
    expect(written).toContain("- _Created:_ `2026-12-03`");
  });

  it("ages a capture stamped that evening as zero days old the same evening", () => {
    expect(inboundPendingFigures([{ fields: { Created: "2026-12-03" } }], evening))
      .toEqual({ count: 1, oldestDate: "2026-12-03", oldestAgeDays: 0 });
  });

  it("counts staleness in local calendar days", () => {
    const entries = [{ key: "yesterday", created: "2026-12-02" }, { key: "two days ago", created: "2026-12-01" }];
    expect(runErrandStalenessSweep({ entries, thresholdDays: 1, now: evening.toISOString() }))
      .toEqual({ stale: [{ slug: "two days ago", created: "2026-12-01", ageDays: 2 }] });
  });

  it("dates the reminder nudge by the local day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(evening);
    const nudge = await resolveNudgeState(".", {} as never, null, "marker");
    expect(nudge.today).toBe("2026-12-03");
  });
});
