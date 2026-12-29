/** Supply a design unit's private delivery intent before it enters Candidate review. */
import type { GitExec } from "../../../src/lib/git/exec.js";
import { RepositoryGitCommonStatePublisher } from "../../../src/lib/git-common-state.js";
import { RepositoryDeliveryPlanStore } from "../../../src/lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../../src/lib/delivery/plan.js";
import { deliveryStackPlanForWorkUnitFixture } from "../../fixtures/delivery-plan.js";

export async function seedPrivateDeliveryPlan(cwd: string, exec: GitExec, name: string) {
  const plan = deliveryStackPlanForWorkUnitFixture(name);
  const plans = new RepositoryDeliveryPlanStore(new RepositoryGitCommonStatePublisher(exec, cwd), DeliveryPlanV1Codec);
  const result = await plans.publishCurrent(plan.planId, plan, null);
  if (result.status === "refused") throw new Error(JSON.stringify(result));
  return plan;
}
