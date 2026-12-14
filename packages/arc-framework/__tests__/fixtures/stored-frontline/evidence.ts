export const frontlineDispositionEvidence = {
  bytes: "{\"schemaVersion\":1,\"result\":{\"outcomeKey\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"resultDigest\":\"sha256:9f372dbc9a1746e4f4541857d4a15b818c94d1a06c516623bfdcc6dd02279978\"},\"binding\":null,\"dispositionSet\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\",\"producerId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"resultDigest\":\"sha256:9f372dbc9a1746e4f4541857d4a15b818c94d1a06c516623bfdcc6dd02279978\",\"policyVersion\":\"sha256:22d7a0a66cdb4c602a060ace313bd3aec2333bf5d900317f3143f7c03aed81ec\",\"frontlineBinding\":{\"operationId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"sourceBindingId\":\"sha256:f9b34e98a82f5ad45871f1e483e377fafe01aabe207f92e1bbc69fc4f62fe9d6\",\"outcomeDigest\":\"sha256:9f372dbc9a1746e4f4541857d4a15b818c94d1a06c516623bfdcc6dd02279978\"},\"proposedBy\":\"proposer\",\"proposedVerification\":\"full\",\"findings\":[{\"findingId\":\"finding-1\",\"sourceIdentity\":\"coderabbit-cli\",\"locus\":\"src/example.ts:1\",\"verificationRefs\":[\"finding:1\"],\"reportedSeverity\":\"minor\",\"rationale\":\"The source was checked.\",\"recommendation\":\"Record the approved response.\",\"openQuestions\":[],\"sourceVerification\":\"verified\",\"verifiedSeverity\":\"minor\",\"disposition\":\"defer\",\"gating\":\"record-only\"}],\"dispositionSetId\":\"sha256:cbb3a2bdf3b5850bbd65c289a4ec19918a5071897ce3d4e13af5f1748f31580e\"},\"approval\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\",\"dispositionSetId\":\"sha256:cbb3a2bdf3b5850bbd65c289a4ec19918a5071897ce3d4e13af5f1748f31580e\",\"approvedBy\":\"andrew\",\"approvedAt\":\"2026-10-19T13:00:00Z\"},\"predecessorDispositionSetId\":null,\"successorDispositionSetId\":null,\"responsePolicyRequest\":{\"schemaVersion\":1,\"target\":{\"repository\":\"local/123e4567-e89b-42d3-a456-426614174099\",\"pullRequest\":null,\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\"},\"lane\":\"frontline\",\"frontlineActive\":false,\"standardReview\":{\"obligation\":\"recommended\",\"reasons\":[\"routine-code\"],\"rubricVersion\":\"standard-review/v1\",\"rubricDigest\":\"sha256:1111111111111111111111111111111111111111111111111111111111111111\",\"retrigger\":\"full-final\",\"count\":1},\"completedPasses\":1,\"attempts\":[{\"sourceId\":\"coderabbit-cli\",\"outcome\":\"findings\",\"reviewOperationId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\"}]}}",
  expected: {
    schemaVersion: 1,
    result: {
      outcomeKey: "sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2",
      resultDigest: "sha256:9f372dbc9a1746e4f4541857d4a15b818c94d1a06c516623bfdcc6dd02279978"
    },
    binding: null,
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
    approval: {
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      targetId: "sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824",
      dispositionSetId: "sha256:cbb3a2bdf3b5850bbd65c289a4ec19918a5071897ce3d4e13af5f1748f31580e",
      approvedBy: "andrew",
      approvedAt: "2026-10-19T13:00:00Z"
    },
    predecessorDispositionSetId: null,
    successorDispositionSetId: null,
    responsePolicyRequest: {
      schemaVersion: 1,
      target: {
        repository: "local/123e4567-e89b-42d3-a456-426614174099",
        pullRequest: null,
        headSha: "cccccccccccccccccccccccccccccccccccccccc"
      },
      lane: "frontline",
      frontlineActive: false,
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
      ]
    }
  },
} as const;

