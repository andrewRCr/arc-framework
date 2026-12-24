# Inbound

## Inbound

### `[ ]` **Prove that abandoning an Errand returns an entry another clone routed into it**

- _Created:_ `2026-12-23`
- _Id:_ `d12a933d`

- _Observation:_ `runErrandAbandonHandler` plans what to give back (`prepareHandlerErrandReturn`) before anything
  pulls. If another clone has routed an entry into the Errand, the later pull brings it in, and it is archived with
  the Errand while the message says "retained its capture". No inbox or queue shows it again; only `arc inbox` on the
  ended Errand lists it. An entry edited in the other clone fares the same way: the old text comes back and the new
  text is archived. Read in the code, not reproduced; no test covers it.

- _Approach:_ Task 3.4.b has a full abandon observe the description it planned from and go again when it moved, which
  should settle both. Add the two cases to its tests, with the change arriving through the abandon's own pull: an
  entry the plan never saw is returned, and an edited one comes back with its new text.

- _Captured during:_ a read-through of the Errand commands on 2026-12-23.
