/** Partial close consumes exactly the bound version or resolves a legacy digest once. */
import {expect,it} from "vitest";
import {createInboxHarness,entry} from "../../../helpers/inbox-harness.js";
import {listInbox} from "../../../../src/lib/inbox/listing.js";
import {removePartialOrigin} from "../../../../src/lib/inbox/partial-origin.js";
import {success} from "../../../helpers/store/suite-tools.js";
import {inboxEntrySourceDigest} from "../../../../src/lib/user-sync/inbox-writer.js";
it("removes version-bound project origin and reports absent when repeated",async()=>{
 const h=createInboxHarness();await h.inbox("project");const listed=await listInbox({list:"project"},h.context);if(listed.state==="refused"||!listed.entries[0])throw new Error("No capture");
 const binding={errand:"small-fix",originEntry:"project:12345678",originEntryVersion:listed.entries[0].version};
 expect(await removePartialOrigin(binding,h.context)).toMatchObject({result:{disposition:"removed"}});
 expect(await removePartialOrigin(binding,h.context)).toMatchObject({result:{disposition:"absent"}});
});
it("retains mismatched legacy digest and resolves a matching digest to the current ID/version",async()=>{
 const h=createInboxHarness();const saved=await h.inbox("personal");
 expect(await removePartialOrigin({errand:"small-fix",originEntry:"Concern",originEntrySourceDigest:`sha256:${"a".repeat(64)}`},h.context,inboxEntrySourceDigest)).toMatchObject({result:{disposition:"retained"}});
 expect(await removePartialOrigin({errand:"small-fix",originEntry:"Concern",originEntrySourceDigest:inboxEntrySourceDigest(saved.content,"Concern")},h.context,inboxEntrySourceDigest)).toMatchObject({result:{disposition:"removed"}});
});
it("lets the Errand close once its entry has gone, though no receipt can be read",async()=>{
 const h=createInboxHarness();await h.inbox("project","");const list=h.context.store.list.bind(h.context.store);
 h.context.store.list=input=>input.kind?.endsWith("/routing-receipt")?Promise.resolve({status:"ok",result:{status:"unreadable",condition:"No receipt can be read.",remedy:{text:"Repair them."}}}):list(input);
 expect(await removePartialOrigin({errand:"small-fix",originEntry:"project:12345678",originEntryVersion:"v1:0123456789abcdef"},h.context)).toEqual({status:"ok",result:{disposition:"absent"}});
});
it("keeps an entry whose open comment hides another, which would go with it",async()=>{
 const h=createInboxHarness();await h.inbox("project",`${entry("12345678","Concern","Prose <!-- never closed")}\n\n${entry("87654321","Hidden")}`);
 const listed=await listInbox({list:"project"},h.context);if(listed.state==="refused"||!listed.entries[0])throw new Error("No capture");
 const {version}=listed.entries[0],before=success(await h.context.store.version());
 expect(await removePartialOrigin({errand:"small-fix",originEntry:"project:12345678",originEntryVersion:version},h.context)).toEqual({status:"ok",result:{disposition:"retained",foundVersion:version}});
 expect(success(await h.context.store.version())).toBe(before);
});
