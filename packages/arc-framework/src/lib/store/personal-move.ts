/** invocation authority for copying a state's published personal records */

/** an interactive answer to the copy question for one effective address */
export type PersonalMoveQuestion = (address: string) => Promise<boolean>;

/** the explicit answer or terminal question for a copy */
export interface PersonalMoveAuthority {
  publish?: "publish";
  ask?: PersonalMoveQuestion;
}
