/** current destination locator resolution over version-bound stored records */
import type { DecomposeContext } from "./context.js";
import type { DecomposeTerminalRecords } from "./acquire-terminal.js";
import type { DecomposeResult, DecomposeRefusal } from "./refusal.js";
import type { StoreRecord } from "../store/read.js";
import type { V3DecomposeContentUnit, V3DecomposeContentResolution } from "../work-unit/decompose-content.js";
import type { CutMap } from "./cut-map-schema.js";
import type { Store } from "../store/contract.js";
import { posix } from "node:path";
import { scanV3DecomposeContent, resolveV3DecomposeContentLocator } from "../work-unit/decompose-content.js";
import { acquireLifecycleRecords } from "../work-unit/prepared-lifecycle-write.js";
import { lifecycleRecordName, cohortDocumentPath } from "../store/lifecycle-record-path.js";
import { decomposeStoreRefusal } from "./refusal.js";
import { decomposeFinishArgv, decomposeReviseArgv } from "./command-argv.js";
import { renderV3DecomposeArgv } from "../work-unit/decompose-command-renderer.js";
import { decomposeReadCache } from "./read-cache.js";
import { checkDecomposeRecordConflicts, DECOMPOSE_SOURCE_CONFLICT_REMEDY } from "./source-conflicts.js";
import { sameReference } from "../store/identity.js";
import { checkDecomposeOriginDestinations, checkDecomposeTargetHeadings, decomposeTargetFile } from "./allocation-rules.js";
import { describeSection, sectionArrived, type ScannedSection } from "./section-arrival.js";

/** one allocation's current resolved section and its exact stored-record basis */
export interface DecomposeResolvedAllocation {
  allocationIndex: number; sourceId: string; destinationId: string; record: StoreRecord; unit: V3DecomposeContentUnit;
}
/** resolved content and selected destination records retained for revalidation */
export interface DecomposeConservation { allocations: readonly DecomposeResolvedAllocation[]; records: readonly StoreRecord[] }
/** require every destination allocation's complete saved locator to resolve exactly once and to hold its section's text */
export async function checkDecomposeConservation(ctx: DecomposeContext, input: DecomposeTerminalRecords): Promise<DecomposeResult<DecomposeConservation>> {
  const refused = checkStoredMap(input);
  if (refused !== undefined) return refused;
  const store = decomposeReadCache(ctx.executor.store, input.records);
  const groups = new Map<string, readonly TargetArtifact[]>();
  const scans: Scans = new Map();
  const allocations: DecomposeResolvedAllocation[] = [];
  for (const [allocationIndex, allocation] of input.map.authoring.sourceAllocations.entries()) {
    const target = allocation.disposition;
    if (target.kind !== "target") continue;
    const acquired = await cachedTargetArtifacts(store, input, target.destinationId, groups);
    if (acquired.status === "refused") return acquired;
    const artifacts = acquired.result;
    const matches = artifacts.filter(artifact => artifact.basename === target.targetLocator.artifact);
    const artifact = matches.length === 1 ? matches[0] : undefined;
    if (artifact === undefined) return unresolved(input, allocationIndex, "The destination artifact does not resolve exactly once.");
    const conflicts = checkDecomposeRecordConflicts([artifact.record], "allocated destination", DECOMPOSE_SOURCE_CONFLICT_REMEDY);
    if (conflicts !== undefined) return conflicts;
    const unit = resolveAllocatedUnit(input, allocationIndex, artifact, target.targetLocator, scans);
    if (unit.status === "refused") return unit;
    allocations.push({ allocationIndex, sourceId: allocation.sourceId, destinationId: target.destinationId,
      record: artifact.record, unit: unit.result });
  }
  const records = allocations.map(allocation => allocation.record).filter((record, index, all) =>
    all.findIndex(other => sameReference(record.reference, other.reference)) === index);
  return { status: "ok", result: { allocations, records } };
}

/** refuse a stored map that only a revision can correct */
function checkStoredMap(input: DecomposeTerminalRecords): DecomposeRefusal | undefined {
  const argv = decomposeReviseArgv(input.acquired.primary.reference.owner.name), revision = `Generate a revision with ${renderV3DecomposeArgv(argv)}`;
  const origin = checkDecomposeOriginDestinations(input.map, input.homes);
  if (origin !== undefined) return { ...origin, remedy: { argv: [...argv], text: `${revision} and choose a destination other than the origin,`
    + " or retain extraction scope with retained-origin; preview and apply the corrected revision, then retry --finish." } };
  const shared = checkDecomposeTargetHeadings(input.map);
  return shared && { ...shared, remedy: { argv: [...argv], text: `${revision} and give one of them a target heading of its own, such as a`
    + " subheading, or drop it with a reason; preview and apply the corrected revision, then retry --finish." } };
}

async function cachedTargetArtifacts(store: Store, input: DecomposeTerminalRecords, destinationId: string,
  groups: Map<string, readonly TargetArtifact[]>): Promise<DecomposeResult<readonly TargetArtifact[]>> {
  const cached = groups.get(destinationId);
  if (cached !== undefined) return { status: "ok", result: cached };
  const acquired = await acquireTargetArtifacts(store, input, destinationId);
  if (acquired.status === "ok") groups.set(destinationId, acquired.result);
  return acquired;
}

interface TargetArtifact { basename: string; record: StoreRecord }

type TargetLocator = Extract<CutMap["authoring"]["sourceAllocations"][number]["disposition"], { kind: "target" }>["targetLocator"];

type Scans = Map<StoreRecord, ReturnType<typeof scanV3DecomposeContent>>;