export const candidateMemberEvidence = {
  bytes: "{\"schemaVersion\":1,\"result\":{\"outcomeKey\":\"sha256:185f9008ce5a3387672ce0953157b2cc13e586da3711c3ecce96e01a33005d4b\",\"resultDigest\":\"sha256:e4db87b0b738c04b0c728bc3b25c1ad1a1933762f5b50ef50e01233dbdad115d\"},\"binding\":{\"kind\":\"candidate-member\",\"candidate\":{\"workUnit\":\"example\",\"candidateId\":\"sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635\"},\"deliveryMember\":{\"kind\":\"delivery-member\",\"planId\":\"123e4567-e89b-42d3-a456-426614174000\",\"deliverableId\":\"sha256:2376c3c2ff8b24dfee92d01b00b11cce5b3e6bfa67e35e11ad020d48403432b7\",\"workUnitId\":\"example\",\"head\":\"cccccccccccccccccccccccccccccccccccccccc\"}},\"dispositionSet\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"targetId\":\"sha256:8ddfdb62fca821b6a1424e009e94870063caff0d74d7e24a16e33526579cd9bf\",\"producerId\":\"sha256:185f9008ce5a3387672ce0953157b2cc13e586da3711c3ecce96e01a33005d4b\",\"resultDigest\":\"sha256:e4db87b0b738c04b0c728bc3b25c1ad1a1933762f5b50ef50e01233dbdad115d\",\"policyVersion\":\"sha256:22d7a0a66cdb4c602a060ace313bd3aec2333bf5d900317f3143f7c03aed81ec\",\"frontlineBinding\":{\"operationId\":\"sha256:185f9008ce5a3387672ce0953157b2cc13e586da3711c3ecce96e01a33005d4b\",\"sourceBindingId\":\"sha256:0fc0dad93d3702183cdb4ce70ca9305c7e7dd9fec55b574e4932bdb12ae18cf7\",\"outcomeDigest\":\"sha256:e4db87b0b738c04b0c728bc3b25c1ad1a1933762f5b50ef50e01233dbdad115d\"},\"proposedBy\":\"proposer\",\"proposedVerification\":\"full\",\"findings\":[{\"findingId\":\"finding-1\",\"sourceIdentity\":\"coderabbit-cli\",\"locus\":\"src/main.ts:1\",\"verificationRefs\":[\"finding:1\"],\"reportedSeverity\":\"major\",\"rationale\":\"The source was checked.\",\"recommendation\":\"Record the approved response.\",\"openQuestions\":[],\"sourceVerification\":\"verified\",\"verifiedSeverity\":\"major\",\"disposition\":\"defer\",\"gating\":\"blocking\"}],\"dispositionSetId\":\"sha256:b676d28d202db014585f3aacbcdbb3c542a7763d9b571024a51106d9ef21cb9d\"},\"approval\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"targetId\":\"sha256:8ddfdb62fca821b6a1424e009e94870063caff0d74d7e24a16e33526579cd9bf\",\"dispositionSetId\":\"sha256:b676d28d202db014585f3aacbcdbb3c542a7763d9b571024a51106d9ef21cb9d\",\"approvedBy\":\"andrew\",\"approvedAt\":\"2026-10-19T13:00:00Z\"},\"predecessorDispositionSetId\":null,\"successorDispositionSetId\":null,\"responsePolicyRequest\":{\"schemaVersion\":1,\"target\":{\"repository\":\"local/repo-1\",\"pullRequest\":null,\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\"},\"lane\":\"frontline\",\"frontlineActive\":false,\"standardReview\":{\"obligation\":\"recommended\",\"reasons\":[\"routine-code\"],\"rubricVersion\":\"standard-review/v1\",\"rubricDigest\":\"sha256:1111111111111111111111111111111111111111111111111111111111111111\",\"retrigger\":\"full-final\",\"count\":1},\"completedPasses\":1,\"attempts\":[{\"sourceId\":\"coderabbit-cli\",\"outcome\":\"findings\",\"reviewOperationId\":\"sha256:185f9008ce5a3387672ce0953157b2cc13e586da3711c3ecce96e01a33005d4b\"}]}}",
  expected: {
    schemaVersion: 1,
    result: {
      outcomeKey: "sha256:185f9008ce5a3387672ce0953157b2cc13e586da3711c3ecce96e01a33005d4b",
      resultDigest: "sha256:e4db87b0b738c04b0c728bc3b25c1ad1a1933762f5b50ef50e01233dbdad115d"
    },
    binding: {
      kind: "candidate-member",
      candidate: {
        workUnit: "example",
        candidateId: "sha256:02acdee5b29e6ebb6a0b967d46b3fda93a4a2427abea42d93db5de754282d635"
      },
      deliveryMember: {
        kind: "delivery-member",
        planId: "123e4567-e89b-42d3-a456-426614174000",
        deliverableId: "sha256:2376c3c2ff8b24dfee92d01b00b11cce5b3e6bfa67e35e11ad020d48403432b7",
        workUnitId: "example",
        head: "cccccccccccccccccccccccccccccccccccccccc"
      }
    },
    dispositionSet: {
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      targetId: "sha256:8ddfdb62fca821b6a1424e009e94870063caff0d74d7e24a16e33526579cd9bf",
      producerId: "sha256:185f9008ce5a3387672ce0953157b2cc13e586da3711c3ecce96e01a33005d4b",
      resultDigest: "sha256:e4db87b0b738c04b0c728bc3b25c1ad1a1933762f5b50ef50e01233dbdad115d",
      policyVersion: "sha256:22d7a0a66cdb4c602a060ace313bd3aec2333bf5d900317f3143f7c03aed81ec",
      frontlineBinding: {
        operationId: "sha256:185f9008ce5a3387672ce0953157b2cc13e586da3711c3ecce96e01a33005d4b",
        sourceBindingId: "sha256:0fc0dad93d3702183cdb4ce70ca9305c7e7dd9fec55b574e4932bdb12ae18cf7",
        outcomeDigest: "sha256:e4db87b0b738c04b0c728bc3b25c1ad1a1933762f5b50ef50e01233dbdad115d"
      },
      proposedBy: "proposer",
      proposedVerification: "full",
      findings: [
        {
          findingId: "finding-1",
          sourceIdentity: "coderabbit-cli",
          locus: "src/main.ts:1",
          verificationRefs: [
            "finding:1"
          ],
          reportedSeverity: "major",
          rationale: "The source was checked.",
          recommendation: "Record the approved response.",
          openQuestions: [],
          sourceVerification: "verified",
          verifiedSeverity: "major",
          disposition: "defer",
          gating: "blocking"
        }
      ],
      dispositionSetId: "sha256:b676d28d202db014585f3aacbcdbb3c542a7763d9b571024a51106d9ef21cb9d"
    },
    approval: {
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      targetId: "sha256:8ddfdb62fca821b6a1424e009e94870063caff0d74d7e24a16e33526579cd9bf",
      dispositionSetId: "sha256:b676d28d202db014585f3aacbcdbb3c542a7763d9b571024a51106d9ef21cb9d",
      approvedBy: "andrew",
      approvedAt: "2026-10-19T13:00:00Z"
    },
    predecessorDispositionSetId: null,
    successorDispositionSetId: null,
    responsePolicyRequest: {
      schemaVersion: 1,
      target: {
        repository: "local/repo-1",
        pullRequest: null,
        headSha: "cccccccccccccccccccccccccccccccccccccccc"
      },
      lane: "frontline",
      frontlineActive: false,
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
          reviewOperationId: "sha256:185f9008ce5a3387672ce0953157b2cc13e586da3711c3ecce96e01a33005d4b"
        }
      ]
    }
  },
} as const;

