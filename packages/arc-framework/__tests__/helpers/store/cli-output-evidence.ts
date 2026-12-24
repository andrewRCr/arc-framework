import assert from "node:assert/strict";
import type { SessionInitAgenda } from "../../../src/commands/agenda/schema.js";
import type { SessionHandoffResult, SessionInitProbeResult, StatusResult } from "../../../src/commands/status/types.js";
import type { ProjectReadinessViewResult } from "../../../src/lib/status/project-view.js";
import type { MeasuredStoreCli } from "./measure-cli.js";
import type { ProjectionTimingOwner } from "./ref-projection-timing.js";
import { TIMING_ACTIVE_STATE } from "./ref-projection-timing-prototypes.js";
import { timingCohort, timingDependencyEdges, timingTask } from "./ref-projection-timing-workload.js";
import { timingUnitCheckout } from "./timing-evidence-fixture.js";

export function measuredJson<T>(run: MeasuredStoreCli, part: string): T {
  let value: unknown;
  try {
    value = JSON.parse(run.stdout);
  } catch (error) {
    throw new Error(`${part} must emit JSON`, { cause: error });
  }
  assert(typeof value === "object" && value !== null && !Array.isArray(value), `${part} must emit a JSON object`);
  return value as T;
}

export function requireCurrentReconcile(run: MeasuredStoreCli, current: string, owners: readonly ProjectionTimingOwner[]): void {
  const part = "current work-unit reconcile";
  const { currentWuReconcile: slot } = measuredJson<SessionInitProbeResult>(run, part);
  assert(slot?.ok && slot.value.status === "pending" && slot.value.slug === current,
    `${part} must report the seeded edits for ${current}`);
  const [tracked, narrative] = timingDependencyEdges(owners);
  assert(tracked && narrative, "Expected two seeded rename references");
  const replacement = slot.value.trackedReferences.edits.some(edit =>
    edit.path === `.arc/active/current/notes-${current}.md` && edit.replacements.some(item =>
      item.subject === tracked.former && item.targetSlug === tracked.target.reference.owner.name));
  assert(replacement, `${part} must replace ${tracked.former} with ${tracked.target.reference.owner.name}`);
  for (const { former } of [tracked, narrative]) {
    assert(slot.value.advisories.some(item => item.subject === former && item.suggestedDisposition === "review-rename"),
      `${part} must report the narrative rename of ${former}`);
  }
}

export function requireRestateCandidates(run: MeasuredStoreCli, current: string): void {
  const part = "handoff restateCandidates";
  const { restateCandidates: slot } = measuredJson<SessionHandoffResult>(run, part);
  assert(slot?.ok && slot.value.baselineSignal === undefined, `${part} must compare the saved handoff baseline`);
  assert.deepEqual(slot.value.tasksClosedSinceHandoff, [timingTask.id], `${part} must list the closed task`);
  assert.deepEqual(slot.value.noteFileChangesSinceHandoff, [`.arc/active/current/notes-${current}.md`],
    `${part} must list the changed notes`);
}

/** require complete full-status probes and the seeded current work unit */
export function requireCurrentUnit(run: MeasuredStoreCli, current: string): void {
  const part = "status current work unit";
  const { mode, config, active, projection } = measuredJson<StatusResult>(run, part);
  assert(mode === "full", `${part} must publish the full status envelope`);
  assert(config?.ok, `${part} config probe must succeed; saw ${JSON.stringify(config)}`);
  assert(active?.ok && active.value.candidates.some(candidate =>
    candidate.path === `.arc/active/current/meta-${current}.md` && candidate.state === TIMING_ACTIVE_STATE),
  `${part} must report ${current} as ${TIMING_ACTIVE_STATE}`);
  assert(projection?.ok, `${part} projection probe must succeed; saw ${JSON.stringify(projection)}`);
  assert(projection.value.kind === "ready", `${part} projection must be ready; saw ${projection.value.kind}`);
  const view = projection.value.view;
  assert(view?.diagnostics.length === 0,
    `${part} must show a projection view without diagnostics; saw ${JSON.stringify(view)}`);
}

/** require the seeded resume, freshness, and tracked reconcile guidance */
export function requireAgendaResume(run: MeasuredStoreCli, current: string, owners: readonly ProjectionTimingOwner[]): void {
  const part = "agenda resume";
  const agenda = measuredJson<SessionInitAgenda>(run, part);
  assert(agenda.orientation?.shape === "work-state" && Array.isArray(agenda.steps)
    && agenda.steps.some(step => step.type === "read" && step.path === `.arc/active/current/meta-${current}.md`)
    && agenda.steps.some(step => step.type === "gate" && step.kind === "proceed"),
  `${part} must resume ${current}`);

  const notes = agenda.steps.flatMap(step => step.type === "note" && step.surface === "freshness-gap" ? [step.text] : []);
  const note = notes[0];
  assert(notes.length === 1 && note !== undefined && note.startsWith("State changes since handoff "),
    `agenda freshness note unavailable; saw ${notes.join(" | ") || "no note"}`);
  for (const change of [`work-item/task-list ${current}`, `work-item/notes ${current}`, `cohort/document ${timingCohort.name}`]) {
    assert(note.includes(change), `agenda freshness note must list ${change}`);
  }
  for (const { role, reference: { owner: { name } } } of owners) {
    if (role === "active" && name !== current) {
      assert(!note.includes(`work-item/notes ${name}`), `agenda freshness note must omit the change to ${name}`);
    }
  }

  const guidance = `Current design unit \`${current}\` has pending tracked reconcile edits. `
    + `Apply them in its own review increment with \`arc design-unit reconcile ${current} --apply --json\`.`;
  const reconcile = agenda.steps.find(step => step.type === "render" && step.surface === "current-wu-reconcile");
  const text = reconcile?.type === "render" ? reconcile.text : undefined;
  assert(text?.startsWith(guidance),
    `agenda current work-unit reconcile must show pending tracked edits for ${current}; saw ${text ?? "no guidance"}`);
}

