/** Injected boundary for effective review-method activity facts. */

import { z } from "zod";

import {
  resolveMethodActivation,
  type MethodActivationFilePort,
  type MethodActivationResolution,
} from "../../../lib/method-activation.js";
import type { ReviewMethodActivity } from "./assurance-schema.js";

/** Read-side port whose adapter owns method activation and override semantics. */
export interface ReviewMethodActivityPort {
  readReviewMethodActivity(): unknown;
}

/** Project method-file port bound to the closed review activity registry. */
export type ReviewMethodFilePort = MethodActivationFilePort;

/** Resolved method files plus the injected fact port consumed by routing. */
export interface BoundReviewMethodActivity {
  readonly activityPort: ReviewMethodActivityPort;
  readonly activations: {
    readonly selfReview: MethodActivationResolution;
  };
  readonly diagnostics: readonly string[];
}

/** One validated activity fact with rejected input paths. */
type ReviewMethodActivityResolution = {
  readonly activity: ReviewMethodActivity;
  readonly diagnostics: readonly string[];
};

/** Admit only a directly-populated record, so inherited values never supply facts. */
function recordAt(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null
    ? value as Record<string, unknown>
    : null;
}

/** Resolve registered method files and bind their booleans through the injected routing port. */
export function bindReviewMethodActivity(port: ReviewMethodFilePort): BoundReviewMethodActivity {
  const selfReview = resolveMethodActivation("code-review-author", port);
  const activity = { selfReview: selfReview.active };
  return {
    activityPort: { readReviewMethodActivity: () => activity },
    activations: { selfReview },
    diagnostics: [...selfReview.diagnostics].sort(),
  };
}

/** Resolve closed booleans without reading or interpreting method files. */
export function resolveReviewMethodActivity(port: ReviewMethodActivityPort): ReviewMethodActivityResolution {
  const diagnostics = new Set<string>();
  const observed = recordAt(port.readReviewMethodActivity());
  const record = observed ?? {};
  if (observed === null) diagnostics.add("activity");
  for (const key of Object.keys(record)) {
    if (key !== "selfReview") diagnostics.add(`activity.${key}`);
  }

  const selfReview = z.boolean().safeParse(record.selfReview);
  if (!selfReview.success) diagnostics.add("activity.selfReview");

  return {
    activity: {
      selfReview: selfReview.success ? selfReview.data : true,
    },
    diagnostics: [...diagnostics].sort(),
  };
}