export const frontlinePolicyEvidence = {
  bytes: "{\"schemaVersion\":1,\"result\":{\"outcomeKey\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"resultDigest\":\"sha256:9f372dbc9a1746e4f4541857d4a15b818c94d1a06c516623bfdcc6dd02279978\"},\"binding\":null,\"dispositionSet\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\",\"producerId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"resultDigest\":\"sha256:9f372dbc9a1746e4f4541857d4a15b818c94d1a06c516623bfdcc6dd02279978\",\"policyVersion\":\"sha256:22d7a0a66cdb4c602a060ace313bd3aec2333bf5d900317f3143f7c03aed81ec\",\"frontlineBinding\":{\"operationId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"sourceBindingId\":\"sha256:f9b34e98a82f5ad45871f1e483e377fafe01aabe207f92e1bbc69fc4f62fe9d6\",\"outcomeDigest\":\"sha256:9f372dbc9a1746e4f4541857d4a15b818c94d1a06c516623bfdcc6dd02279978\"},\"proposedBy\":\"proposer\",\"proposedVerification\":\"full\",\"findings\":[{\"findingId\":\"finding-1\",\"sourceIdentity\":\"coderabbit-cli\",\"locus\":\"src/example.ts:1\",\"verificationRefs\":[\"finding:1\"],\"reportedSeverity\":\"minor\",\"rationale\":\"The source was checked.\",\"recommendation\":\"Record the approved response.\",\"openQuestions\":[],\"sourceVerification\":\"verified\",\"verifiedSeverity\":\"minor\",\"disposition\":\"defer\",\"gating\":\"record-only\"}],\"dispositionSetId\":\"sha256:cbb3a2bdf3b5850bbd65c289a4ec19918a5071897ce3d4e13af5f1748f31580e\"},\"approval\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\",\"dispositionSetId\":\"sha256:cbb3a2bdf3b5850bbd65c289a4ec19918a5071897ce3d4e13af5f1748f31580e\",\"approvedBy\":\"andrew\",\"approvedAt\":\"2026-10-19T13:00:00Z\"},\"predecessorDispositionSetId\":null,\"successorDispositionSetId\":null,\"responsePolicyRequest\":{\"schemaVersion\":1,\"target\":{\"repository\":\"local/123e4567-e89b-42d3-a456-426614174099\",\"pullRequest\":null,\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\"},\"lane\":\"frontline\",\"frontlineActive\":true,\"standardReview\":{\"obligation\":\"recommended\",\"reasons\":[\"routine-code\"],\"rubricVersion\":\"standard-review/v1\",\"rubricDigest\":\"sha256:1111111111111111111111111111111111111111111111111111111111111111\",\"retrigger\":\"full-final\",\"count\":1},\"completedPasses\":1,\"attempts\":[{\"sourceId\":\"coderabbit-cli\",\"outcome\":\"findings\",\"reviewOperationId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\"}],\"ceilingOverride\":{\"target\":{\"repository\":\"local/123e4567-e89b-42d3-a456-426614174099\",\"pullRequest\":null,\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\"},\"lane\":\"frontline\",\"exhaustedPassCount\":1,\"nextPass\":2}}}",
  expected: {
    schemaVersion: 1,
    result: {
      outcomeKey: "sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2",
      resultDigest: "sha256:9f372dbc9a1746e4f4541857d4a15b818c94d1a06c516623bfdcc6dd02279978"
    },
    binding: null,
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
    approval: {
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      targetId: "sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824",
      dispositionSetId: "sha256:cbb3a2bdf3b5850bbd65c289a4ec19918a5071897ce3d4e13af5f1748f31580e",
      approvedBy: "andrew",
      approvedAt: "2026-10-19T13:00:00Z"
    },
    predecessorDispositionSetId: null,
    successorDispositionSetId: null,
    responsePolicyRequest: {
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
    }
  },
} as const;