export function requireProjectStatus(run: MeasuredStoreCli, owners: readonly ProjectionTimingOwner[]): void {
  const part = "project status";
  const { facts, markdown, warnings } = measuredJson<ProjectReadinessViewResult>(run, part);
  assert(Array.isArray(warnings), `${part} must publish dependency warnings`);
  for (const warning of warnings) {
    assert(warning.code !== "dangling-dependency" && warning.code !== "store-read-failed",
      `${part} reported ${warning.code}: ${warning.rendered}`);
  }
  const expectedDepths = new Map<string, number>();
  for (const { source, target, retired } of timingDependencyEdges(owners)) {
    expectedDepths.set(source.reference.owner.name, 2);
    expectedDepths.set(target.reference.owner.name, 1);
    assert(warnings.some(warning => warning.code === "dependency-retired"
      && warning.workUnit === target.reference.owner.name && warning.dependency === retired),
    `${part} must report dependency-retired on ${target.reference.owner.name} → ${retired}`);
  }
  const live = owners.filter(owner => owner.role === "active" || owner.role === "backlog" || owner.role === "renamed-backlog");
  assert(Array.isArray(facts), `${part} must publish readiness facts`);
  const liveFacts = facts.filter(fact => fact.position?.location !== "completed");
  assert.equal(liveFacts.length, live.length, `${part} must list all ${live.length} live units`);
  const readiness = new Map(liveFacts.map(fact => [fact.slug, fact.readiness]));
  for (const { reference: { owner: { name } } } of live) {
    const expected = expectedDepths.has(name) ? "blocked" : "ready";
    assert.equal(readiness.get(name), expected, `${part} must list ${name} as ${expected}`);
  }
  assert(typeof markdown === "string", `${part} must publish depth bands`);
  const depths = projectDepths(markdown);
  for (const [name, depth] of expectedDepths) {
    assert.equal(depths.get(name), depth, `${part} must list ${name} at depth ${depth}`);
  }
  assert.equal(depths.size, expectedDepths.size, `${part} must only assign depths to the seeded blocked units`);
}

function projectDepths(markdown: string): Map<string, number> {
  const depths = new Map<string, number>();
  let depth: number | undefined;
  for (const line of markdown.split("\n")) {
    if (line.startsWith("#")) {
      const heading = /^### Depth (\d+)$/u.exec(line);
      depth = heading ? Number(heading[1]) : undefined;
    } else if (depth !== undefined) {
      const row = /^\|\s*([a-z0-9-]+)\s*\|/u.exec(line);
      const slug = row?.[1];
      if (slug && /^[a-z0-9]/u.test(slug)) depths.set(slug, depth);
    }
  }
  return depths;
}

export function requireLocusRoster(run: MeasuredStoreCli, root: string, linked: readonly ProjectionTimingOwner[]): void {
  const rows = [...run.stdout.matchAll(/^Checkout: (.+)\nRole: (.+)\nSubject: (.+)$/gmu)];
  assert.equal(rows.length, linked.length + 1, `locus roster must list all ${linked.length + 1} checkouts`);
  const roles = new Map(rows.map(([, path, role, subject]) => [path, { role, subject }]));
  assert.deepEqual(roles.get(root), { role: "free-primary", subject: "-" }, `locus roster primary checkout ${root}`);
  for (const { reference: { owner: { name } } } of linked) {
    const path = timingUnitCheckout(root, name);
    assert.deepEqual(roles.get(path), { role: "work-unit", subject: `work-unit:${name}` }, `locus roster linked checkout ${path}`);
  }
}

export function requireInboxEntries(run: MeasuredStoreCli, entry: { list: string; id: string; title: string }): void {
  // the project's view gives an entry's labels on its first line and its title on the next
  const listed = entry.list === "project" ? /^ *\[ \] ([0-9a-f]{8}) v1:[0-9a-f]{16} .+\n +(.+)$/gmu : /^([0-9a-f]{8}) v1:[0-9a-f]{16} (.+)$/gmu;
  const entries = [...run.stdout.matchAll(listed)]
    .map(([, id, title]) => ({ id, title }));
  assert.deepEqual(entries, [{ id: entry.id, title: entry.title }], `inbox ${entry.list} must list its seeded entries`);
}
