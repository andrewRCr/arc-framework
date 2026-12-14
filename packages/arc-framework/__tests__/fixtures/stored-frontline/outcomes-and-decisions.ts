export const frontlineCleanOutcome = {
  bytes: "{\"schemaVersion\":1,\"attemptId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"lane\":\"frontline\",\"lineage\":{\"kind\":\"head-bound\",\"vehicleKind\":\"review-target\",\"vehicleIdentity\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\"},\"logicalPass\":1,\"retryGeneration\":0,\"source\":{\"sourceId\":\"coderabbit-cli\",\"kind\":\"frontline\"},\"target\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"kind\":\"change-set\",\"repositoryId\":\"123e4567-e89b-42d3-a456-426614174099\",\"baseRef\":\"main\",\"diffBaseSha\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\",\"diffBaseTree\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"headTree\":\"dddddddddddddddddddddddddddddddddddddddd\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\"},\"requestedCoverage\":\"complete\",\"effectiveCoverage\":\"complete\",\"outcome\":\"clean\",\"findings\":[],\"endedAt\":\"2026-10-19T13:00:00Z\",\"frontline\":{\"admission\":{\"schemaVersion\":1,\"operationId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"lineage\":{\"kind\":\"head-bound\",\"vehicleKind\":\"review-target\",\"vehicleIdentity\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\"},\"target\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"kind\":\"change-set\",\"repositoryId\":\"123e4567-e89b-42d3-a456-426614174099\",\"baseRef\":\"main\",\"diffBaseSha\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\",\"diffBaseTree\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"headTree\":\"dddddddddddddddddddddddddddddddddddddddd\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\"},\"routing\":{\"facts\":{\"schemaVersion\":1,\"changeSetState\":\"known\",\"contentKind\":\"code-bearing\",\"reviewRisk\":\"routine\",\"changeDeterminacy\":\"atomic\",\"ownership\":\"self\",\"surfaceAuthority\":\"ordinary\",\"assurance\":{\"workContext\":\"errand\",\"workClass\":\"none\"},\"activity\":{\"selfReview\":true,\"frontlineReview\":true}},\"decision\":{\"schemaVersion\":1,\"authorSelfReview\":\"required\",\"frontlineAction\":\"offer\",\"standardReview\":\"recommended\",\"retrigger\":\"incremental\",\"assuranceMode\":\"none\",\"reasons\":[\"routine-code\",\"atomic-determinate\",\"atomic-softened\"]}},\"frontlineReview\":{\"schemaVersion\":1,\"semanticsVersion\":\"frontline-review/v1\",\"action\":\"attempt\",\"reasons\":[\"routine-code\"],\"source\":{\"sourceId\":\"coderabbit-cli\",\"kind\":\"command\",\"capability\":null},\"maxPasses\":2,\"promptText\":\"Review the complete target.\"},\"logicalPass\":1,\"retryGeneration\":0,\"maxPasses\":2,\"policyVersion\":\"sha256:22d7a0a66cdb4c602a060ace313bd3aec2333bf5d900317f3143f7c03aed81ec\",\"requestedCoverage\":\"complete\"},\"outcomeDigest\":\"sha256:f30caa3820c38dc8ce8c1cdf9c2a539473b1a18549ba11a2d67ddd9d37a262f9\",\"sourceBindingId\":\"sha256:f9b34e98a82f5ad45871f1e483e377fafe01aabe207f92e1bbc69fc4f62fe9d6\",\"executableIdentity\":{\"digest\":\"sha256:ffd8f5007390b2e9026608096523155c7a7d2b0c36fcd24dc0f695ec9019ed0d\",\"qualifiedVersion\":\"reviewer/1.0.0\"},\"reason\":null}}",
  expected: {
    schemaVersion: 1,
    attemptId: "sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2",
    lane: "frontline",
    lineage: {
      kind: "head-bound",
      vehicleKind: "review-target",
      vehicleIdentity: "sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824",
      headSha: "cccccccccccccccccccccccccccccccccccccccc"
    },
    logicalPass: 1,
    retryGeneration: 0,
    source: {
      sourceId: "coderabbit-cli",
      kind: "frontline"
    },
    target: {
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      kind: "change-set",
      repositoryId: "123e4567-e89b-42d3-a456-426614174099",
      baseRef: "main",
      diffBaseSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      diffBaseTree: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      headSha: "cccccccccccccccccccccccccccccccccccccccc",
      headTree: "dddddddddddddddddddddddddddddddddddddddd",
      targetId: "sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824"
    },
    requestedCoverage: "complete",
    effectiveCoverage: "complete",
    outcome: "clean",
    findings: [],
    endedAt: "2026-10-19T13:00:00Z",
    frontline: {
      admission: {
        schemaVersion: 1,
        operationId: "sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2",
        lineage: {
          kind: "head-bound",
          vehicleKind: "review-target",
          vehicleIdentity: "sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824",
          headSha: "cccccccccccccccccccccccccccccccccccccccc"
        },
        target: {
          schemaVersion: 2,
          semanticsVersion: "review-gate/v2",
          kind: "change-set",
          repositoryId: "123e4567-e89b-42d3-a456-426614174099",
          baseRef: "main",
          diffBaseSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          diffBaseTree: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          headSha: "cccccccccccccccccccccccccccccccccccccccc",
          headTree: "dddddddddddddddddddddddddddddddddddddddd",
          targetId: "sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824"
        },
        routing: {
          facts: {
            schemaVersion: 1,
            changeSetState: "known",
            contentKind: "code-bearing",
            reviewRisk: "routine",
            changeDeterminacy: "atomic",
            ownership: "self",
            surfaceAuthority: "ordinary",
            assurance: {
              workContext: "errand",
              workClass: "none"
            },
            activity: {
              selfReview: true,
              frontlineReview: true
            }
          },
          decision: {
            schemaVersion: 1,
            authorSelfReview: "required",
            frontlineAction: "offer",
            standardReview: "recommended",
            retrigger: "incremental",
            assuranceMode: "none",
            reasons: [
              "routine-code",
              "atomic-determinate",
              "atomic-softened"
            ]
          }
        },
        frontlineReview: {
          schemaVersion: 1,
          semanticsVersion: "frontline-review/v1",
          action: "attempt",
          reasons: [
            "routine-code"
          ],
          source: {
            sourceId: "coderabbit-cli",
            kind: "command",
            capability: null
          },
          maxPasses: 2,
          promptText: "Review the complete target."
        },
        logicalPass: 1,
        retryGeneration: 0,
        maxPasses: 2,
        policyVersion: "sha256:22d7a0a66cdb4c602a060ace313bd3aec2333bf5d900317f3143f7c03aed81ec",
        requestedCoverage: "complete"
      },
      outcomeDigest: "sha256:f30caa3820c38dc8ce8c1cdf9c2a539473b1a18549ba11a2d67ddd9d37a262f9",
      sourceBindingId: "sha256:f9b34e98a82f5ad45871f1e483e377fafe01aabe207f92e1bbc69fc4f62fe9d6",
      executableIdentity: {
        digest: "sha256:ffd8f5007390b2e9026608096523155c7a7d2b0c36fcd24dc0f695ec9019ed0d",
        qualifiedVersion: "reviewer/1.0.0"
      },
      reason: null
    }
  },
} as const;

