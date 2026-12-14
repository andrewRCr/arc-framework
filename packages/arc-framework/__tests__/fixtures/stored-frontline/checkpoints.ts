export const frontlineSettlementCheckpoint = {
  bytes: "{\"approvedHead\":\"cccccccccccccccccccccccccccccccccccccccc\",\"checkpointId\":\"123e4567-e89b-42d3-a456-426614174001\",\"compositionDigest\":\"sha256:2ef49abee5c49c73c84a0960e372be7b55c80e61da3ac8bfd7a7c1d27e186461\",\"lifecycleVersion\":\"v1\",\"mergeMethod\":{\"allowedMethods\":[\"merge\"],\"method\":\"merge\",\"mode\":\"review-merge-method-resolve\",\"nextAction\":\"use-method\",\"policyFingerprint\":\"sha256:10e62371492fd4715dc9cb54870d5cfd9485c23aadaa99f5b6e2a49ea2ccee90\",\"repository\":\"owner/repo\",\"schemaVersion\":1,\"stackPosition\":\"non-delivery\",\"state\":\"validated\"},\"nativeOwnership\":{\"projectId\":\"123e4567-e89b-42d3-a456-426614174099\",\"workItemUid\":\"123e4567-e89b-42d3-a456-426614174003\"},\"schemaVersion\":1,\"semanticsVersion\":\"integration-checkpoint-composition/v1\",\"settlementPlan\":{\"actions\":[{\"actors\":{\"approverIdentity\":\"andrew\",\"proposerIdentity\":\"proposer\"},\"channel\":\"review-response\",\"dispositionId\":\"sha256:cbb3a2bdf3b5850bbd65c289a4ec19918a5071897ce3d4e13af5f1748f31580e\",\"findingIds\":[\"finding-1\"],\"fixTarget\":{\"baseRef\":\"main\",\"diffBaseSha\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\",\"diffBaseTree\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"headTree\":\"dddddddddddddddddddddddddddddddddddddddd\",\"kind\":\"change-set\",\"repositoryId\":\"123e4567-e89b-42d3-a456-426614174099\",\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\"},\"originTarget\":{\"baseRef\":\"main\",\"diffBaseSha\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\",\"diffBaseTree\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"headTree\":\"dddddddddddddddddddddddddddddddddddddddd\",\"kind\":\"change-set\",\"repositoryId\":\"123e4567-e89b-42d3-a456-426614174099\",\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\"},\"request\":{\"dispositions\":{\"approval\":{\"approvedAt\":\"2026-10-19T13:00:00Z\",\"approvedBy\":\"andrew\",\"dispositionSetId\":\"sha256:cbb3a2bdf3b5850bbd65c289a4ec19918a5071897ce3d4e13af5f1748f31580e\",\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\"},\"dispositionSet\":{\"dispositionSetId\":\"sha256:cbb3a2bdf3b5850bbd65c289a4ec19918a5071897ce3d4e13af5f1748f31580e\",\"findings\":[{\"disposition\":\"defer\",\"findingId\":\"finding-1\",\"gating\":\"record-only\",\"locus\":\"src/example.ts:1\",\"openQuestions\":[],\"rationale\":\"The source was checked.\",\"recommendation\":\"Record the approved response.\",\"reportedSeverity\":\"minor\",\"sourceIdentity\":\"coderabbit-cli\",\"sourceVerification\":\"verified\",\"verificationRefs\":[\"finding:1\"],\"verifiedSeverity\":\"minor\"}],\"frontlineBinding\":{\"operationId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"outcomeDigest\":\"sha256:9f372dbc9a1746e4f4541857d4a15b818c94d1a06c516623bfdcc6dd02279978\",\"sourceBindingId\":\"sha256:f9b34e98a82f5ad45871f1e483e377fafe01aabe207f92e1bbc69fc4f62fe9d6\"},\"policyVersion\":\"sha256:22d7a0a66cdb4c602a060ace313bd3aec2333bf5d900317f3143f7c03aed81ec\",\"producerId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"proposedBy\":\"proposer\",\"proposedVerification\":\"full\",\"resultDigest\":\"sha256:9f372dbc9a1746e4f4541857d4a15b818c94d1a06c516623bfdcc6dd02279978\",\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\"},\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"state\":\"approved\"},\"policyRequest\":{\"attempts\":[{\"outcome\":\"findings\",\"reviewOperationId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"sourceId\":\"coderabbit-cli\"}],\"ceilingOverride\":{\"exhaustedPassCount\":1,\"lane\":\"frontline\",\"nextPass\":2,\"target\":{\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"pullRequest\":null,\"repository\":\"local/123e4567-e89b-42d3-a456-426614174099\"}},\"completedPasses\":1,\"frontlineActive\":true,\"lane\":\"frontline\",\"schemaVersion\":1,\"standardReview\":{\"count\":1,\"obligation\":\"recommended\",\"reasons\":[\"routine-code\"],\"retrigger\":\"full-final\",\"rubricDigest\":\"sha256:1111111111111111111111111111111111111111111111111111111111111111\",\"rubricVersion\":\"standard-review/v1\"},\"target\":{\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"pullRequest\":null,\"repository\":\"local/123e4567-e89b-42d3-a456-426614174099\"}},\"schemaVersion\":1,\"source\":{\"kind\":\"frontline\",\"outcomeRef\":\"arc-review-source:v2:%7B%22repositoryId%22%3A%22123e4567-e89b-42d3-a456-426614174099%22%2C%22workItem%22%3A%7B%22type%22%3A%22work-item%22%2C%22name%22%3A%22example%22%2C%22uid%22%3A%22123e4567-e89b-42d3-a456-426614174003%22%7D%2C%22operationId%22%3A%22sha256%3Ab86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2%22%2C%22kind%22%3A%22frontline%22%2C%22durableRef%22%3A%22sha256%3Ab86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2%22%7D\"}}},{\"approvedBase\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\",\"candidateId\":\"sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635\",\"candidateOriginTargetId\":\"sha256:d4289a08f0d41356739446723949aaf892a2de41fb6510f6f065a4c93b26bcbd\",\"channel\":\"candidate-response-confirmation\",\"deliveryMember\":{\"deliverableId\":\"sha256:2376c3c2ff8b24dfee92d01b00b11cce5b3e6bfa67e35e11ad020d48403432b7\",\"head\":\"cccccccccccccccccccccccccccccccccccccccc\",\"kind\":\"delivery-member\",\"planId\":\"123e4567-e89b-42d3-a456-426614174000\",\"workUnitId\":\"example\"},\"dispositionId\":\"sha256:b676d28d202db014585f3aacbcdbb3c542a7763d9b571024a51106d9ef21cb9d\",\"memberTargetId\":\"sha256:8ddfdb62fca821b6a1424e009e94870063caff0d74d7e24a16e33526579cd9bf\",\"operationId\":\"sha256:185f9008ce5a3387672ce0953157b2cc13e586da3711c3ecce96e01a33005d4b\",\"responseId\":\"sha256:3ba62dce0156897af15df95c3c1f29f8b39ff1abfc0c51f50e01fd7ed47381fc\",\"workUnit\":\"example\"}],\"schemaVersion\":1,\"semanticsVersion\":\"integration-settlement-plan/v1\"},\"target\":{\"baseRef\":\"main\",\"headRef\":\"feat/example\",\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\",\"pullRequest\":1,\"repository\":\"owner/repo\"},\"workUnit\":\"example\"}",
  handle: "checkpoint-v1:cccccccccccccccccccccccccccccccccccccccc:sha256:2ef49abee5c49c73c84a0960e372be7b55c80e61da3ac8bfd7a7c1d27e186461",
  workItemUid: "123e4567-e89b-42d3-a456-426614174003",
  expected: {
    schemaVersion: 1,
    semanticsVersion: "integration-checkpoint-composition/v1",
    checkpointId: "123e4567-e89b-42d3-a456-426614174001",
    workUnit: "example",
    approvedHead: "cccccccccccccccccccccccccccccccccccccccc",
    target: {
      repository: "owner/repo",
      pullRequest: 1,
      baseRef: "main",
      headRef: "feat/example",
      headSha: "cccccccccccccccccccccccccccccccccccccccc"
    },
    lifecycleVersion: "v1",
    nativeOwnership: {
      projectId: "123e4567-e89b-42d3-a456-426614174099",
      workItemUid: "123e4567-e89b-42d3-a456-426614174003"
    },
    settlementPlan: {
      schemaVersion: 1,
      semanticsVersion: "integration-settlement-plan/v1",
      actions: [
        {
          channel: "review-response",
          dispositionId: "sha256:cbb3a2bdf3b5850bbd65c289a4ec19918a5071897ce3d4e13af5f1748f31580e",
          originTarget: {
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
          fixTarget: {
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
          actors: {
            approverIdentity: "andrew",
            proposerIdentity: "proposer"
          },
          findingIds: [
            "finding-1"
          ],
          request: {
            schemaVersion: 1,
            source: {
              kind: "frontline",
              outcomeRef: "arc-review-source:v2:%7B%22repositoryId%22%3A%22123e4567-e89b-42d3-a456-426614174099%22%2C%22workItem%22%3A%7B%22type%22%3A%22work-item%22%2C%22name%22%3A%22example%22%2C%22uid%22%3A%22123e4567-e89b-42d3-a456-426614174003%22%7D%2C%22operationId%22%3A%22sha256%3Ab86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2%22%2C%22kind%22%3A%22frontline%22%2C%22durableRef%22%3A%22sha256%3Ab86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2%22%7D"
            },
            policyRequest: {
              schemaVersion: 1,
              target: {
                repository: "local/123e4567-e89b-42d3-a456-426614174099",
                pullRequest: null,
                headSha: "cccccccccccccccccccccccccccccccccccccccc"
              },
              lane: "frontline",
              frontlineActive: true,
              standardReview: {
                obligation: "recommended",
                reasons: [
                  "routine-code"
                ],
                rubricVersion: "standard-review/v1",
                rubricDigest: "sha256:1111111111111111111111111111111111111111111111111111111111111111",
                retrigger: "full-final",
                count: 1
              },
              completedPasses: 1,
              attempts: [
                {
                  sourceId: "coderabbit-cli",
                  outcome: "findings",
                  reviewOperationId: "sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2"
                }
              ],
              ceilingOverride: {
                target: {
                  repository: "local/123e4567-e89b-42d3-a456-426614174099",
                  pullRequest: null,
                  headSha: "cccccccccccccccccccccccccccccccccccccccc"
                },
                lane: "frontline",
                exhaustedPassCount: 1,
                nextPass: 2
              }
            },
            dispositions: {
              schemaVersion: 2,
              semanticsVersion: "review-gate/v2",
              dispositionSet: {
                schemaVersion: 2,
                semanticsVersion: "review-gate/v2",
                targetId: "sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824",
                producerId: "sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2",
                resultDigest: "sha256:9f372dbc9a1746e4f4541857d4a15b818c94d1a06c516623bfdcc6dd02279978",
                policyVersion: "sha256:22d7a0a66cdb4c602a060ace313bd3aec2333bf5d900317f3143f7c03aed81ec",
                frontlineBinding: {
                  operationId: "sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2",
                  sourceBindingId: "sha256:f9b34e98a82f5ad45871f1e483e377fafe01aabe207f92e1bbc69fc4f62fe9d6",
                  outcomeDigest: "sha256:9f372dbc9a1746e4f4541857d4a15b818c94d1a06c516623bfdcc6dd02279978"
                },
                proposedBy: "proposer",
                proposedVerification: "full",
                findings: [
                  {
                    findingId: "finding-1",
                    sourceIdentity: "coderabbit-cli",
                    locus: "src/example.ts:1",
                    verificationRefs: [
                      "finding:1"
                    ],
                    reportedSeverity: "minor",
                    rationale: "The source was checked.",
                    recommendation: "Record the approved response.",
                    openQuestions: [],
                    sourceVerification: "verified",
                    verifiedSeverity: "minor",
                    disposition: "defer",
                    gating: "record-only"
                  }
                ],
                dispositionSetId: "sha256:cbb3a2bdf3b5850bbd65c289a4ec19918a5071897ce3d4e13af5f1748f31580e"
              },
              state: "approved",
              approval: {
                schemaVersion: 2,
                semanticsVersion: "review-gate/v2",
                targetId: "sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824",
                dispositionSetId: "sha256:cbb3a2bdf3b5850bbd65c289a4ec19918a5071897ce3d4e13af5f1748f31580e",
                approvedBy: "andrew",
                approvedAt: "2026-10-19T13:00:00Z"
              }
            }
          }
        },
        {
          channel: "candidate-response-confirmation",
          dispositionId: "sha256:b676d28d202db014585f3aacbcdbb3c542a7763d9b571024a51106d9ef21cb9d",
          operationId: "sha256:185f9008ce5a3387672ce0953157b2cc13e586da3711c3ecce96e01a33005d4b",
          workUnit: "example",
          candidateId: "sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635",
          responseId: "sha256:3ba62dce0156897af15df95c3c1f29f8b39ff1abfc0c51f50e01fd7ed47381fc",
          memberTargetId: "sha256:8ddfdb62fca821b6a1424e009e94870063caff0d74d7e24a16e33526579cd9bf",
          candidateOriginTargetId: "sha256:d4289a08f0d41356739446723949aaf892a2de41fb6510f6f065a4c93b26bcbd",
          deliveryMember: {
            kind: "delivery-member",
            planId: "123e4567-e89b-42d3-a456-426614174000",
            deliverableId: "sha256:2376c3c2ff8b24dfee92d01b00b11cce5b3e6bfa67e35e11ad020d48403432b7",
            workUnitId: "example",
            head: "cccccccccccccccccccccccccccccccccccccccc"
          },
          approvedBase: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
        }
      ]
    },
    mergeMethod: {
      schemaVersion: 1,
      mode: "review-merge-method-resolve",
      repository: "owner/repo",
      stackPosition: "non-delivery",
      state: "validated",
      nextAction: "use-method",
      method: "merge",
      allowedMethods: [
        "merge"
      ],
      policyFingerprint: "sha256:10e62371492fd4715dc9cb54870d5cfd9485c23aadaa99f5b6e2a49ea2ccee90"
    },
    compositionDigest: "sha256:2ef49abee5c49c73c84a0960e372be7b55c80e61da3ac8bfd7a7c1d27e186461"
  },
} as const;

