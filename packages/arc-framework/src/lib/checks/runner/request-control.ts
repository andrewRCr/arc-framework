/** own request-wide interruption while each selected check retains its facade lifetime */
import { sweepAbandonedCaptures } from "./capture-sweep.js";
import { prepareSelectedCheckExecution, type CheckExecutionAttempt, type CheckExecutionPreparation,
  type PreparedCheckExecution, type RetainedCheckExecution } from "./execution.js";

/** one invocation's runner attempts, including preparations that have no context yet */
export interface CheckRunnerRequestControl {
  readonly interrupted: boolean;
  readonly prepare: typeof prepareSelectedCheckExecution;
  finish(cancelPending: boolean): Promise<readonly RetainedCheckExecution[]>;
}

/** clock and cleanup boundaries for one request */
export interface CheckRunnerRequestControlOptions {
  readonly now?: () => number;
  readonly sweep?: typeof sweepAbandonedCaptures;
}

/** a repeat this close to the last counted interrupt is the same one, not a second request to stop */
const REPEATED_INTERRUPT_MS = 1000;
const INTERRUPTS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
/** a closed terminal can send no further interrupt, so ARC takes each next step itself after this long */
const UNATTENDED_STEP_MS = 30_000;

interface OwnedAttempt { attempt: CheckExecutionAttempt; completed: Promise<void>; complete(): void }

/** attach signal handling only when a configured runner is actually prepared */
export function createCheckRunnerRequestControl(options: CheckRunnerRequestControlOptions = {}): CheckRunnerRequestControl {
  return new RunnerRequestControl(options.now ?? (() => performance.now()), options.sweep ?? sweepAbandonedCaptures);
}

class RunnerRequestControl implements CheckRunnerRequestControl {
  private readonly active = new Set<OwnedAttempt>();
  private readonly retained: RetainedCheckExecution[] = [];
  private interruptedValue = false;
  private finished = false;
  private listening = false;
  private interrupts = 0;
  private interruptedAt = 0;
  private unattended: NodeJS.Timeout | undefined;
  private sweeping: Promise<void> | undefined;
  private readonly sweepStop = new AbortController();

  constructor(private readonly now: () => number, private readonly sweep: typeof sweepAbandonedCaptures) {}

  get interrupted(): boolean { return this.interruptedValue || this.finished; }

  readonly prepare: typeof prepareSelectedCheckExecution = (input, io) => {
    if (this.finished) throw new Error("Check request is closed; retry explicitly with a fresh request.");
    this.listen();
    this.sweeping ??= this.sweep({ adapter: input.configuration.argv, cwd: input.callerRoot, signal: this.sweepStop.signal })
      .catch(() => undefined);
    const attempt = prepareSelectedCheckExecution(input, io);
    const owned = ownAttempt(attempt);
    this.active.add(owned);
    if (this.interruptedValue) this.cancel(owned);
    const preparation = attempt.then(result => this.prepared(owned, result), (cause: unknown) => {
      this.remember(attempt.retained);
      this.release(owned);
      throw cause;
    });
    return Object.defineProperties(preparation, { planId: { value: attempt.planId },
      retained: { get: () => attempt.retained }, cancel: { value: () => attempt.cancel() },
      terminate: { value: () => { attempt.terminate(); } } }) as CheckExecutionAttempt;
  };

  async finish(cancelPending: boolean): Promise<readonly RetainedCheckExecution[]> {
    this.finished = true;
    if (cancelPending) {
      this.interruptedValue = true;
      for (const owned of this.active) this.cancel(owned);
    }
    try { await Promise.all([...this.active].map(owned => owned.completed)); }
    finally {
      this.sweepStop.abort();
      await this.sweeping;
      this.detach();
    }
    return [...new Map(this.retained.map(retained => [retained.planId, retained])).values()];
  }

  private prepared(owned: OwnedAttempt, result: CheckExecutionPreparation): CheckExecutionPreparation {
    if (result.status === "ready") return { status: "ready", execution: this.ownExecution(owned, result.execution) };
    if (result.status === "uncertain") this.remember(result.retained);
    this.release(owned);
    return result;
  }

  private ownExecution(owned: OwnedAttempt, execution: PreparedCheckExecution): PreparedCheckExecution {
    return Object.freeze({ ...execution, get observedOutcomes() { return execution.observedOutcomes; }, close: async () => {
      try {
        const closure = await execution.close();
        if (closure.status === "uncertain") this.remember(closure.retained);
        return closure;
      } catch (cause) { this.remember(owned.attempt.retained); throw cause; }
      finally { this.release(owned); }
    } });
  }

  private remember(retained: RetainedCheckExecution | undefined): void { if (retained !== undefined) this.retained.push(retained); }

  private release(owned: OwnedAttempt): void {
    this.active.delete(owned);
    owned.complete();
    if (this.active.size === 0 && !this.interruptedValue) this.detach();
  }

  private cancel(owned: OwnedAttempt): void { void owned.attempt.cancel().catch(() => undefined); }

  private readonly onSignal = (signal: NodeJS.Signals) => {
    // even as a repeat, a closed terminal means that nothing can interrupt ARC again
    if (signal === "SIGHUP") this.unattended ??= setInterval(() => { this.interrupt(signal); }, UNATTENDED_STEP_MS);
    const now = this.now();
    // npm passes on a signal that a terminal or a time limit already sent to its whole process group, so one arrives twice
    if (this.interrupts > 0 && now - this.interruptedAt < REPEATED_INTERRUPT_MS) return;
    this.interruptedAt = now;
    this.interrupt(signal);
  };

  private interrupt(signal: NodeJS.Signals): void {
    this.interruptedValue = true;
    this.sweepStop.abort();
    this.interrupts++;
    if (this.interrupts === 1) {
      process.stderr.write("Stopping checks; waiting for runner settlement. Interrupt again to stop local adapters.\n");
      for (const owned of this.active) this.cancel(owned);
    } else if (this.interrupts === 2) {
      process.stderr.write("Stopping local adapters; retained inputs may require provider recovery. Interrupt again to exit without waiting.\n");
      for (const owned of this.active) owned.attempt.terminate();
    } else {
      // uncertain closures already left the active set; their recovery would otherwise print only after exit
      const plans = new Set([...this.retained.map(retained => retained.planId),
        ...[...this.active].flatMap(owned => owned.attempt.retained === undefined ? [] : [owned.attempt.retained.planId])]);
      process.stderr.write(`Exiting without settlement; inspect and settle retained plans before retrying: ${[...plans].join(", ") || "none recorded"}.\n`);
      this.detach();
      process.kill(process.pid, signal);
    }
  }

  // a closed terminal or reader must not end the process while an adapter still uses captured inputs
  private readonly onOutputError = () => undefined;

  private listen(): void {
    if (this.listening) return;
    this.listening = true;
    for (const signal of INTERRUPTS) process.on(signal, this.onSignal);
    for (const stream of [process.stdout, process.stderr]) stream.on("error", this.onOutputError);
  }

  private detach(): void {
    if (!this.listening) return;
    this.listening = false;
    clearInterval(this.unattended);
    for (const signal of INTERRUPTS) process.off(signal, this.onSignal);
    for (const stream of [process.stdout, process.stderr]) stream.off("error", this.onOutputError);
  }
}

function ownAttempt(attempt: CheckExecutionAttempt): OwnedAttempt {
  let complete: () => void = () => undefined;
  const completed = new Promise<void>(resolve => { complete = resolve; });
  return { attempt, completed, complete };
}