export const frontlineFailedOutcome = {
  bytes: "{\"schemaVersion\":1,\"attemptId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"lane\":\"frontline\",\"lineage\":{\"kind\":\"head-bound\",\"vehicleKind\":\"review-target\",\"vehicleIdentity\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\"},\"logicalPass\":1,\"retryGeneration\":0,\"source\":{\"sourceId\":\"coderabbit-cli\",\"kind\":\"frontline\"},\"target\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"kind\":\"change-set\",\"repositoryId\":\"123e4567-e89b-42d3-a456-426614174099\",\"baseRef\":\"main\",\"diffBaseSha\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\",\"diffBaseTree\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"headTree\":\"dddddddddddddddddddddddddddddddddddddddd\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\"},\"requestedCoverage\":\"complete\",\"effectiveCoverage\":null,\"outcome\":\"transient-unavailable\",\"findings\":[],\"endedAt\":\"2026-10-19T13:00:00Z\",\"frontline\":{\"admission\":{\"schemaVersion\":1,\"operationId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"lineage\":{\"kind\":\"head-bound\",\"vehicleKind\":\"review-target\",\"vehicleIdentity\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\"},\"target\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"kind\":\"change-set\",\"repositoryId\":\"123e4567-e89b-42d3-a456-426614174099\",\"baseRef\":\"main\",\"diffBaseSha\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\",\"diffBaseTree\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"headTree\":\"dddddddddddddddddddddddddddddddddddddddd\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\"},\"routing\":{\"facts\":{\"schemaVersion\":1,\"changeSetState\":\"known\",\"contentKind\":\"code-bearing\",\"reviewRisk\":\"routine\",\"changeDeterminacy\":\"atomic\",\"ownership\":\"self\",\"surfaceAuthority\":\"ordinary\",\"assurance\":{\"workContext\":\"errand\",\"workClass\":\"none\"},\"activity\":{\"selfReview\":true,\"frontlineReview\":true}},\"decision\":{\"schemaVersion\":1,\"authorSelfReview\":\"required\",\"frontlineAction\":\"offer\",\"standardReview\":\"recommended\",\"retrigger\":\"incremental\",\"assuranceMode\":\"none\",\"reasons\":[\"routine-code\",\"atomic-determinate\",\"atomic-softened\"]}},\"frontlineReview\":{\"schemaVersion\":1,\"semanticsVersion\":\"frontline-review/v1\",\"action\":\"attempt\",\"reasons\":[\"routine-code\"],\"source\":{\"sourceId\":\"coderabbit-cli\",\"kind\":\"command\",\"capability\":null},\"maxPasses\":2,\"promptText\":\"Review the complete target.\"},\"logicalPass\":1,\"retryGeneration\":0,\"maxPasses\":2,\"policyVersion\":\"sha256:22d7a0a66cdb4c602a060ace313bd3aec2333bf5d900317f3143f7c03aed81ec\",\"requestedCoverage\":\"complete\"},\"outcomeDigest\":\"sha256:9cc7b78576a7fc0e8bee2406bdd694115cae15e44fde1482c9d9d91c57fedc86\",\"sourceBindingId\":\"sha256:f9b34e98a82f5ad45871f1e483e377fafe01aabe207f92e1bbc69fc4f62fe9d6\",\"executableIdentity\":{\"digest\":\"sha256:ffd8f5007390b2e9026608096523155c7a7d2b0c36fcd24dc0f695ec9019ed0d\",\"qualifiedVersion\":\"reviewer/1.0.0\"},\"reason\":{\"class\":\"unexpected-adapter-failure\",\"detail\":\"  Synthetic failure.  \"}}}",
  expected: {
    schemaVersion: 1,
    attemptId: "sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2",
    lane: "frontline",
    lineage: {
      kind: "head-bound",
      vehicleKind: "review-target",
      vehicleIdentity: "sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824",
      headSha: "cccccccccccccccccccccccccccccccccccccccc"
    },
    logicalPass: 1,
    retryGeneration: 0,
    source: {
      sourceId: "coderabbit-cli",
      kind: "frontline"
    },
    target: {
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      kind: "change-set",
      repositoryId: "123e4567-e89b-42d3-a456-426614174099",
      baseRef: "main",
      diffBaseSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      diffBaseTree: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      headSha: "cccccccccccccccccccccccccccccccccccccccc",
      headTree: "dddddddddddddddddddddddddddddddddddddddd",
      targetId: "sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824"
    },
    requestedCoverage: "complete",
    effectiveCoverage: null,
    outcome: "transient-unavailable",
    findings: [],
    endedAt: "2026-10-19T13:00:00Z",
    frontline: {
      admission: {
        schemaVersion: 1,
        operationId: "sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2",
        lineage: {
          kind: "head-bound",
          vehicleKind: "review-target",
          vehicleIdentity: "sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824",
          headSha: "cccccccccccccccccccccccccccccccccccccccc"
        },
        target: {
          schemaVersion: 2,
          semanticsVersion: "review-gate/v2",
          kind: "change-set",
          repositoryId: "123e4567-e89b-42d3-a456-426614174099",
          baseRef: "main",
          diffBaseSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          diffBaseTree: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          headSha: "cccccccccccccccccccccccccccccccccccccccc",
          headTree: "dddddddddddddddddddddddddddddddddddddddd",
          targetId: "sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824"
        },
        routing: {
          facts: {
            schemaVersion: 1,
            changeSetState: "known",
            contentKind: "code-bearing",
            reviewRisk: "routine",
            changeDeterminacy: "atomic",
            ownership: "self",
            surfaceAuthority: "ordinary",
            assurance: {
              workContext: "errand",
              workClass: "none"
            },
            activity: {
              selfReview: true,
              frontlineReview: true
            }
          },
          decision: {
            schemaVersion: 1,
            authorSelfReview: "required",
            frontlineAction: "offer",
            standardReview: "recommended",
            retrigger: "incremental",
            assuranceMode: "none",
            reasons: [
              "routine-code",
              "atomic-determinate",
              "atomic-softened"
            ]
          }
        },
        frontlineReview: {
          schemaVersion: 1,
          semanticsVersion: "frontline-review/v1",
          action: "attempt",
          reasons: [
            "routine-code"
          ],
          source: {
            sourceId: "coderabbit-cli",
            kind: "command",
            capability: null
          },
          maxPasses: 2,
          promptText: "Review the complete target."
        },
        logicalPass: 1,
        retryGeneration: 0,
        maxPasses: 2,
        policyVersion: "sha256:22d7a0a66cdb4c602a060ace313bd3aec2333bf5d900317f3143f7c03aed81ec",
        requestedCoverage: "complete"
      },
      outcomeDigest: "sha256:9cc7b78576a7fc0e8bee2406bdd694115cae15e44fde1482c9d9d91c57fedc86",
      sourceBindingId: "sha256:f9b34e98a82f5ad45871f1e483e377fafe01aabe207f92e1bbc69fc4f62fe9d6",
      executableIdentity: {
        digest: "sha256:ffd8f5007390b2e9026608096523155c7a7d2b0c36fcd24dc0f695ec9019ed0d",
        qualifiedVersion: "reviewer/1.0.0"
      },
      reason: {
        class: "unexpected-adapter-failure",
        detail: "Synthetic failure."
      }
    }
  },
} as const;

export const frontlineSkipDecision = {
  bytes: "{\"schemaVersion\":1,\"subject\":{\"lineage\":{\"kind\":\"candidate\",\"candidateId\":\"sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635\"},\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"subjectDigest\":\"sha256:4b187bf30f42d972a1b5e13ff2681a0115fabf7af4a032cf0c5dfc3478a15633\"},\"lane\":\"frontline\",\"choice\":{\"kind\":\"lane-skip\"},\"decidedBy\":\"andrew\",\"decidedAt\":\"2026-10-19T13:00:00Z\",\"basis\":null}",
  expected: {
    schemaVersion: 1,
    subject: {
      lineage: {
        kind: "candidate",
        candidateId: "sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635"
      },
      headSha: "cccccccccccccccccccccccccccccccccccccccc",
      subjectDigest: "sha256:4b187bf30f42d972a1b5e13ff2681a0115fabf7af4a032cf0c5dfc3478a15633"
    },
    lane: "frontline",
    choice: {
      kind: "lane-skip"
    },
    decidedBy: "andrew",
    decidedAt: "2026-10-19T13:00:00Z",
    basis: null
  },
} as const;

