export const frontlineResolverBoundaryV1 = {
  bytes: "{\"candidateId\":\"sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635\",\"candidateSubjectDigest\":\"sha256:4b187bf30f42d972a1b5e13ff2681a0115fabf7af4a032cf0c5dfc3478a15633\",\"deliveryReviewTermini\":[],\"locus\":\"candidate-review-pending\",\"mode\":\"integration-boundary\",\"nextAction\":{\"authorizationRequest\":{\"changeSet\":{\"activity\":{\"frontlineReview\":true,\"selfReview\":true},\"assurance\":{\"workClass\":\"none\",\"workContext\":\"errand\"},\"changeDeterminacy\":\"atomic\",\"changeSetState\":\"known\",\"contentKind\":\"code-bearing\",\"ownership\":\"self\",\"reviewRisk\":\"routine\",\"schemaVersion\":1,\"surfaceAuthority\":\"ordinary\"},\"invocation\":{\"mode\":\"force\"},\"schemaVersion\":1,\"target\":{\"baseRef\":\"main\",\"diffBaseSha\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"kind\":\"change-set\"}},\"command\":\"arc review frontline resolve -\",\"interactionText\":\"Run the offered review.\",\"kind\":\"continue-pre-publication-review\",\"request\":{\"changeSet\":{\"activity\":{\"frontlineReview\":true,\"selfReview\":true},\"assurance\":{\"workClass\":\"none\",\"workContext\":\"errand\"},\"changeDeterminacy\":\"atomic\",\"changeSetState\":\"known\",\"contentKind\":\"code-bearing\",\"ownership\":\"self\",\"reviewRisk\":\"routine\",\"schemaVersion\":1,\"surfaceAuthority\":\"ordinary\"},\"invocation\":{\"mode\":\"inherit\"},\"schemaVersion\":1,\"target\":{\"baseRef\":\"main\",\"diffBaseSha\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"kind\":\"change-set\"}}},\"policy\":null,\"reservation\":null,\"schemaVersion\":1,\"terminus\":null,\"workUnit\":\"example\"}",
  expected: {
    schemaVersion: 1,
    mode: "integration-boundary",
    workUnit: "example",
    candidateId: "sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635",
    candidateSubjectDigest: "sha256:4b187bf30f42d972a1b5e13ff2681a0115fabf7af4a032cf0c5dfc3478a15633",
    terminus: null,
    deliveryReviewTermini: [],
    locus: "candidate-review-pending",
    nextAction: {
      kind: "continue-pre-publication-review",
      authorizationRequest: {
        schemaVersion: 1,
        changeSet: {
          activity: {
            frontlineReview: true,
            selfReview: true
          },
          assurance: {
            workClass: "none",
            workContext: "errand"
          },
          changeDeterminacy: "atomic",
          changeSetState: "known",
          contentKind: "code-bearing",
          ownership: "self",
          reviewRisk: "routine",
          schemaVersion: 1,
          surfaceAuthority: "ordinary"
        },
        invocation: {
          mode: "force"
        },
        target: {
          kind: "change-set",
          baseRef: "main",
          diffBaseSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          headSha: "cccccccccccccccccccccccccccccccccccccccc"
        }
      },
      request: {
        schemaVersion: 1,
        changeSet: {
          activity: {
            frontlineReview: true,
            selfReview: true
          },
          assurance: {
            workClass: "none",
            workContext: "errand"
          },
          changeDeterminacy: "atomic",
          changeSetState: "known",
          contentKind: "code-bearing",
          ownership: "self",
          reviewRisk: "routine",
          schemaVersion: 1,
          surfaceAuthority: "ordinary"
        },
        invocation: {
          mode: "inherit"
        },
        target: {
          kind: "change-set",
          baseRef: "main",
          diffBaseSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          headSha: "cccccccccccccccccccccccccccccccccccccccc"
        }
      },
      command: "arc review frontline resolve -",
      interactionText: "Run the offered review."
    },
    policy: null,
    reservation: null
  },
} as const;