/** find an allocation's target and require its section's text there */
function resolveAllocatedUnit(input: DecomposeTerminalRecords, allocationIndex: number, artifact: TargetArtifact,
  locator: TargetLocator, scans: Scans): DecomposeResult<V3DecomposeContentUnit> {
  const resolved = resolveTargetUnit(artifact, locator, scans);
  if (resolved.status === "rejected") return unresolved(input, allocationIndex, resolved.reason);
  return checkSectionText(input, allocationIndex, artifact, resolved.unit, scans) ?? { status: "ok", result: resolved.unit };
}

/** refuse a target that shows no text from the section sent to it */
function checkSectionText(input: DecomposeTerminalRecords, allocationIndex: number, artifact: TargetArtifact,
  unit: V3DecomposeContentUnit, scans: Scans): DecomposeRefusal | undefined {
  const { map, acquired } = input, allocation = map.authoring.sourceAllocations[allocationIndex];
  const locator = map.machine.sourceUnits.find(candidate => candidate.sourceId === allocation?.sourceId)?.sourceLocator;
  const source = locator && scannedSection(acquired.artifacts.find(candidate => candidate.basename === locator.artifact), locator, scans);
  const target = scannedSection(artifact, unit.locator, scans);
  // an origin edited since the map was made has its own refusal, which names the revision
  if (allocation?.disposition.kind !== "target" || source === undefined || target === undefined) return undefined;
  const { destinationId } = allocation.disposition, { kind, key } = artifact.record.reference;
  const original = input.members.some(member => member.destinationId === destinationId)
    ? acquired.artifacts.find(({ record }) => record.reference.kind === kind && record.reference.key === key) : undefined;
  const copied = original && scannedSection(original, { ...unit.locator, artifact: original.basename }, scans);
  const file = decomposeTargetFile(map.authoring, allocation.disposition);
  const others = map.authoring.sourceAllocations.flatMap(({ disposition }, index) => index !== allocationIndex
    && disposition.kind === "target" && decomposeTargetFile(map.authoring, disposition) === file ? [disposition.targetLocator] : []);
  if (sectionArrived(source, target, copied?.unit === source.unit ? undefined : copied, others)) return undefined;
  const origin = acquired.primary.reference.owner.name;
  return { status: "refused", reason: "section-text-missing", class: "recoverable",
    locus: `authoring.sourceAllocations.${allocationIndex}.disposition.targetLocator`,
    message: `${describeSection(source.unit.locator)} was sent to ${describeSection(unit.locator)}, which holds no text from it yet.`,
    remedy: { text: `Write the section's text there and run arc save, then retry with ${renderV3DecomposeArgv(decomposeFinishArgv(origin))}.`
      + ` To send it elsewhere or drop it with a reason, revise the cut with ${renderV3DecomposeArgv(decomposeReviseArgv(origin))}.` } };
}

function scannedSection(artifact: TargetArtifact | undefined, locator: TargetLocator, scans: Scans): ScannedSection | undefined {
  if (artifact === undefined) return undefined;
  const resolved = resolveTargetUnit(artifact, locator, scans), scan = scans.get(artifact.record);
  return resolved.status === "resolved" && scan?.status === "scanned" ? { units: scan.units, unit: resolved.unit } : undefined;
}

function resolveTargetUnit(artifact: TargetArtifact, locator: TargetLocator, scans: Scans): V3DecomposeContentResolution {
  let scan = scans.get(artifact.record);
  if (scan === undefined) {
    scan = scanV3DecomposeContent(artifact.basename, new TextEncoder().encode(artifact.record.content));
    scans.set(artifact.record, scan);
  }
  return scan.status === "rejected" ? scan : resolveV3DecomposeContentLocator(scan.units, locator, artifact.basename);
}

async function acquireTargetArtifacts(store: Store, input: DecomposeTerminalRecords, destinationId: string): Promise<DecomposeResult<readonly TargetArtifact[]>> {
  const destination = input.map.authoring.destinations.find(candidate => candidate.destinationId === destinationId);
  if (destination?.kind === "cohort-coordination") {
    const cohort = input.cohorts.find(candidate => candidate.path === destination.cohort);
    return { status: "ok", result: cohort === undefined ? []
      : [{ basename: posix.basename(cohortDocumentPath(cohort.record)), record: cohort.record }] };
  }
  const home = input.homes.find(candidate => candidate.destinationId === destinationId);
  const primary = home?.primary ?? input.members.find(candidate => candidate.destinationId === destinationId)?.primary;
  if (primary === undefined || primary === null) return { status: "ok", result: [] };
  let records = home?.records;
  if (records === undefined) {
    const acquired = await acquireLifecycleRecords(store, primary.reference);
    if (acquired.status === "refused") return decomposeStoreRefusal(acquired.refusal);
    records = acquired.result;
  }
  return { status: "ok", result: records.flatMap(record => {
    const name = lifecycleRecordName(primary.reference.owner.name, record);
    return name === null ? [] : [{ basename: posix.basename(name), record }];
  }) };
}

function unresolved(input: DecomposeTerminalRecords, allocationIndex: number, message: string): DecomposeRefusal {
  const argv = decomposeReviseArgv(input.acquired.primary.reference.owner.name);
  return { status: "refused", reason: "locator-unresolved", class: "recoverable",
    locus: `authoring.sourceAllocations.${allocationIndex}.disposition.targetLocator`, message,
    remedy: { text: `Restore the target section or update this allocation's locator with ${renderV3DecomposeArgv(argv)}.`, argv: [...argv] } };
}
