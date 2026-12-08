## Inbound

### `[ ]` **Review each member of a private delivery plan locally before publication**
- _Shapes:_ `the re-scope: how a stack member is reviewed (a fresh read bound to its head, as for any change)`
- _Created:_ `2026-12-08`
- _Id:_ `7e76ab20`
- _Routed from:_ 7d451782-42e6-490a-a552-8cca44a728c8 § Inbound

- _Observation:_ with local review as the shipped default and no hosted source, a work unit that has a private
  delivery plan is blocked before publication, where today's empty source list lets it publish. `resolveReviewPolicy`
  returns `ready / local-prepare` for the selected member, and `arc review local prepare` refuses a member selector
  without a delivery admission (`LocalPrepareRequestSchema`: `memberHeadObjectId` requires `deliveryAdmission`);
  `validateLocalDeliveryAdmission` needs a stored delivery reservation and a matching status action, neither of which
  exists before the first publication. Without the selector the review binds to the work unit as a whole.

- _Observation:_ reviewing the plan's last member alone would not cover the others. `deriveDeliveryMaterialization`
  sets each member's base to its predecessor's head, so a defect introduced by an earlier member is outside the last
  member's diff, and `selectDeliveryReviewMember` targets the last member whenever no frontline pass is owed.

- _Scope:_ `local-review-default` accepts the block with a remedy and builds nothing else for it: the refusal names
  the setting, and `arc init` says a project that uses delivery plans turns code review off or names a hosted source
  first until this lands. For such a project it is a regression. Traced at `a6cb1bece0`.

- _Captured during:_ `local-review-default` draft-design, design review (fresh loop, pass 1), 2026-12-08.