export const frontlineResolverBoundaryV2 = {
  bytes: "{\"candidateId\":\"sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635\",\"candidateSubjectDigest\":\"sha256:4b187bf30f42d972a1b5e13ff2681a0115fabf7af4a032cf0c5dfc3478a15633\",\"deliveryReviewTermini\":[],\"locus\":\"candidate-review-pending\",\"mode\":\"integration-boundary\",\"nextAction\":{\"authorizationRequest\":{\"changeSet\":{\"activity\":{\"frontlineReview\":true,\"selfReview\":true},\"assurance\":{\"workClass\":\"none\",\"workContext\":\"errand\"},\"changeDeterminacy\":\"atomic\",\"changeSetState\":\"known\",\"contentKind\":\"code-bearing\",\"ownership\":\"self\",\"reviewRisk\":\"routine\",\"schemaVersion\":1,\"surfaceAuthority\":\"ordinary\"},\"invocation\":{\"mode\":\"force\"},\"schemaVersion\":1,\"target\":{\"baseRef\":\"main\",\"diffBaseSha\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"kind\":\"change-set\"}},\"command\":\"arc review frontline resolve -\",\"interactionText\":\"Run the offered review.\",\"kind\":\"continue-pre-publication-review\",\"request\":{\"changeSet\":{\"activity\":{\"frontlineReview\":true,\"selfReview\":true},\"assurance\":{\"workClass\":\"none\",\"workContext\":\"errand\"},\"changeDeterminacy\":\"atomic\",\"changeSetState\":\"known\",\"contentKind\":\"code-bearing\",\"ownership\":\"self\",\"reviewRisk\":\"routine\",\"schemaVersion\":1,\"surfaceAuthority\":\"ordinary\"},\"invocation\":{\"mode\":\"inherit\"},\"schemaVersion\":1,\"target\":{\"baseRef\":\"main\",\"diffBaseSha\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"kind\":\"change-set\"}}},\"reservation\":null,\"schemaVersion\":2,\"terminus\":null,\"workUnit\":\"example\"}",
  expected: {
    schemaVersion: 2,
    mode: "integration-boundary",
    workUnit: "example",
    candidateId: "sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635",
    candidateSubjectDigest: "sha256:4b187bf30f42d972a1b5e13ff2681a0115fabf7af4a032cf0c5dfc3478a15633",
    terminus: null,
    deliveryReviewTermini: [],
    locus: "candidate-review-pending",
    nextAction: {
      kind: "continue-pre-publication-review",
      authorizationRequest: {
        schemaVersion: 1,
        changeSet: {
          activity: {
            frontlineReview: true,
            selfReview: true
          },
          assurance: {
            workClass: "none",
            workContext: "errand"
          },
          changeDeterminacy: "atomic",
          changeSetState: "known",
          contentKind: "code-bearing",
          ownership: "self",
          reviewRisk: "routine",
          schemaVersion: 1,
          surfaceAuthority: "ordinary"
        },
        invocation: {
          mode: "force"
        },
        target: {
          kind: "change-set",
          baseRef: "main",
          diffBaseSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          headSha: "cccccccccccccccccccccccccccccccccccccccc"
        }
      },
      request: {
        schemaVersion: 1,
        changeSet: {
          activity: {
            frontlineReview: true,
            selfReview: true
          },
          assurance: {
            workClass: "none",
            workContext: "errand"
          },
          changeDeterminacy: "atomic",
          changeSetState: "known",
          contentKind: "code-bearing",
          ownership: "self",
          reviewRisk: "routine",
          schemaVersion: 1,
          surfaceAuthority: "ordinary"
        },
        invocation: {
          mode: "inherit"
        },
        target: {
          kind: "change-set",
          baseRef: "main",
          diffBaseSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          headSha: "cccccccccccccccccccccccccccccccccccccccc"
        }
      },
      command: "arc review frontline resolve -",
      interactionText: "Run the offered review."
    },
    reservation: null
  },
} as const;

