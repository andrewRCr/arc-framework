/** what keeping and showing the project's order, and a person's own beside it, adds to the reads of a command. it has to be the same
 * number with 10 shipped units as with 1,000. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Store } from "../../src/lib/store/contract.js";
import { beyond, CHANGES, countedProject, countWork, directionCountSizes, expectChanged, FIRST_UNIT, settleProject, tally, unitCheckout, watchQueries, withOwnOrder,
  type CountedProject, type Counts, type Order } from "../helpers/store/direction-read-counts.js";
import { createProjectionTimingTemplates } from "../helpers/store/ref-projection-timing.js";
import { success } from "../helpers/store/suite-tools.js";

const watching = vi.hoisted(() => ({ wrap: undefined as ((store: Store) => Store) | undefined }));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  const watch = (store: Store): Store => watching.wrap?.(store) ?? store;
  return { ...original, createStore: (...args: Parameters<typeof original.createStore>) => watch(original.createStore(...args)),
    createStoreHandle: (...args: Parameters<typeof original.createStoreHandle>) => {
      const handle = original.createStoreHandle(...args);
      return { ...handle, live: watch(handle.live), store: watch(handle.store) };
    } };
});

const SIZES = ["few", "many"] as const, ORDERS = ["none", "settled", "contested"] as const;
type Size = typeof SIZES[number];
/** which orders a project holds: the project's alone, or that and the person's own */
type Kept = Order | "both";
// room for a slow machine that runs other files beside this one. no count depends on time.
const PREPARATION_TIMEOUT_MS = 600_000, COMMAND_TIMEOUT_MS = 300_000;

const DOCUMENT = "read project-vector/direction", CONFLICT = "read project-vector/conflict-record", TASK_LIST = "read work-item/task-list",
  OWN = "read user-vector/direction";

interface CountedCommand {
  readonly name: string;
  readonly args: readonly string[];
  /** where it runs, the primary checkout when left out */
  readonly at?: (project: CountedProject) => string;
  /** what happened to the project inbox and to the order just before */
  readonly change?: keyof typeof CHANGES;
  /** what it prints in a project that keeps an order */
  readonly shows?: object;
  /** what the order adds to its queries, given those it makes in a project without one */
  readonly asks: Counts | ((bare: Counts) => Counts);
  /** what the order adds to its work, where that is small. the rest is the store's own for any record that it writes or syncs. */
  readonly works?: Counts;
  /** what two open conflicts and two more units being built add to the queries */
  readonly asksFurther: Counts;
  /** what it prints once the person has an order of their own too */
  readonly showsOwn?: object;
  /** what the person's own order adds to the queries, given those made for the project's alone. every session's start asks for it,
   * whether there is one or not. */
  readonly asksOwn: Counts | ((kept: Counts) => Counts);
}

const COMMANDS: readonly CountedCommand[] = [
  { name: "a command's start", args: ["inbox", "personal"], asks: {}, works: {}, asksFurther: {}, asksOwn: {} },
  { name: "a save", args: ["save"], change: "edited in the checkout", asksFurther: { [CONFLICT]: 4 },
    // the document is read as often as the project inbox saved beside it, and written once
    asks: bare => ({ [DOCUMENT]: bare["read project-inbox/inbox"] ?? 0, "batch project-vector/direction": 1, "read project-registry/identity": 1 }),
    asksOwn: kept => ({ [OWN]: kept[DOCUMENT] ?? 0, "batch user-vector/direction": 1 }) },
  { name: "a sync", args: ["sync"], change: "published from another clone", asks: { "list project-vector": 1, [DOCUMENT]: 1 }, asksFurther: { [CONFLICT]: 2 },
    asksOwn: { "list user-vector": 1, [OWN]: 1 } },
  { name: "a checkout's refresh after a change", args: ["inbox", "personal"], change: "stored by another checkout", asks: { [DOCUMENT]: 1 },
    works: { gitStarts: 2, objectsRead: 5, decodes: 1, metadataParses: 1, contentParses: 2 }, asksFurther: { [CONFLICT]: 2 }, asksOwn: { [OWN]: 1 } },
  { name: "arc status --project", args: ["status", "--project"], shows: { direction: { kind: "readable" } }, asks: { [DOCUMENT]: 1, [TASK_LIST]: 1 },
    works: { objectsRead: 8, decodes: 2, metadataParses: 1, contentParses: 2 }, asksFurther: { [CONFLICT]: 2, [TASK_LIST]: 2 }, asksOwn: {} },
  { name: "a session's start on a design unit", args: ["status", "--session-init"], at: unitCheckout, asks: { [DOCUMENT]: 1 },
    shows: { direction: { ok: true, value: { lines: [{ document: "project", title: "Under way" }], first: [] } } },
    showsOwn: { direction: { ok: true, value: { lines: [{ document: "personal", title: "Under way" }, { document: "project", title: "Under way" }], first: [] } } },
    works: { objectsRead: 5, decodes: 1, metadataParses: 1, contentParses: 1 }, asksFurther: { [CONFLICT]: 2 }, asksOwn: {} },
  { name: "a session's start with nothing in hand", args: ["status", "--session-init"], asks: { [DOCUMENT]: 1 },
    shows: { direction: { ok: true, value: { lines: [], first: [{ document: "project", unit: FIRST_UNIT }] } } },
    showsOwn: { direction: { ok: true, value: { lines: [], first: [{ document: "personal", unit: FIRST_UNIT }] } } },
    works: { objectsRead: 5, decodes: 1, metadataParses: 1, contentParses: 1 }, asksFurther: { [CONFLICT]: 2 }, asksOwn: {} },
];

