/**
 * User subcommand public surface.
 *
 * Keeps the stable `commands/user.ts` import path while the implementation is
 * split into smaller internal modules.
 */

export { runUserAdd } from "./user/add.js";
export {
  removeCurrentInboxEntry,
  unmarkCurrentInboxEntry,
  runUserInboxMutation,
  withLockedUserInbox,
  type RunUserInboxMutationOptions,
  type RunUserInboxMutationResult,
  type UserInboxMutationDependencies,
} from "./user/inbox-mutation.js";
export {
  type UserAddOptions,
  type UserIOContext,
  type UserInboxPostImage,
  type UserCloseOptions,
  type UserOpenOptions,
} from "./user/types.js";
