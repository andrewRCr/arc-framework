/** The session slot consumes the inbound kind's shared pending figures. */
import { expect, it, vi } from "vitest";
import { recordReferences } from "../../../src/lib/store/identity.js";
import { runInboundBackPressure, InboundBackPressureResultSchema } from "../../../src/lib/session-init/inbound-back-pressure.js";
import { createLifecycleHarness } from "../../helpers/store/lifecycle-harness.js";

const now = new Date("2026-10-16T12:00:00.000Z");
it.each([
  { dates: ["2026-10-16", "2026-10-16"], countThreshold: 1, ageThresholdDays: 30, oldestAgeDays: 0, tripped: true },
  { dates: ["2026-09-01"], countThreshold: 10, ageThresholdDays: 30, oldestAgeDays: 45, tripped: true },
  { dates: ["2026-10-15"], countThreshold: 10, ageThresholdDays: 30, oldestAgeDays: 1, tripped: false },
])("reports exact figures and threshold action for %j", async input => {
  const h = createLifecycleHarness();
  const meta = await h.seedMeta("demo", { owner: "andrew" });
  await h.seed(recordReferences["work-item/inbound"](meta.reference.owner), `# Inbound\n\n## Inbound\n\n${input.dates.map((date, index) => `### **Capture ${index}**\n\n- _Created:_ \`${date}\`\n\nBody\n`).join("\n")}`);
  const result = await runInboundBackPressure({ store: h.store, workUnit: "demo", now,
    countThreshold: input.countThreshold, ageThresholdDays: input.ageThresholdDays });
  expect(result).toMatchObject({ pendingCount: input.dates.length, countThreshold: input.countThreshold, ageThresholdDays: input.ageThresholdDays });
  expect(result?.oldestAgeDays).toBe(input.oldestAgeDays);
  if (input.tripped) expect(result?.actions).toEqual([{ text: expect.stringMatching(/andrew.*arc inbox demo/u) }]);
  else expect(result?.actions).toBeUndefined();
  expect(InboundBackPressureResultSchema.parse(result)).toEqual(result);
});

it("counts an inbound entry's age from the last answer about it, readable or set aside", async () => {
  const h = createLifecycleHarness();
  const meta = await h.seedMeta("demo", { owner: "andrew" });
  const answered = "- _Created:_ `2026-06-01`\n- _Reviewed:_ `2026-10-14`\n";
  const readable = `# Inbound\n\n## Inbound\n\n### **Readable**\n\n${answered}\nBody\n`;
  const inbound = await h.seed(recordReferences["work-item/inbound"](meta.reference.owner), readable);
  const report = () => runInboundBackPressure({ store: h.store, workUnit: "demo", now, countThreshold: 10, ageThresholdDays: 30 });
  expect(await report()).toEqual({ pendingCount: 1, oldestAgeDays: 2, countThreshold: 10, ageThresholdDays: 30 });
  const read = h.store.read.bind(h.store);
  vi.spyOn(h.store, "read").mockImplementation(async (input) => input.reference.kind === "work-item/inbound"
    ? { status: "ok", result: { ...inbound, content: `${readable}\n### **Broken**\n\n${answered}- _Cites:_ \`nothex\`\n\nBody\n` } } : read(input));
  expect(await report()).toMatchObject({ pendingCount: 2, oldestAgeDays: 2, actions: [{ text: expect.stringMatching(/^Repair the inbound list/u) }] });
});

it("counts a malformed inbound entry as pending and names it for repair", async () => {
  const h = createLifecycleHarness();
  const meta = await h.seedMeta("demo", { owner: "andrew" });
  // a newer writer's bytes, which this build's checked seed would refuse
  const readable = "# Inbound\n\n## Inbound\n\n### **Readable**\n\n- _Created:_ `2026-10-16`\n\nBody\n";
  const inbound = await h.seed(recordReferences["work-item/inbound"](meta.reference.owner), readable);
  const read = h.store.read.bind(h.store);
  vi.spyOn(h.store, "read").mockImplementation(async (input) => input.reference.kind === "work-item/inbound"
    ? { status: "ok", result: { ...inbound, content: `${readable}\n### **Broken**\n\n- _Created:_ \`2026-10-1\`\n\nBody\n` } } : read(input));
  const result = await runInboundBackPressure({ store: h.store, workUnit: "demo", now, countThreshold: 10, ageThresholdDays: 30 });
  expect(result).toMatchObject({ pendingCount: 2, oldestAgeDays: 0,
    actions: [{ text: expect.stringMatching(/^Repair the inbound list of demo: Entry "Broken" \(Inbound\): Invalid Created entry value/u) }] });
  expect(InboundBackPressureResultSchema.parse(result)).toEqual(result);
});

it("ages a malformed inbound entry by its creation date when that still reads", async () => {
  const h = createLifecycleHarness();
  const meta = await h.seedMeta("demo", { owner: "andrew" });
  const readable = "# Inbound\n\n## Inbound\n\n### **Readable**\n\n- _Created:_ `2026-10-16`\n\nBody\n";
  const inbound = await h.seed(recordReferences["work-item/inbound"](meta.reference.owner), readable);
  const read = h.store.read.bind(h.store);
  vi.spyOn(h.store, "read").mockImplementation(async (input) => input.reference.kind === "work-item/inbound"
    ? { status: "ok", result: { ...inbound, content: `${readable}\n### **Broken**\n\n- _Created:_ \`2026-09-01\`\n- _Cites:_ \`nothex\`\n\nBody\n` } } : read(input));
  expect(await runInboundBackPressure({ store: h.store, workUnit: "demo", now, countThreshold: 10, ageThresholdDays: 30 })).toMatchObject({
    pendingCount: 2, oldestAgeDays: 45, actions: [{ text: expect.stringMatching(/^Repair the inbound list of demo: Entry "Broken"/u) },
      { text: expect.stringMatching(/andrew.*arc inbox demo/u) }] });
});

it("reports zero pending figures when the work unit has no inbound record", async () => {
  const h = createLifecycleHarness();
  await h.seedMeta("demo", { owner: "andrew" });
  expect(await runInboundBackPressure({ store: h.store, workUnit: "demo", countThreshold: 10, ageThresholdDays: 30, now }))
    .toEqual({ pendingCount: 0, oldestAgeDays: null, countThreshold: 10, ageThresholdDays: 30 });
});