interface CommandCount { readonly asked: Counts; readonly work: Counts }

/** count one command in a project that has nothing else left to do */
async function countCommand({ name, args, at, change, shows, showsOwn }: CountedCommand, project: CountedProject): Promise<CommandCount> {
  const title = `After-${name.replaceAll(/\W+/gu, "-")}`, made: string[] = [], shown = project.hasOwn ? showsOwn ?? shows : shows;
  await settleProject(project);
  if (change !== undefined) await CHANGES[change](project, title);
  watching.wrap = store => watchQueries(store, made);
  const { work, result } = await countWork(at?.(project) ?? project.root, args).finally(() => { watching.wrap = undefined; });
  if (change !== undefined) await expectChanged(project, title);
  if (shown !== undefined && project.order !== "none") expect(result).toMatchObject(shown);
  return { asked: tally(made), work };
}

/** leave out the queries about the order itself, since a project without one is asked for it too */
const withoutOrder = (asked: Counts): Counts => Object.fromEntries(Object.entries(asked).filter(([query]) => !query.includes(" project-vector")));

// the counts recorded for whole commands are held on Linux alone too
describe.skipIf(process.platform !== "linux").sequential("the reads that an order adds", () => {
  const projects = new Map<`${Size} ${Kept}`, CountedProject>();
  let fixture: Awaited<ReturnType<typeof createProjectionTimingTemplates>> | undefined;
  const projectOf = (size: Size, order: Kept): CountedProject => {
    const project = projects.get(`${size} ${order}`);
    if (project === undefined) throw new Error("The counted projects did not build");
    return project;
  };
  beforeAll(async () => {
    fixture = await createProjectionTimingTemplates(directionCountSizes);
    const templates = { few: fixture.baseline, many: fixture.archive };
    for (const size of SIZES) for (const order of ORDERS) projects.set(`${size} ${order}`, await countedProject(templates[size], order));
  }, PREPARATION_TIMEOUT_MS);
  afterAll(async () => {
    for (const cleanup of new Set([...projects.values()].map(project => project.cleanup))) await cleanup();
    await fixture?.cleanup();
  }, PREPARATION_TIMEOUT_MS);

  // the person's own order is added to these projects later, so what a command asks before that is kept
  const keptCounts = new Map<string, CommandCount>();
  async function countKept(size: Size, command: CountedCommand): Promise<CommandCount> {
    const key = `${size} ${command.name}`, counted = keptCounts.get(key) ?? await countCommand(command, projectOf(size, "settled"));
    keptCounts.set(key, counted);
    return counted;
  }

  /** count a command at one size, and take apart what the order adds and what the order's own open work adds to that */
  async function countAt(size: Size, command: CountedCommand) {
    const bare = await countCommand(command, projectOf(size, "none")), kept = await countKept(size, command);
    const contested = await countCommand(command, projectOf(size, "contested"));
    expect(bare.asked, "queries were watched").toHaveProperty("versionWithDocuments");
    return { bare: bare.asked, added: { order: { asked: beyond(kept.asked, withoutOrder(bare.asked)), work: beyond(kept.work, bare.work) },
      further: { asked: beyond(contested.asked, kept.asked), work: beyond(contested.work, kept.work) } } };
  }

  it("has 10 shipped units in one project and 1,000 in the other", async () => {
    const shipped = await Promise.all(SIZES.map(async size => {
      const listed = success(await projectOf(size, "settled").store.list({ family: "work-item", kind: "work-item/meta", filter: { locations: ["completed"] } }));
      return "records" in listed ? listed.records.length : listed.status;
    }));
    expect(shipped).toEqual([10, 1_000]);
  });

  it.each(COMMANDS)("are the same at both sizes in $name", async command => {
    const { bare, added } = await countAt("few", command), many = await countAt("many", command);
    expect.soft(many.added, "1,000 shipped units against 10").toEqual(added);
    // a read that is made for the order in every project would cancel out of the difference
    expect.soft(many.bare, "every query of a project without an order").toEqual(bare);
    expect.soft(added.order.asked, "queries for the order").toEqual(typeof command.asks === "function" ? command.asks(bare) : command.asks);
    if (command.works !== undefined) expect.soft(added.order.work, "work for the order").toEqual(command.works);
    expect.soft(added.further.asked, "queries for two conflicts and two more units being built").toEqual(command.asksFurther);
  }, COMMAND_TIMEOUT_MS);

  describe("with the person's own order beside it", () => {
    beforeAll(async () => {
      for (const size of SIZES) {
        for (const command of COMMANDS) await countKept(size, command);
        projects.set(`${size} both`, await withOwnOrder(projectOf(size, "settled")));
      }
    }, PREPARATION_TIMEOUT_MS);

    it.each(COMMANDS)("are the same at both sizes in $name", async command => {
      const countAdded = async (size: Size) => {
        const kept = await countKept(size, command), both = await countCommand(command, projectOf(size, "both"));
        return { kept: kept.asked, added: { asked: beyond(both.asked, kept.asked), work: beyond(both.work, kept.work) } };
      };
      const { kept, added } = await countAdded("few");
      expect.soft((await countAdded("many")).added, "1,000 shipped units against 10").toEqual(added);
      expect.soft(added.asked, "queries for the own order").toEqual(typeof command.asksOwn === "function" ? command.asksOwn(kept) : command.asksOwn);
    }, COMMAND_TIMEOUT_MS);
  });
});
