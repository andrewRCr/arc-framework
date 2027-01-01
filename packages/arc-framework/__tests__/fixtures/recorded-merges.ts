/** merges this repository has made, each with what happened to its branch and the verdict an earlier replay gave it */

/** one thing that happened to a branch before its merge */
export interface RecordedEvent {
  /**
   * `gate` is the ask before the change was first committed, `fixes` an ask to fix what a check of it found, and `other`
   * a later ask that can give no word. `commit` is a commit that no ask accounts for.
   */
  readonly kind: "gate" | "fixes" | "other" | "commit";
  /** the branch's head once it was over */
  readonly head: string;
  /** whether the answer approved the merge ahead, at that head */
  readonly gaveWord: boolean;
}

/** one merge, and the verdict the rules for a merge given ahead have to give it */
export interface RecordedMerge {
  readonly pullRequest: number;
  /** its first parent is the base it landed on, and its second the head it landed */
  readonly mergeCommit: string;
  /** `pass`, or the first of path, size and word that stops the merge */
  readonly verdict: "pass" | "path" | "size" | "word";
  /** in the order they happened */
  readonly events: readonly RecordedEvent[];
}

/**
 * every merge the replay covered. it judged them before these rules were code, so a verdict here is evidence about the
 * code and is never changed to agree with it.
 */
