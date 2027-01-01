## Description

### `[ ]` **Give a second design unit's own path in a checkout that shares its slug**

- _Created:_ `2026-12-28`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`
- _Id:_ `34e50607`

When two machines create units with the same name before syncing, someone asking about the other unit from their own
checkout can be shown their own file path.

- _Observation:_ in a design unit's checkout, the paths ARC works out for a second live design unit with the same slug
  are the checkout's own, so a command can name this unit's metadata file while answering about the other one. The
  projection lays the second unit's files under `.arc/active/in-flight/design-units/<slug>/`, because it compares UIDs.
  `workItemLayoutPlacement` (`lib/store/lifecycle-storage.ts`) compares the slug alone, and its callers pass no UID.
  Two machines must each create the slug before either syncs. Reproduced on 2026-12-28 with a checkout whose marker
  holds a UID: the second unit's metadata was laid in flight, and `workItemArtifactPath` answered
  `.arc/active/current/meta-<slug>.md`.

- _Approach:_ pass the owner's UID through `workItemArtifactPath` and `workItemLayoutPlacement`, and compare it with the
  marker's, which `ProjectionCheckoutContext` already holds. Most callers have the record's owner in hand; a few pass
  only a slug and keep today's answer. Test both units' paths in one checkout.

- _Captured during:_ `checkout-own-item-kind`, which made the same function compare the item's kind.
