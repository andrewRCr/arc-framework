export const pendingFrontlineRun = {
  bytes: "{\"schemaVersion\":1,\"semanticsVersion\":\"review-in-flight/v1\",\"operationId\":\"sha256:77acc7347cafa7247c6fc1ed3a6f62ec0cef6bd5a16f8ccd95e3454000ee2721\",\"version\":1,\"state\":{\"schemaVersion\":1,\"semanticsVersion\":\"review-operation/v1\",\"operationId\":\"sha256:77acc7347cafa7247c6fc1ed3a6f62ec0cef6bd5a16f8ccd95e3454000ee2721\",\"updatedAt\":\"2026-10-20T12:00:00Z\",\"workItem\":{\"type\":\"work-item\",\"name\":\"example\",\"uid\":\"cf87d0d4-2c3c-4337-8921-f6add2d9413d\"},\"kind\":\"frontline-run\",\"repositoryId\":\"123e4567-e89b-42d3-a456-426614174099\",\"targetId\":\"sha256:ad86e8766ecbcb8c8c5d03d7ec2e38c37b3a684fcf392d402a6465dd5317a71d\",\"sourceIdentity\":\"coderabbit-cli\",\"lineage\":{\"kind\":\"delivery-member\",\"planId\":\"123e4567-e89b-42d3-a456-426614174002\",\"deliverableId\":\"sha256:7777777777777777777777777777777777777777777777777777777777777777\",\"workUnitId\":\"example\"},\"logicalPass\":1,\"retryGeneration\":0,\"outcome\":\"pending\",\"policyVersion\":\"sha256:22d7a0a66cdb4c602a060ace313bd3aec2333bf5d900317f3143f7c03aed81ec\",\"sourceBindingId\":\"sha256:102dbf5a7416889a03c700c018d83602bb1908a4a3bf0dcf2d93e681f861a3d6\",\"responseBinding\":{\"candidate\":{\"workUnit\":\"example\",\"candidateId\":\"sha256:8888888888888888888888888888888888888888888888888888888888888888\",\"target\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"kind\":\"change-set\",\"repositoryId\":\"123e4567-e89b-42d3-a456-426614174099\",\"baseRef\":\"main\",\"diffBaseSha\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\",\"diffBaseTree\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"headTree\":\"dddddddddddddddddddddddddddddddddddddddd\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\"}},\"deliveryMember\":{\"kind\":\"delivery-member\",\"planId\":\"123e4567-e89b-42d3-a456-426614174002\",\"deliverableId\":\"sha256:7777777777777777777777777777777777777777777777777777777777777777\",\"workUnitId\":\"example\",\"head\":\"cccccccccccccccccccccccccccccccccccccccc\"}}}}\n",
  expected: {
    schemaVersion: 1,
    semanticsVersion: "review-in-flight/v1",
    operationId: "sha256:77acc7347cafa7247c6fc1ed3a6f62ec0cef6bd5a16f8ccd95e3454000ee2721",
    version: 1,
    state: {
      schemaVersion: 1,
      semanticsVersion: "review-operation/v1",
      operationId: "sha256:77acc7347cafa7247c6fc1ed3a6f62ec0cef6bd5a16f8ccd95e3454000ee2721",
      updatedAt: "2026-10-20T12:00:00Z",
      workItem: {
        type: "work-item",
        name: "example",
        uid: "cf87d0d4-2c3c-4337-8921-f6add2d9413d"
      },
      kind: "frontline-run",
      repositoryId: "123e4567-e89b-42d3-a456-426614174099",
      targetId: "sha256:ad86e8766ecbcb8c8c5d03d7ec2e38c37b3a684fcf392d402a6465dd5317a71d",
      sourceIdentity: "coderabbit-cli",
      lineage: {
        kind: "delivery-member",
        planId: "123e4567-e89b-42d3-a456-426614174002",
        deliverableId: "sha256:7777777777777777777777777777777777777777777777777777777777777777",
        workUnitId: "example"
      },
      logicalPass: 1,
      retryGeneration: 0,
      outcome: "pending",
      policyVersion: "sha256:22d7a0a66cdb4c602a060ace313bd3aec2333bf5d900317f3143f7c03aed81ec",
      sourceBindingId: "sha256:102dbf5a7416889a03c700c018d83602bb1908a4a3bf0dcf2d93e681f861a3d6",
      responseBinding: {
        candidate: {
          workUnit: "example",
          candidateId: "sha256:8888888888888888888888888888888888888888888888888888888888888888",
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
          }
        },
        deliveryMember: {
          kind: "delivery-member",
          planId: "123e4567-e89b-42d3-a456-426614174002",
          deliverableId: "sha256:7777777777777777777777777777777777777777777777777777777777777777",
          workUnitId: "example",
          head: "cccccccccccccccccccccccccccccccccccccccc"
        }
      }
    }
  },
} as const;

