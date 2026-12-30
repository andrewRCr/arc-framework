/** Native configured specification discovery before test admission or runtime preparation. */
import type { PortabilityRecordWriter } from "./portability-record.js";
import { closeVitestController } from "./vitest-closing.js";
import { createVitest, type TestSpecification, type Vitest, type CliOptions } from "vitest/node";

/** No configured test specification matches the requested selection. */
export class EmptyVitestSelectionError extends Error {
  constructor() {
    super("No configured test specifications match the selection.");
    this.name = "EmptyVitestSelectionError";
  }
}

/** One initialized controller and its configured native selection. */
export interface VitestSelection {
  readonly controller: Vitest;
  readonly specifications: TestSpecification[];
  readonly requiresRuntime: boolean;
}

/**
 * Initialize native reporting once and discover without executing setups or workers.
 * @param filters - Native package-relative filename filters
 * @param options - Parsed native options
 * @param selectInitial - Optional asynchronous refinement using the owning controller before native pre-parsing
 * @param createController - Native controller creation boundary
 * @param record - optional observer of the controller's collected state
 * @returns Controller and configured selection for the caller's owning execution
 */
export async function discoverVitestSelection(
  filters: string[], options: CliOptions,
  selectInitial?: (specifications: TestSpecification[], controller: Vitest) =>
    TestSpecification[] | Promise<TestSpecification[]>,
  createController: typeof createVitest = createVitest,
  record?: PortabilityRecordWriter,
): Promise<VitestSelection> {
  process.env.TEST = "true";
  process.env.VITEST = "true";
  process.env.NODE_ENV ??= "test";
  const normalized = normalizeVitestOptions(filters, options);
  const controller = await createController("test", normalized);
  record?.track(controller.state);
  try {
    applyProjectCliExclusions(controller, normalized.cliExclude ?? []);
    await controller.standalone();
    let specifications = await controller.getRelevantTestSpecifications(filters);
    if (selectInitial !== undefined) specifications = await selectInitial(specifications, controller);
    if (controller.config.experimental.preParse) {
      const modules = await controller.experimental_parseSpecifications(specifications);
      const failed = modules.filter((module) => module.errors().length > 0);
      for (const module of failed) {
        controller.logger.error(`Parsing ${module.moduleId} failed:`);
        for (const error of module.errors()) controller.logger.printError(error, { project: module.project });
      }
      if (failed.length > 0) throw new Error("Native test specification parsing failed.");
      specifications = specifications.filter((specification) => !isNativeSkippedSpecification(specification));
    }
    if (specifications.length === 0) throw new EmptyVitestSelectionError();
    return { controller, specifications, requiresRuntime: specifications.some(({ project }) =>
      project.name !== "unit" && project.name !== "unit-mocks") };
  } catch (error) {
    record?.captureThrown(error);
    await closeVitestController(controller, record);
    throw error;
  }
}

function applyProjectCliExclusions(controller: Vitest, exclusions: readonly string[]): void {
  // Inline projects omit cliExclude from native CLI inheritance. Preserve their
  // configured exclusions and let the native globber apply the requested patterns.
  // A project without its own exclusions shares Vitest's default array with every later controller, so replace it.
  for (const { config } of controller.projects) config.exclude = [...new Set([...config.exclude, ...exclusions])];
}

function isNativeSkippedSpecification({ testModule }: TestSpecification): boolean {
  if (testModule === undefined) return false;
  // Vitest's start predicate reads this native field; its public declaration omits it.
  if (!("task" in testModule) || typeof testModule.task !== "object" || testModule.task === null
    || !("mode" in testModule.task) || typeof testModule.task.mode !== "string") {
    throw new Error("Native pre-parsed module does not expose a task mode.");
  }
  return testModule.task.mode === "skip";
}

/**
 * Mirror native run-mode option normalization before controller configuration.
 *
 * Snapshots are never written unless the command line asks: Vitest would otherwise decide from `UPDATE_SNAPSHOT`
 * and its CI detection, so the same run could rewrite or add snapshots and pass where another fails.
 * @param filters - Native filename filters, including supported line suffixes
 * @param options - Parsed native CLI options
 * @returns Options for public controller creation
 */
export function normalizeVitestOptions(filters: string[], options: CliOptions): CliOptions {
  const { exclude, ...normalized } = options;
  return { ...normalized, watch: options.run ? false : options.watch,
    update: options.update === undefined || options.update === false ? "none" : options.update,
    ...(exclude === undefined ? {} : { cliExclude: exclude }),
    ...(filters.some((filter) => filter.includes(":")) && options.includeTaskLocation === undefined
      ? { includeTaskLocation: true } : {}) };
}