export const uncountedFrontlinePassEvidence = {
  bytes: "{\"schemaVersion\":1,\"result\":{\"outcomeKey\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"resultDigest\":\"sha256:9f372dbc9a1746e4f4541857d4a15b818c94d1a06c516623bfdcc6dd02279978\"},\"binding\":null,\"dispositionSet\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\",\"producerId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"resultDigest\":\"sha256:9f372dbc9a1746e4f4541857d4a15b818c94d1a06c516623bfdcc6dd02279978\",\"policyVersion\":\"sha256:22d7a0a66cdb4c602a060ace313bd3aec2333bf5d900317f3143f7c03aed81ec\",\"frontlineBinding\":{\"operationId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\",\"sourceBindingId\":\"sha256:f9b34e98a82f5ad45871f1e483e377fafe01aabe207f92e1bbc69fc4f62fe9d6\",\"outcomeDigest\":\"sha256:9f372dbc9a1746e4f4541857d4a15b818c94d1a06c516623bfdcc6dd02279978\"},\"proposedBy\":\"proposer\",\"proposedVerification\":\"full\",\"findings\":[{\"findingId\":\"finding-1\",\"sourceIdentity\":\"coderabbit-cli\",\"locus\":\"src/example.ts:1\",\"verificationRefs\":[\"finding:1\"],\"reportedSeverity\":\"minor\",\"rationale\":\"The source was checked.\",\"recommendation\":\"Record the approved response.\",\"openQuestions\":[],\"sourceVerification\":\"verified\",\"verifiedSeverity\":\"minor\",\"disposition\":\"defer\",\"gating\":\"record-only\"}],\"dispositionSetId\":\"sha256:cbb3a2bdf3b5850bbd65c289a4ec19918a5071897ce3d4e13af5f1748f31580e\"},\"approval\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"targetId\":\"sha256:7b7e3c37cb4cb0cf80f8b67c02d01c71b0a5894fff76f757cd42c7813bbc6824\",\"dispositionSetId\":\"sha256:cbb3a2bdf3b5850bbd65c289a4ec19918a5071897ce3d4e13af5f1748f31580e\",\"approvedBy\":\"andrew\",\"approvedAt\":\"2026-10-19T13:00:00Z\"},\"predecessorDispositionSetId\":null,\"successorDispositionSetId\":null,\"responsePolicyRequest\":{\"schemaVersion\":1,\"target\":{\"repository\":\"local/123e4567-e89b-42d3-a456-426614174099\",\"pullRequest\":null,\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\"},\"lane\":\"frontline\",\"frontlineActive\":true,\"standardReview\":{\"obligation\":\"recommended\",\"reasons\":[\"routine-code\"],\"rubricVersion\":\"standard-review/v1\",\"rubricDigest\":\"sha256:1111111111111111111111111111111111111111111111111111111111111111\",\"retrigger\":\"full-final\",\"count\":1},\"completedPasses\":0,\"attempts\":[{\"sourceId\":\"coderabbit-cli\",\"outcome\":\"findings\",\"reviewOperationId\":\"sha256:b86761d1288cd1753be777b7da258ad70e0f021d32f3b5537963529a91fc89c2\"}],\"ceilingOverride\":{\"target\":{\"repository\":\"local/123e4567-e89b-42d3-a456-426614174099\",\"pullRequest\":null,\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\"},\"lane\":\"frontline\",\"exhaustedPassCount\":1,\"nextPass\":2}}}",
  expected: false,
} as const;

