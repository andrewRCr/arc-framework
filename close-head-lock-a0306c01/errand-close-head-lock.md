## Description

### `[ ]` **Keep an Errand close from locking another checkout's HEAD**

- _Created:_ `2026-12-17`
- _Id:_ `3dc20f42`

- _Observation:_ On 2026-12-17 a commit in the `ci-cross-platform-hardening` checkout failed with "cannot lock ref 'HEAD' … HEAD.lock: File exists". The lock file held `{"kind":"arc-errand-close-head-lock","slug":"comment-style-config-kernel",…}` and named that design unit's checkout as its `checkoutPath`: another session's `arc errand close` for `comment-style-config-kernel` had locked HEAD in a checkout the Errand does not own. It cleared in about 10 s and the commit's retry succeeded. While any session closes an Errand, a commit, switch or close in another registered checkout can fail this way, with nothing in the error naming the Errand close.
- _Approach:_ Find why the close's HEAD lock lands in a checkout other than the Errand's own (a locus lookup resolving to the wrong checkout, or a lock taken across checkouts), and lock only the Errand's checkout.
- _Captured during:_ `ci-cross-platform-hardening` Task 4.5.e's commit