export const frontlineRespondBoundaryV1 = {
  bytes: "{\"candidateId\":\"sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635\",\"candidateSubjectDigest\":\"sha256:4b187bf30f42d972a1b5e13ff2681a0115fabf7af4a032cf0c5dfc3478a15633\",\"deliveryReviewTermini\":[],\"locus\":\"candidate-fix-pending\",\"mode\":\"integration-boundary\",\"nextAction\":{\"command\":\"arc review respond -\",\"interactionText\":\"Respond to the finding.\",\"kind\":\"continue-pre-publication-review\",\"responseOperationId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"responseSource\":{\"kind\":\"frontline\",\"outcomeRef\":\"  arc-review-source:v1:frontline:sha256%3Ab86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2:git-common%3Areview-gate%2Foutcomes%2Ffrontline-outcome-534e67558b4c9c2f2de3938ffb9a152656eb069cbd81b62c1e9b4fc16060d8e5.json%231  \"}},\"policy\":null,\"reservation\":null,\"schemaVersion\":1,\"terminus\":null,\"workUnit\":\"example\"}",
  expected: {
    schemaVersion: 1,
    mode: "integration-boundary",
    workUnit: "example",
    candidateId: "sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635",
    candidateSubjectDigest: "sha256:4b187bf30f42d972a1b5e13ff2681a0115fabf7af4a032cf0c5dfc3478a15633",
    terminus: null,
    deliveryReviewTermini: [],
    locus: "candidate-fix-pending",
    nextAction: {
      kind: "continue-pre-publication-review",
      responseOperationId: "sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2",
      responseSource: {
        kind: "frontline",
        outcomeRef: "arc-review-source:v1:frontline:sha256%3Ab86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2:git-common%3Areview-gate%2Foutcomes%2Ffrontline-outcome-534e67558b4c9c2f2de3938ffb9a152656eb069cbd81b62c1e9b4fc16060d8e5.json%231"
      },
      command: "arc review respond -",
      interactionText: "Respond to the finding."
    },
    policy: null,
    reservation: null
  },
} as const;

export const frontlineRespondBoundaryV2 = {
  bytes: "{\"candidateId\":\"sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635\",\"candidateSubjectDigest\":\"sha256:4b187bf30f42d972a1b5e13ff2681a0115fabf7af4a032cf0c5dfc3478a15633\",\"deliveryReviewTermini\":[],\"locus\":\"candidate-fix-pending\",\"mode\":\"integration-boundary\",\"nextAction\":{\"command\":\"arc review respond -\",\"interactionText\":\"Respond to the finding.\",\"kind\":\"continue-pre-publication-review\",\"responseOperationId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"responseSource\":{\"kind\":\"frontline\",\"outcomeRef\":\"  arc-review-source:v2:%7B%22repositoryId%22%3A%22123e4567-e89b-42d3-a456-426614174099%22%2C%22workItem%22%3A%7B%22type%22%3A%22work-item%22%2C%22name%22%3A%22example%22%2C%22uid%22%3A%22123e4567-e89b-42d3-a456-426614174003%22%7D%2C%22operationId%22%3A%22sha256%3Ab86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2%22%2C%22kind%22%3A%22frontline%22%2C%22durableRef%22%3A%22sha256%3Ab86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2%22%7D  \"}},\"reservation\":null,\"schemaVersion\":2,\"terminus\":null,\"workUnit\":\"example\"}",
  expected: {
    schemaVersion: 2,
    mode: "integration-boundary",
    workUnit: "example",
    candidateId: "sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635",
    candidateSubjectDigest: "sha256:4b187bf30f42d972a1b5e13ff2681a0115fabf7af4a032cf0c5dfc3478a15633",
    terminus: null,
    deliveryReviewTermini: [],
    locus: "candidate-fix-pending",
    nextAction: {
      kind: "continue-pre-publication-review",
      responseOperationId: "sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2",
      responseSource: {
        kind: "frontline",
        outcomeRef: "arc-review-source:v2:%7B%22repositoryId%22%3A%22123e4567-e89b-42d3-a456-426614174099%22%2C%22workItem%22%3A%7B%22type%22%3A%22work-item%22%2C%22name%22%3A%22example%22%2C%22uid%22%3A%22123e4567-e89b-42d3-a456-426614174003%22%7D%2C%22operationId%22%3A%22sha256%3Ab86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2%22%2C%22kind%22%3A%22frontline%22%2C%22durableRef%22%3A%22sha256%3Ab86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2%22%7D"
      },
      command: "arc review respond -",
      interactionText: "Respond to the finding."
    },
    reservation: null
  },
} as const;