export const frontlineActiveStandardEvidence = {
  bytes: "{\"schemaVersion\":1,\"result\":{\"outcomeKey\":\"local-d9359f8f6c2c740777697ba49b322ff4cc719ba65243c4ac27ff7077db5b23be\",\"resultDigest\":\"sha256:552021b6a3b05186fee17d9bb989ed4db79130da6b480a1df71f1d97e9dd1df8\"},\"binding\":null,\"dispositionSet\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"targetId\":\"sha256:d4289a08f0d41356739446723949aaf892a2de41fb6510f6f065a4c93b26bcbd\",\"producerId\":\"local-d9359f8f6c2c740777697ba49b322ff4cc719ba65243c4ac27ff7077db5b23be\",\"resultDigest\":\"sha256:552021b6a3b05186fee17d9bb989ed4db79130da6b480a1df71f1d97e9dd1df8\",\"policyVersion\":\"sha256:01b4e84f67cc73c9b2576ee5afec8b02d245bcf01af60ea7538b3a6f68ce36a6\",\"rubricVersion\":\"standard-review/v1\",\"rubricDigest\":\"sha256:a15d03460e918ad4a507a405a283bb5f4652e3aba9aa61779fc0f7765ead0017\",\"proposedBy\":\"proposer\",\"proposedVerification\":\"full\",\"findings\":[{\"findingId\":\"finding-1\",\"sourceIdentity\":\"evaluator-1\",\"locus\":\"src/example.ts:1\",\"verificationRefs\":[\"finding:1\"],\"reportedSeverity\":\"minor\",\"rationale\":\"The source was checked.\",\"recommendation\":\"Record the approved response.\",\"openQuestions\":[],\"sourceVerification\":\"verified\",\"verifiedSeverity\":\"minor\",\"disposition\":\"defer\",\"gating\":\"record-only\"}],\"dispositionSetId\":\"sha256:7eca8ea841e4ed354821423e4173dfe92c4dcb13dc32166dedcb39009174edf1\"},\"approval\":{\"schemaVersion\":2,\"semanticsVersion\":\"review-gate/v2\",\"targetId\":\"sha256:d4289a08f0d41356739446723949aaf892a2de41fb6510f6f065a4c93b26bcbd\",\"dispositionSetId\":\"sha256:7eca8ea841e4ed354821423e4173dfe92c4dcb13dc32166dedcb39009174edf1\",\"approvedBy\":\"andrew\",\"approvedAt\":\"2026-10-19T13:00:00Z\"},\"predecessorDispositionSetId\":null,\"successorDispositionSetId\":null,\"responsePolicyRequest\":{\"schemaVersion\":1,\"target\":{\"repository\":\"local/repo-1\",\"pullRequest\":null,\"headSha\":\"cccccccccccccccccccccccccccccccccccccccc\"},\"lane\":\"standard\",\"frontlineActive\":true,\"standardReview\":{\"obligation\":\"required\",\"reasons\":[\"sensitive-change-set\"],\"rubricVersion\":\"standard-review/v1\",\"rubricDigest\":\"sha256:a15d03460e918ad4a507a405a283bb5f4652e3aba9aa61779fc0f7765ead0017\",\"retrigger\":\"full-final\",\"count\":1},\"completedPasses\":1,\"attempts\":[{\"sourceId\":\"delegated-agent\",\"outcome\":\"findings\",\"reviewOperationId\":\"local-d9359f8f6c2c740777697ba49b322ff4cc719ba65243c4ac27ff7077db5b23be\"}]}}",
  expected: {
    schemaVersion: 1,
    result: {
      outcomeKey: "local-d9359f8f6c2c740777697ba49b322ff4cc719ba65243c4ac27ff7077db5b23be",
      resultDigest: "sha256:552021b6a3b05186fee17d9bb989ed4db79130da6b480a1df71f1d97e9dd1df8"
    },
    binding: null,
    dispositionSet: {
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      targetId: "sha256:d4289a08f0d41356739446723949aaf892a2de41fb6510f6f065a4c93b26bcbd",
      producerId: "local-d9359f8f6c2c740777697ba49b322ff4cc719ba65243c4ac27ff7077db5b23be",
      resultDigest: "sha256:552021b6a3b05186fee17d9bb989ed4db79130da6b480a1df71f1d97e9dd1df8",
      policyVersion: "sha256:01b4e84f67cc73c9b2576ee5afec8b02d245bcf01af60ea7538b3a6f68ce36a6",
      rubricVersion: "standard-review/v1",
      rubricDigest: "sha256:a15d03460e918ad4a507a405a283bb5f4652e3aba9aa61779fc0f7765ead0017",
      proposedBy: "proposer",
      proposedVerification: "full",
      findings: [
        {
          findingId: "finding-1",
          sourceIdentity: "evaluator-1",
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
      dispositionSetId: "sha256:7eca8ea841e4ed354821423e4173dfe92c4dcb13dc32166dedcb39009174edf1"
    },
    approval: {
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      targetId: "sha256:d4289a08f0d41356739446723949aaf892a2de41fb6510f6f065a4c93b26bcbd",
      dispositionSetId: "sha256:7eca8ea841e4ed354821423e4173dfe92c4dcb13dc32166dedcb39009174edf1",
      approvedBy: "andrew",
      approvedAt: "2026-10-19T13:00:00Z"
    },
    predecessorDispositionSetId: null,
    successorDispositionSetId: null,
    responsePolicyRequest: {
      schemaVersion: 1,
      target: {
        repository: "local/repo-1",
        pullRequest: null,
        headSha: "cccccccccccccccccccccccccccccccccccccccc"
      },
      lane: "standard",
      frontlineActive: true,
      standardReview: {
        obligation: "required",
        reasons: [
          "sensitive-change-set"
        ],
        rubricVersion: "standard-review/v1",
        rubricDigest: "sha256:a15d03460e918ad4a507a405a283bb5f4652e3aba9aa61779fc0f7765ead0017",
        retrigger: "full-final",
        count: 1
      },
      completedPasses: 1,
      attempts: [
        {
          sourceId: "delegated-agent",
          outcome: "findings",
          reviewOperationId: "local-d9359f8f6c2c740777697ba49b322ff4cc719ba65243c4ac27ff7077db5b23be"
        }
      ]
    }
  },
} as const;