export const RECORDED_MERGES: readonly RecordedMerge[] = [
  { pullRequest: 1435, mergeCommit: "c77ef5c4742ac2744953576b1c1e41d73dd04871", verdict: "pass", events: [
    { kind: "gate", head: "d93037b4883c01f9da884bf1120509e6cc234e42", gaveWord: true },
  ] },
  { pullRequest: 1438, mergeCommit: "a7cda68d9aef68ad47cc3ca72d06c3f5af44ded3", verdict: "pass", events: [
    { kind: "gate", head: "659a46939280bc8d36125d8c99c9701b4b3b5972", gaveWord: true },
  ] },
  { pullRequest: 1439, mergeCommit: "faaf1623ec7afc3ced2dceab26ccb68ccfdda7af", verdict: "path", events: [
    { kind: "gate", head: "e0b75edd4a9ba16470b481b4ffc99ed5c333118f", gaveWord: true },
  ] },
  { pullRequest: 1440, mergeCommit: "2d79a94eb112cca1c666df48bc2278862bed444d", verdict: "path", events: [
    { kind: "gate", head: "548b5eef2612f362e0b9290b300ad216daece507", gaveWord: true },
  ] },
  { pullRequest: 1442, mergeCommit: "6ce6ecd1be4fc43b4cbc7098da77d639ade7a460", verdict: "pass", events: [
    { kind: "gate", head: "232a0f33931322eac5e4e0889338e1a0b3023f5c", gaveWord: true },
  ] },
  { pullRequest: 1443, mergeCommit: "4d3241edb19a2d667e8e2a7ec18d0b411146778d", verdict: "path", events: [
    { kind: "gate", head: "1f6c8c1d5c95dc4ac23f426a7e48613c50c2238d", gaveWord: true },
  ] },
  { pullRequest: 1444, mergeCommit: "d0ef96ca4e2bec7fa6f8ba5f2de9cf0760df5046", verdict: "path", events: [
    { kind: "gate", head: "5b46b8462fb77dbf2d0a5f095b02024e00f705e2", gaveWord: true },
  ] },
  { pullRequest: 1446, mergeCommit: "0d8d09d32d23f6d63319d313d223e3c52156724a", verdict: "pass", events: [
    { kind: "gate", head: "de614b3c521992cba94a5e399620f9d435f9f733", gaveWord: true },
  ] },
  { pullRequest: 1447, mergeCommit: "598aeb0fd4b6e9a3fda655ef327545759d967123", verdict: "pass", events: [
    { kind: "gate", head: "816240942bb0f679b96fbc74aff9e5586cdb563f", gaveWord: true },
  ] },
  { pullRequest: 1448, mergeCommit: "d4262bbeb86d6cb31898b51ca0772bbf017dcd01", verdict: "path", events: [
    { kind: "gate", head: "e383f83d9658c592d0efe55b1be0f5601fc1336e", gaveWord: true },
  ] },
  { pullRequest: 1450, mergeCommit: "4567dd3e76da7c05a51a3924008ce1c3aa584324", verdict: "size", events: [
    { kind: "gate", head: "c6262073c98c8f942002b5689847fc41bced32e1", gaveWord: true },
  ] },
  { pullRequest: 1451, mergeCommit: "a41f704162da3d923874b7232ae2e86ef2a8d497", verdict: "word", events: [
    { kind: "gate", head: "eb18936004765a09eff892ec9c82bcec23d926b9", gaveWord: true },
    { kind: "fixes", head: "822f614570a8138edd131a4ef278eef82e796811", gaveWord: true },
    { kind: "other", head: "822f614570a8138edd131a4ef278eef82e796811", gaveWord: false },
  ] },
  { pullRequest: 1453, mergeCommit: "e4f846c610784b613c2ea6c76f6ac544f31b4a20", verdict: "path", events: [
    { kind: "gate", head: "8305aa32fd03256598aa8f97153b6d158662f52c", gaveWord: true },
  ] },
  { pullRequest: 1454, mergeCommit: "61a8dd300391c9d0ad78a40bf2445dd01736106f", verdict: "path", events: [
    { kind: "gate", head: "b9d7844d80d4ca2db669d80af80f9b9dc314248c", gaveWord: true },
  ] },
  { pullRequest: 1455, mergeCommit: "0c18201c28094650b1fcb3d29288dcbb7e8b622e", verdict: "pass", events: [
    { kind: "gate", head: "03ec19f3495e9d4e6488c239d984e34f1795a4b6", gaveWord: true },
  ] },
  { pullRequest: 1457, mergeCommit: "f9e0869ab5cbc78f31fac84be067a0e6e91a9f7d", verdict: "word", events: [
    { kind: "gate", head: "4fd02eb41e71767b190aee9ccfe3272a4f932785", gaveWord: false },
  ] },
  { pullRequest: 1458, mergeCommit: "2f62d8f57360bdc9e163b9b3c25489c18cb9e518", verdict: "pass", events: [
    { kind: "gate", head: "6317a94c69eea1cc3ed591e3194819d1e549400a", gaveWord: true },
  ] },
  { pullRequest: 1460, mergeCommit: "a8764358821c72e2ec90f8c2d1adcdc0aa5e89fc", verdict: "pass", events: [
    { kind: "gate", head: "9c0e2cf59c85984adee30cca6e0f55b7cbe06dab", gaveWord: true },
  ] },
  { pullRequest: 1463, mergeCommit: "84e42fb09ec8f9f7fb200cdf0c8c03d8ceab9fdd", verdict: "path", events: [
    { kind: "gate", head: "538672c20d44988f8b0f29d916424630f25bd91f", gaveWord: false },
  ] },
  { pullRequest: 1464, mergeCommit: "413ebc05da24382ef352759520e83718570347a1", verdict: "pass", events: [
    { kind: "gate", head: "cc402711a8749cd9ce090fccffabe20d722804d6", gaveWord: true },
  ] },
  { pullRequest: 1467, mergeCommit: "b40a98de2251108856217716a2d8dc5d6815e4fe", verdict: "pass", events: [
    { kind: "gate", head: "3cccb0f8015cb73f91a5c1eff769a49050cb2e9d", gaveWord: true },
  ] },
  { pullRequest: 1468, mergeCommit: "2bb82765b14e07195b3aac36f9646e64fbc44510", verdict: "path", events: [
    { kind: "gate", head: "15ac339e83e4819da894bf20735429e4dbbefbbc", gaveWord: true },
  ] },
  { pullRequest: 1470, mergeCommit: "bab79775fd771efc06bce30eef47d9caee6aa9d7", verdict: "pass", events: [
    { kind: "gate", head: "0c91cbfcfa92d8a68402cb5e7c24feaa2a3ed313", gaveWord: true },
  ] },
  { pullRequest: 1471, mergeCommit: "2318da76247a2b9a12270aff7cbff5927363b4cd", verdict: "path", events: [
    { kind: "gate", head: "cdbfe4251dc203dff7c970335a360c216035e1e9", gaveWord: true },
  ] },
  { pullRequest: 1472, mergeCommit: "a6cb1bece0c1d6c702062d3c6ce1fe3e86d283e0", verdict: "word", events: [
    { kind: "gate", head: "2bdfae6196b9c2a99a14009142530f411de1ab46", gaveWord: true },
    { kind: "fixes", head: "c70143c69e57b46182f29f1b72352762b282002d", gaveWord: true },
    { kind: "other", head: "c70143c69e57b46182f29f1b72352762b282002d", gaveWord: false },
  ] },
  { pullRequest: 1474, mergeCommit: "a20ab07a225dece5ee64098cc054e6ccdc5e2717", verdict: "pass", events: [
    { kind: "gate", head: "b345a8be42511b474a150da9df8387496a83da11", gaveWord: true },
  ] },
  { pullRequest: 1484, mergeCommit: "151ff981f5cc2a0e2a12367e21492d89732a6c18", verdict: "pass", events: [
    { kind: "gate", head: "ccbcb6ec643899816f1544031cfc8dbf92497d84", gaveWord: true },
  ] },
  { pullRequest: 1485, mergeCommit: "4f1c606d8493f727da0d56b53a2232b9dbb5aaca", verdict: "pass", events: [
    { kind: "gate", head: "7daf20980f23f0f71ee0b03814d37513bd1c658d", gaveWord: true },
  ] },
  { pullRequest: 1490, mergeCommit: "962a358861c9ee0ebd01d2891c75a764ebe89c0a", verdict: "pass", events: [
    { kind: "gate", head: "b3b1ac32b9cd9a83eb2e706fbbb16749a6a188d1", gaveWord: true },
  ] },
  { pullRequest: 1498, mergeCommit: "b4ba075a72ceb7d2756f6844ef8a9e9dc3d29caa", verdict: "pass", events: [
    { kind: "gate", head: "c71cbad8282a1e1fb223182441b4461d7e2058ec", gaveWord: true },
  ] },
  { pullRequest: 1499, mergeCommit: "3dfb9b34912d1f9c199de0a748a70b13d2990aa5", verdict: "pass", events: [
    { kind: "gate", head: "97aa9fcc426d2963651a03395e57864546606909", gaveWord: true },
  ] },
  { pullRequest: 1500, mergeCommit: "30c871babf939710f3731e108d0fd134e411f404", verdict: "pass", events: [
    { kind: "gate", head: "e376f23816895f29f7651233d28a25f8aca20168", gaveWord: true },
  ] },
  { pullRequest: 1502, mergeCommit: "d7ba1f2d66dccf868e50bf30f2d4ced991e48f07", verdict: "pass", events: [
    { kind: "gate", head: "11100645abed88734dc44a603f174be4b167ad2f", gaveWord: true },
  ] },
  { pullRequest: 1503, mergeCommit: "d439cfc0945eff3b94e0205032d2e757bb00e1af", verdict: "pass", events: [
    { kind: "gate", head: "4ed83e14d2feaf37abb44f5c3cf4602286529df8", gaveWord: true },
  ] },
  { pullRequest: 1504, mergeCommit: "6effef5ddaea1534473901aed0de080b15d1bf01", verdict: "path", events: [
    { kind: "gate", head: "f73e0a8c7cc2e9d2de135250d41c9cfc87589333", gaveWord: true },
  ] },
  { pullRequest: 1514, mergeCommit: "092150db0ff8d55c9918254ee61d5ae0bcae1f94", verdict: "path", events: [
    { kind: "gate", head: "d0bc2a218b81d8f4d09b06f1e69e2ad688dc0daf", gaveWord: true },
  ] },
  { pullRequest: 1516, mergeCommit: "cabf5640a0eddba101e52dcef66ffd89fdd1d81c", verdict: "word", events: [
    { kind: "gate", head: "18d77f07937523686a52fb6fa3b52658f1268fae", gaveWord: true },
    { kind: "fixes", head: "6716290bfa59c6307f4e26889637f0f7636d7399", gaveWord: true },
    { kind: "other", head: "6716290bfa59c6307f4e26889637f0f7636d7399", gaveWord: false },
  ] },
  { pullRequest: 1518, mergeCommit: "a83ccaa85a60abc56a57c751e9709db47fd18973", verdict: "pass", events: [
    { kind: "gate", head: "c86e4c510dd4d12a2810555e5140f487caf3a9fc", gaveWord: true },
  ] },
  { pullRequest: 1519, mergeCommit: "a7f9b839bdef9df231d47e82df7318c614ccdacf", verdict: "pass", events: [
    { kind: "gate", head: "9ab055608616237e1dcdb6888ba8dd50639fee72", gaveWord: true },
  ] },
  { pullRequest: 1520, mergeCommit: "0dd4325d11faf12bde715cf7935e8a09acd58210", verdict: "pass", events: [
    { kind: "gate", head: "25b5d47346edde5c80ad1985df8f51dad3b10a7a", gaveWord: true },
  ] },
  { pullRequest: 1522, mergeCommit: "ed04be855aece6416a25984e1cf34859b8449e3c", verdict: "pass", events: [
    { kind: "gate", head: "c86f85bb565f186e5f8d37aa48e6ea471d7a2ff7", gaveWord: true },
  ] },
  { pullRequest: 1524, mergeCommit: "fc2156702420d9616da6bb41cdc4c8b0d446743d", verdict: "pass", events: [
    { kind: "gate", head: "0080bd6902f69a337da3dc3104d22199d30e8efa", gaveWord: true },
  ] },
  { pullRequest: 1526, mergeCommit: "0cbaf6fb51eee160f8f5d83e8252f54c8062e45d", verdict: "pass", events: [
    { kind: "gate", head: "f15eb657fafceb2ddd06633ca4eb95b911fa0ab7", gaveWord: true },
  ] },
  { pullRequest: 1528, mergeCommit: "575a731235ea5af8ccc0dd03d6c6ff0733f05ef9", verdict: "word", events: [
    { kind: "gate", head: "ed5e4e82adb0d8c0fb9b91f76c49c03b7ac6aa81", gaveWord: true },
    { kind: "fixes", head: "b0cf11febf1839c498d7076dadf72cc71f8046c4", gaveWord: true },
    { kind: "other", head: "b0cf11febf1839c498d7076dadf72cc71f8046c4", gaveWord: false },
  ] },
  { pullRequest: 1531, mergeCommit: "420149ccceb41b8ce4c3903d98da263d9945ff11", verdict: "pass", events: [
    { kind: "gate", head: "687ee0e435c5712ece49309e34ab4f4808be4667", gaveWord: true },
    { kind: "fixes", head: "9712427afccea0a9bcea6cb15b628cf60eee79f0", gaveWord: true },
  ] },
  { pullRequest: 1532, mergeCommit: "195b4a8c54ece85ad6c3bc27cc40893cd83f2dba", verdict: "pass", events: [
    { kind: "gate", head: "3bc20d64867ec04fe336acd577a66632416e7be3", gaveWord: true },
  ] },
  { pullRequest: 1542, mergeCommit: "e89d65d9b0be128343e083bf88ff87eb25fb3dda", verdict: "path", events: [
    { kind: "gate", head: "55439ab223f4f661e67a8e0166c2d8a9167da845", gaveWord: true },
  ] },
  { pullRequest: 1543, mergeCommit: "c6feca0b007f1a390842ed7321cf3b6b2cd12551", verdict: "path", events: [
    { kind: "gate", head: "623ba5abd5a692f308ac51098a26b679b132f207", gaveWord: true },
  ] },
  { pullRequest: 1545, mergeCommit: "45ac8a6cf1a4af90e91c6912318c558632789ee0", verdict: "pass", events: [
    { kind: "gate", head: "075c0b0700e71f5e9cfa58cc9c5b44ffecd5e381", gaveWord: true },
  ] },
  { pullRequest: 1546, mergeCommit: "acc3be3ae03f278c0eb58be6bd9bd42a0b75d064", verdict: "path", events: [
    { kind: "gate", head: "af9834e1ff6cefe195f369809821bb818993879d", gaveWord: true },
  ] },
  { pullRequest: 1547, mergeCommit: "aa62f3fb8ed913a0935bf49c8ac8a82f3d33c4db", verdict: "size", events: [
    { kind: "gate", head: "aabd3338726955e30f18ab405e81e4ea996d5963", gaveWord: true },
  ] },
  { pullRequest: 1551, mergeCommit: "4f57233f84feece7af4341fb8ad651b3e5d4ba1a", verdict: "path", events: [
    { kind: "gate", head: "c385b7b1e5d26c5aa517df57678bd49c944acab2", gaveWord: true },
  ] },
  { pullRequest: 1552, mergeCommit: "84bba43c82464bbb1cdebce3b7aad3d06161d240", verdict: "pass", events: [
    { kind: "gate", head: "c18c64ca513db8ed67d73d6cb0ac1bcc3ee2de57", gaveWord: true },
  ] },
  { pullRequest: 1553, mergeCommit: "8517356bc8b9782c07334151152d806607bd822d", verdict: "path", events: [
    { kind: "gate", head: "843112c54a4269e2a63beee0eb214c0ebf0ef560", gaveWord: true },
  ] },
  { pullRequest: 1554, mergeCommit: "9882ddf83e91e4a062a3d5f392d01f78f1adde66", verdict: "path", events: [
    { kind: "gate", head: "87c62a53c2b2d3c329e5c5a68a658616fe42cb91", gaveWord: true },
  ] },
  { pullRequest: 1555, mergeCommit: "6e8228c50b43831b4db03355ebf75f5ff7b937af", verdict: "path", events: [
    { kind: "gate", head: "ab2646e59a8410a67f8c7e6d466f2bb9bd9a287e", gaveWord: true },
    { kind: "fixes", head: "b3f086881c1a34fab3b628ebdf6934fc4298acd9", gaveWord: true },
    { kind: "fixes", head: "33cb64653d877cf9e50e0580aa6fe5f48dd39df5", gaveWord: true },
    { kind: "fixes", head: "0534dd129d7ffe62eb0fffba3699f9fdcfc43652", gaveWord: true },
    { kind: "fixes", head: "d0b91eea17b2f0b6d243d76fac3ba504605330d2", gaveWord: true },
    { kind: "fixes", head: "81550809b8024432bfaf50c9ea1c375012af9742", gaveWord: true },
    { kind: "fixes", head: "cd743be73e4a4975497235fea94bd0e850ece0b1", gaveWord: true },
    { kind: "other", head: "cd743be73e4a4975497235fea94bd0e850ece0b1", gaveWord: false },
  ] },
  { pullRequest: 1556, mergeCommit: "5b1fc01488225d67c42201225ab3ac30380dc01f", verdict: "path", events: [
    { kind: "gate", head: "c02b1274ea84f9d56f49435da695a98363ba1897", gaveWord: false },
  ] },
  { pullRequest: 1558, mergeCommit: "271856407582e73aa47c80de97d1cd7ced3a43e2", verdict: "path", events: [
    { kind: "gate", head: "f7de5087252434e552bd3c9a41580d2f69d8001b", gaveWord: true },
  ] },
  { pullRequest: 1560, mergeCommit: "d97eac0efb852de211841c99ec1c5c37f2bda6b3", verdict: "word", events: [
    { kind: "gate", head: "5aa4004443a74fb2830e75ea29dc11b846fbcd33", gaveWord: true },
    { kind: "other", head: "5aa4004443a74fb2830e75ea29dc11b846fbcd33", gaveWord: false },
  ] },
  { pullRequest: 1566, mergeCommit: "8c3ab53733fd54c86c59152274c4ae6fcda1dd62", verdict: "pass", events: [
    { kind: "gate", head: "73c7a9f6c682827c40f7bd8e88f8f037d631b6b0", gaveWord: true },
  ] },
  { pullRequest: 1568, mergeCommit: "77e10e154b93569a4eadfb703d24e9d2d30042ba", verdict: "pass", events: [
    { kind: "gate", head: "277740a4b7fb00b344f74a2df9760d037e032d54", gaveWord: true },
  ] },
  { pullRequest: 1573, mergeCommit: "f40c84281385746e30e5d717297d5fdc1ab55ea5", verdict: "word", events: [
    { kind: "gate", head: "5552c7087e2715ca6e1892fdee96d6f7c25cc810", gaveWord: true },
    { kind: "commit", head: "b0607a1bbd10db6cd2f75fb5c6bb06494efce022", gaveWord: false },
  ] },
  { pullRequest: 1575, mergeCommit: "9d965e4ea48213369ea6ed8fd2ab438448e85b64", verdict: "path", events: [
    { kind: "gate", head: "39017f8a24716348e452ee22475464cdfa4cdca6", gaveWord: true },
  ] },
  { pullRequest: 1581, mergeCommit: "01452e2c63be56c8843d300c7ad0dc0bcd6f57e5", verdict: "pass", events: [
    { kind: "gate", head: "924b3bb61d43a652820a0d2e8c5c3d0d6151d89f", gaveWord: true },
  ] },
  { pullRequest: 1583, mergeCommit: "549e998efed446c84bfd330b8e038205b7947798", verdict: "path", events: [
    { kind: "gate", head: "44dcdcf60e4571b403ed3c17b5d814f6d1201a1b", gaveWord: true },
    { kind: "commit", head: "244501b4e6433d2e6d5175fc05cd841e3ffef00f", gaveWord: false },
  ] },
  { pullRequest: 1586, mergeCommit: "7113bd1c9c9ac96869fb7adf0f63d303e08458ea", verdict: "path", events: [
    { kind: "gate", head: "a0192e921ce24a18d6bbf16984b9901712ed78ff", gaveWord: true },
  ] },
  { pullRequest: 1587, mergeCommit: "a072d7b51f23f0b1c1939c504eff38c0633885e9", verdict: "pass", events: [
    { kind: "gate", head: "6f4c51aaeb9aaeec28050c5079dc40f2ba2e176b", gaveWord: true },
  ] },
  { pullRequest: 1589, mergeCommit: "bb00e081c094a0b6a2d529139a91d39f45d368b7", verdict: "pass", events: [
    { kind: "gate", head: "edd03a96143b0e0b0734b1b3fb0eb411c5554d51", gaveWord: true },
  ] },
  { pullRequest: 1591, mergeCommit: "5c9cbbd09647385fcae653e1215cdc3f66df0007", verdict: "pass", events: [
    { kind: "gate", head: "49ad3084f78fd9cd41b2d9bf23a1dd6eed0cea05", gaveWord: true },
  ] },
  { pullRequest: 1599, mergeCommit: "601b34fdf41902eecbc77513520b3edd473b8df2", verdict: "pass", events: [
    { kind: "gate", head: "8572016676a9d432262443b6b0fd1498b967a270", gaveWord: true },
  ] },
];