export const inFlightFrontlineLane = {
  bytes: "{\"schemaVersion\":1,\"semanticsVersion\":\"review-in-flight/v1\",\"operationId\":\"lane-progress/d750c8c2501db19c527198601e9d31fe0b0311b58a7aa981d9f762fa29d5ecf5\",\"version\":1,\"state\":{\"schemaVersion\":1,\"semanticsVersion\":\"review-operation/v1\",\"operationId\":\"lane-progress/d750c8c2501db19c527198601e9d31fe0b0311b58a7aa981d9f762fa29d5ecf5\",\"updatedAt\":\"2026-10-20T12:00:00Z\",\"workItem\":{\"type\":\"work-item\",\"name\":\"example\",\"uid\":\"cf87d0d4-2c3c-4337-8921-f6add2d9413d\"},\"kind\":\"lane-progress\",\"lane\":\"frontline\",\"repositoryId\":\"123e4567-e89b-42d3-a456-426614174099\",\"lineage\":{\"kind\":\"delivery-member\",\"planId\":\"123e4567-e89b-42d3-a456-426614174002\",\"deliverableId\":\"sha256:7777777777777777777777777777777777777777777777777777777777777777\",\"workUnitId\":\"example\"},\"attempts\":[{\"attemptId\":\"sha256:77acc7347cafa7247c6fc1ed3a6f62ec0cef6bd5a16f8ccd95e3454000ee2721\",\"logicalPass\":1,\"retryGeneration\":0,\"changeRequestId\":null,\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"sourceId\":\"coderabbit-cli\",\"frontline\":{\"admission\":{\"schemaVersion\":1,\"operationId\":\"sha256:77acc7347cafa7247c6fc1ed3a6f62ec0cef6bd5a16f8ccd95e3454000ee2721\",\"lineage\":{\"kind\":\"delivery-member\",\"planId\":\"123e4567-e89b-42d3-a456-426614174002\",\"deliverableId\":\"sha256:7777777777777777777777777777777777777777777777777777777777777777\",\"workUnitId\":\"example\"},\"target\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"kind\":\"delivery-member\",\"repositoryId\":\"123e4567-e89b-42d3-a456-426614174099\",\"baseRef\":\"main\",\"diffBaseSha\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\",\"diffBaseTree\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"headTree\":\"dddddddddddddddddddddddddddddddddddddddd\",\"targetId\":\"sha256:ad86e8766ecbcb8c8c5d03d7ec2e38c37b3a684fcf392d402a6465dd5317a71d\"},\"routing\":{\"facts\":{\"schemaVersion\":1,\"changeSetState\":\"known\",\"contentKind\":\"code-bearing\",\"reviewRisk\":\"routine\",\"changeDeterminacy\":\"atomic\",\"ownership\":\"self\",\"surfaceAuthority\":\"ordinary\",\"assurance\":{\"workContext\":\"errand\",\"workClass\":\"none\"},\"activity\":{\"selfReview\":true,\"frontlineReview\":true}},\"decision\":{\"schemaVersion\":1,\"authorSelfReview\":\"required\",\"frontlineAction\":\"offer\",\"standardReview\":\"recommended\",\"retrigger\":\"incremental\",\"assuranceMode\":\"none\",\"reasons\":[\"routine-code\",\"atomic-determinate\",\"atomic-softened\"]}},\"frontlineReview\":{\"schemaVersion\":1,\"semanticsVersion\":\"frontline-review/v1\",\"action\":\"attempt\",\"reasons\":[\"routine-code\"],\"source\":{\"sourceId\":\"coderabbit-cli\",\"kind\":\"command\",\"executable\":\"reviewer\",\"argv\":[\"--plain\"]},\"maxPasses\":2,\"promptText\":\"Review the complete target.\"},\"logicalPass\":1,\"retryGeneration\":0,\"maxPasses\":2,\"policyVersion\":\"sha256:22d7a0a66cdb4c602a060ace313bd3aec2333bf5d900317f3143f7c03aed81ec\",\"requestedCoverage\":\"complete\"},\"effectiveCoverage\":null}}]}}\n",
  expected: {
    schemaVersion: 1,
    semanticsVersion: "review-in-flight/v1",
    operationId: "lane-progress/d750c8c2501db19c527198601e9d31fe0b0311b58a7aa981d9f762fa29d5ecf5",
    version: 1,
    state: {
      schemaVersion: 1,
      semanticsVersion: "review-operation/v1",
      operationId: "lane-progress/d750c8c2501db19c527198601e9d31fe0b0311b58a7aa981d9f762fa29d5ecf5",
      updatedAt: "2026-10-20T12:00:00Z",
      workItem: {
        type: "work-item",
        name: "example",
        uid: "cf87d0d4-2c3c-4337-8921-f6add2d9413d"
      },
      kind: "lane-progress",
      lane: "frontline",
      repositoryId: "123e4567-e89b-42d3-a456-426614174099",
      lineage: {
        kind: "delivery-member",
        planId: "123e4567-e89b-42d3-a456-426614174002",
        deliverableId: "sha256:7777777777777777777777777777777777777777777777777777777777777777",
        workUnitId: "example"
      },
      attempts: [
        {
          attemptId: "sha256:77acc7347cafa7247c6fc1ed3a6f62ec0cef6bd5a16f8ccd95e3454000ee2721",
          logicalPass: 1,
          retryGeneration: 0,
          changeRequestId: null,
          headSha: "cccccccccccccccccccccccccccccccccccccccc",
          sourceId: "coderabbit-cli",
          frontline: {
            admission: {
              schemaVersion: 1,
              operationId: "sha256:77acc7347cafa7247c6fc1ed3a6f62ec0cef6bd5a16f8ccd95e3454000ee2721",
              lineage: {
                kind: "delivery-member",
                planId: "123e4567-e89b-42d3-a456-426614174002",
                deliverableId: "sha256:7777777777777777777777777777777777777777777777777777777777777777",
                workUnitId: "example"
              },
              target: {
                schemaVersion: 2,
                semanticsVersion: "review-gate/v2",
                kind: "delivery-member",
                repositoryId: "123e4567-e89b-42d3-a456-426614174099",
                baseRef: "main",
                diffBaseSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                diffBaseTree: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
                headSha: "cccccccccccccccccccccccccccccccccccccccc",
                headTree: "dddddddddddddddddddddddddddddddddddddddd",
                targetId: "sha256:ad86e8766ecbcb8c8c5d03d7ec2e38c37b3a684fcf392d402a6465dd5317a71d"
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
                  executable: "reviewer",
                  argv: [
                    "--plain"
                  ]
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
            effectiveCoverage: null
          }
        }
      ]
    }
  },
} as const;

export const frontlinePhaseSkip = {
  bytes: "{\"schemaVersion\":1,\"semanticsVersion\":\"review-operation-store/v1\",\"operationId\":\"frontline-phase/23e5b37f222ba52c9961951328013cf4cc1820daf387f8ba3f05be7e1d1c0992\",\"version\":1,\"state\":{\"schemaVersion\":1,\"semanticsVersion\":\"review-operation/v1\",\"operationId\":\"frontline-phase/23e5b37f222ba52c9961951328013cf4cc1820daf387f8ba3f05be7e1d1c0992\",\"updatedAt\":\"2026-10-19T13:00:00Z\",\"kind\":\"frontline-phase\",\"repositoryId\":\"123e4567-e89b-42d3-a456-426614174099\",\"candidateId\":\"sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635\",\"closedBy\":\"initial-skip\"}}\n",
  expected: {
    schemaVersion: 1,
    semanticsVersion: "review-operation/v1",
    operationId: "frontline-phase/23e5b37f222ba52c9961951328013cf4cc1820daf387f8ba3f05be7e1d1c0992",
    updatedAt: "2026-10-19T13:00:00Z",
    kind: "frontline-phase",
    repositoryId: "123e4567-e89b-42d3-a456-426614174099",
    candidateId: "sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635",
    closedBy: "initial-skip"
  },
} as const;

export const frontlineLaneProgress = {
  bytes: "{\"schemaVersion\":1,\"semanticsVersion\":\"review-operation-store/v1\",\"operationId\":\"lane-progress-frontline\",\"version\":1,\"state\":{\"schemaVersion\":1,\"semanticsVersion\":\"review-operation/v1\",\"operationId\":\"lane-progress-frontline\",\"updatedAt\":\"2026-10-13T00:01:00Z\",\"kind\":\"lane-progress\",\"lane\":\"frontline\",\"repositoryId\":\"123e4567-e89b-42d3-a456-426614174099\",\"lineage\":{\"kind\":\"head-bound\",\"vehicleKind\":\"review-target\",\"vehicleIdentity\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\"},\"completedPasses\":1,\"attempts\":[{\"attemptId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"logicalPass\":1,\"retryGeneration\":0,\"changeRequestId\":null,\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"terminalProducer\":true,\"sourceId\":\"coderabbit-cli\",\"outcome\":\"clean\",\"frontline\":{\"admission\":{\"schemaVersion\":1,\"operationId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"lineage\":{\"kind\":\"head-bound\",\"vehicleKind\":\"review-target\",\"vehicleIdentity\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\"},\"target\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"kind\":\"change-set\",\"repositoryId\":\"123e4567-e89b-42d3-a456-426614174099\",\"baseRef\":\"main\",\"diffBaseSha\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\",\"diffBaseTree\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"headTree\":\"dddddddddddddddddddddddddddddddddddddddd\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\"},\"routing\":{\"facts\":{\"schemaVersion\":1,\"changeSetState\":\"known\",\"contentKind\":\"code-bearing\",\"reviewRisk\":\"routine\",\"changeDeterminacy\":\"atomic\",\"ownership\":\"self\",\"surfaceAuthority\":\"ordinary\",\"assurance\":{\"workContext\":\"errand\",\"workClass\":\"none\"},\"activity\":{\"selfReview\":true,\"frontlineReview\":true}},\"decision\":{\"schemaVersion\":1,\"authorSelfReview\":\"required\",\"frontlineAction\":\"offer\",\"standardReview\":\"recommended\",\"retrigger\":\"incremental\",\"assuranceMode\":\"none\",\"reasons\":[\"routine-code\",\"atomic-determinate\",\"atomic-softened\"]}},\"frontlineReview\":{\"schemaVersion\":1,\"semanticsVersion\":\"frontline-review/v1\",\"action\":\"attempt\",\"reasons\":[\"routine-code\"],\"source\":{\"sourceId\":\"coderabbit-cli\",\"kind\":\"command\",\"executable\":\"reviewer\",\"argv\":[\"--plain\"]},\"maxPasses\":2,\"promptText\":\"Review the complete target.\"},\"logicalPass\":1,\"retryGeneration\":0,\"maxPasses\":2,\"policyVersion\":\"sha256:22d7a0a66cdb4c602a060ace313bd3aec2333bf5d900317f3143f7c03aed81ec\",\"requestedCoverage\":\"complete\"},\"effectiveCoverage\":\"complete\"}}]}}\n",
  expected: {
    schemaVersion: 1,
    semanticsVersion: "review-operation/v1",
    operationId: "lane-progress-frontline",
    updatedAt: "2026-10-13T00:01:00Z",
    kind: "lane-progress",
    lane: "frontline",
    repositoryId: "123e4567-e89b-42d3-a456-426614174099",
    lineage: {
      kind: "head-bound",
      vehicleKind: "review-target",
      vehicleIdentity: "sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824",
      headSha: "cccccccccccccccccccccccccccccccccccccccc"
    },
    completedPasses: 1,
    attempts: [
      {
        attemptId: "sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2",
        logicalPass: 1,
        retryGeneration: 0,
        changeRequestId: null,
        headSha: "cccccccccccccccccccccccccccccccccccccccc",
        terminalProducer: true,
        sourceId: "coderabbit-cli",
        outcome: "clean",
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
                executable: "reviewer",
                argv: [
                  "--plain"
                ]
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
          effectiveCoverage: "complete"
        }
      }
    ]
  },
} as const;

