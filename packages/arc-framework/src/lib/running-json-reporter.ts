/** Vitest's JSON report, rewritten as each file finishes, so a run stopped partway keeps the results it had */
import { rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { JsonReporter, type JsonOptions, type TestModule, type TestSpecification } from "vitest/node";

/**
 * reports the files finished so far and names the rest in `unfinishedFiles`, which a completed run leaves empty.
 * it writes where `--outputFile` says, as the built-in reporter does.
 */
export default class RunningJsonReporter extends JsonReporter {
  private readonly finished: TestModule[] = [];
  private readonly unfinished = new Set<string>();
  private lastWrite: Promise<void> = Promise.resolve();

  constructor(options: JsonOptions = {}) { super(options); }

  async onTestRunStart(specifications: readonly TestSpecification[]): Promise<void> {
    const { shard, sequence } = this.ctx.config;
    // vitest announces the whole selection and only then divides it, with this same sequencer
    const own = shard === undefined ? specifications : await new sequence.sequencer(this.ctx).shard([...specifications]);
    for (const { moduleId } of own) this.unfinished.add(moduleId);
    return this.writeProgress();
  }

  onTestModuleEnd(module: TestModule): Promise<void> {
    this.finished.push(module);
    this.unfinished.delete(module.moduleId);
    return this.writeProgress();
  }

  // the modules here include any a crashed worker left partway, so none of them counts as finished
  override onTestRunEnd(modules: readonly TestModule[]): Promise<void> {
    return this.writeAfterLast(modules);
  }

  override async writeReport(report: string): Promise<void> {
    const { outputFile, root } = this.ctx.config;
    if (typeof outputFile !== "string") throw new Error("Name the running report's file with --outputFile.");
    const path = resolve(root, outputFile);
    const content = JSON.stringify({ ...JSON.parse(report) as object, unfinishedFiles: [...this.unfinished] });
    // a stop during a plain write would leave half a report, so the last whole one stays until the next is complete
    await writeFile(`${path}.partial`, content, "utf8");
    await rename(`${path}.partial`, path);
  }

  // the next write makes up for one that failed, such as while another program held the file, so only the last can fail a run
  private async writeProgress(): Promise<void> {
    try {
      await this.writeAfterLast(this.finished);
    } catch (error) {
      this.ctx.logger.warn(`Could not update the running report. ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // files can finish together, and two writes at once would share the partial file
  private writeAfterLast(modules: readonly TestModule[]): Promise<void> {
    const write = this.lastWrite.then(() => super.onTestRunEnd(modules));
    this.lastWrite = write.catch(() => undefined);
    return write;
  }
}
