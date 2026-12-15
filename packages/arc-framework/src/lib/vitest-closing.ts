/** Public controller closing shared by supported test execution paths. */
import type { Vitest } from "vitest/node";
import type { PortabilityRecordWriter } from "./portability-record.js";

type ClosingController = Pick<Vitest, "close"> & {
  readonly logger: Pick<Vitest["logger"], "error" | "printError" | "printUnhandledErrors">;
  readonly state: Pick<Vitest["state"], "getUnhandledErrors">;
};

/**
 * Close a controller and preserve execution failures while observing final cleanup.
 * @param controller - Public controller closing, logging, and final-state surfaces
 * @param record - optional collector of native close rejections and diagnostics
 * @returns Completion after closing and final error inspection
 */
export async function closeVitestController(
  controller: ClosingController, record?: PortabilityRecordWriter,
): Promise<void> {
  try { await closeController(controller, record); }
  catch (error) {
    record?.captureThrown(error, "close");
    throw error;
  }
}

async function closeController(controller: ClosingController, record?: PortabilityRecordWriter): Promise<void> {
  const original = controller.logger.error;
  const closing = { logged: false, record };
  controller.logger.error = (...values: unknown[]): void => {
    closing.logged = true;
    // Vitest logs a diagnostic with the actual rejection as its second argument
    if (values.length > 0) closing.record?.addError("close", values.length > 1 ? values[1] : values[0]);
    original.apply(controller.logger, values);
  };
  try { await controller.close(); }
  catch (error) {
    record?.addError("close", error);
    // formatting a caught close error can also call logger.error several times
    closing.record = undefined;
    process.exitCode ||= 1;
    controller.logger.printError(error);
  } finally { controller.logger.error = original; }
  if (closing.logged) process.exitCode ||= 1;
  const errors = controller.state.getUnhandledErrors();
  if (errors.length > 0) {
    process.exitCode ||= 1;
    controller.logger.printUnhandledErrors(errors);
  }
}