export const frontlinePolicyBoundaryV1 = {
  bytes: "{\"candidateId\":\"sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635\",\"candidateSubjectDigest\":\"sha256:4b187bf30f42d972a1b5e13ff2681a0115fabf7af4a032cf0c5dfc3478a15633\",\"deliveryReviewTermini\":[],\"locus\":\"candidate-review-pending\",\"mode\":\"integration-boundary\",\"nextAction\":{\"command\":\"arc review pre-publication example --resume opaque-token\",\"interactionText\":\"Resume pre-publication review.\",\"kind\":\"continue-pre-publication-review\"},\"policy\":{\"diagnostics\":[],\"mode\":\"review-resolve\",\"nextAction\":\"none\",\"payload\":{\"attemptedSources\":[],\"consumedPass\":false,\"lane\":\"frontline\",\"reason\":\"invocation-skip\",\"scope\":\"whole-target\"},\"schemaVersion\":1,\"state\":\"skipped\"},\"reservation\":null,\"schemaVersion\":1,\"terminus\":null,\"workUnit\":\"example\"}",
  expected: {
    schemaVersion: 1,
    mode: "integration-boundary",
    workUnit: "example",
    candidateId: "sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635",
    candidateSubjectDigest: "sha256:4b187bf30f42d972a1b5e13ff2681a0115fabf7af4a032cf0c5dfc3478a15633",
    terminus: null,
    deliveryReviewTermini: [],
    locus: "candidate-review-pending",
    nextAction: {
      kind: "continue-pre-publication-review",
      command: "arc review pre-publication example --resume opaque-token",
      interactionText: "Resume pre-publication review."
    },
    policy: {
      schemaVersion: 1,
      mode: "review-resolve",
      diagnostics: [],
      state: "skipped",
      nextAction: "none",
      payload: {
        lane: "frontline",
        scope: "whole-target",
        consumedPass: false,
        attemptedSources: [],
        reason: "invocation-skip"
      }
    },
    reservation: null
  },
} as const;

export const bothLanesReplayV1 = {
  bytes:
    "eyJmcm9udGxpbmVDZWlsaW5nSGVhZFNoYSI6IjExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTEiLCJsYW5lcyI6eyJmcm9udGxpbmUiOnsiY2VpbGluZ092ZXJyaWRlIjp7ImV4aGF1c3RlZFBhc3NDb3VudCI6MSwibmV4dFBhc3MiOjJ9LCJzY29wZU1vZGUiOiJ3aG9sZS10YXJnZXQifSwic3RhbmRhcmQiOnsiY2VpbGluZ092ZXJyaWRlIjp7ImV4aGF1c3RlZFBhc3NDb3VudCI6MiwibmV4dFBhc3MiOjN9LCJzY29wZU1vZGUiOiJ3aG9sZS10YXJnZXQifX19",
  version: 1,
  expected: {
    lanes: {
      frontline: {
        scopeMode: "whole-target",
        ceilingOverride: {
          exhaustedPassCount: 1,
          nextPass: 2
        }
      },
      standard: {
        scopeMode: "whole-target",
        ceilingOverride: {
          exhaustedPassCount: 2,
          nextPass: 3
        }
      }
    },
    frontlineCeilingHeadSha: "1111111111111111111111111111111111111111"
  },
} as const;

export const bothLanesReplayV2 = {
  bytes:
    "eyJmcm9udGxpbmVDZWlsaW5nSGVhZFNoYSI6IjExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTExMTEiLCJsYW5lcyI6eyJmcm9udGxpbmUiOnsiY2VpbGluZ092ZXJyaWRlIjp7ImV4aGF1c3RlZFBhc3NDb3VudCI6MSwibmV4dFBhc3MiOjJ9LCJzY29wZU1vZGUiOiJ3aG9sZS10YXJnZXQifSwic3RhbmRhcmQiOnsiY2VpbGluZ092ZXJyaWRlIjp7ImV4aGF1c3RlZFBhc3NDb3VudCI6MiwibmV4dFBhc3MiOjN9LCJzY29wZU1vZGUiOiJ3aG9sZS10YXJnZXQifX19",
  version: 2,
  expected: {
    lanes: {
      frontline: {
        scopeMode: "whole-target",
        ceilingOverride: {
          exhaustedPassCount: 1,
          nextPass: 2
        }
      },
      standard: {
        scopeMode: "whole-target",
        ceilingOverride: {
          exhaustedPassCount: 2,
          nextPass: 3
        }
      }
    },
    frontlineCeilingHeadSha: "1111111111111111111111111111111111111111"
  },
} as const;
