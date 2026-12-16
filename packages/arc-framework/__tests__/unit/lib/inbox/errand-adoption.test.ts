/** Errand entry adoption composes one atomic identity companion write set. */
import { expect, it, vi } from "vitest";
import { OwnerIdentitySchema, recordReferences, sameReference } from "../../../../src/lib/store/identity.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { prepareErrandAdoption } from "../../../../src/lib/inbox/errand-adoption.js";
import { setErrandQueue, listErrandQueue } from "../../../../src/lib/inbox/queue.js";
import { listInbox } from "../../../../src/lib/inbox/listing.js";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";

it("prepares project adoption with description, removal, queue drop and receipt, and writes nothing before batch", async () => {
 const h=createInboxHarness(); await h.inbox("project"); const target=await h.errand();
 await setErrandQueue({schemaVersion:1,members:[{inbox:"project",id:"12345678"}],expectedVersion:null},h.context);
 const plan=await prepareErrandAdoption({slug:target.reference.owner.name,from:"project:12345678"},h.context);
 expect(plan).toMatchObject({status:"ok",result:{origin:{title:"project:12345678",sourceDigest:null},writes:expect.any(Array)}});
 if(plan.status!=="ok")throw new Error(plan.refusal.condition);
 expect(plan.result.writes).toHaveLength(5);
 expect(await listInbox({list:"project"},h.context)).toMatchObject({entries:[{id:"12345678"}]});
 expect(await h.context.store.batch({writes:plan.result.writes,provenance:{verb:"errand-open",lifecycleAction:"open"}})).toMatchObject({status:"ok"});
 expect(await listInbox({list:"project"},h.context)).toMatchObject({entries:[]});
 expect(await listInbox({list:target.reference.owner.name},h.context)).toMatchObject({entries:[{id:"12345678"}]});
 expect(await listErrandQueue(h.context)).toMatchObject({members:[]});
});
it("mints text descriptions and leaves partial source bytes in place while dropping its queue reference",async()=>{
 const h=createInboxHarness();await h.inbox("personal");
 const text=await prepareErrandAdoption({slug:"fresh-text",intent:"Fresh intent"},h.context);
 expect(text).toMatchObject({status:"ok",result:{origin:null,writes:[{content:expect.stringContaining("Fresh intent")}]}});
 await setErrandQueue({schemaVersion:1,members:[{inbox:"personal",id:"12345678"}],expectedVersion:null},h.context);
 const partial=await prepareErrandAdoption({slug:"partial",from:"personal:12345678",partial:true},h.context);
 expect(partial).toMatchObject({status:"ok",result:{origin:{title:"personal:12345678",version:expect.stringMatching(/^v1:/)},writes:[{reference:{kind:"personal/errand-queue"}}]}});
 if(partial.status!=="ok")throw new Error(partial.refusal.condition);
 await h.context.store.batch({writes:partial.result.writes,provenance:{verb:"errand-open",lifecycleAction:"open"}});
 expect(await listInbox({list:"personal"},h.context)).toMatchObject({entries:[{id:"12345678"}]});
 expect(await listErrandQueue(h.context)).toMatchObject({members:[]});
});
it("re-feeds the same qualified origin to resume its existing Errand without another move",async()=>{
 const h=createInboxHarness();await h.inbox("project");const target=await h.errand();
 const plan=await prepareErrandAdoption({slug:target.reference.owner.name,from:"project:12345678"},h.context);if(plan.status!=="ok")throw new Error(plan.refusal.condition);
 await h.context.store.batch({writes:plan.result.writes,provenance:{verb:"errand-open",lifecycleAction:"open"}});
 expect(await prepareErrandAdoption({slug:target.reference.owner.name,from:"project:12345678"},h.context)).toMatchObject({status:"ok",result:{origin:{title:"project:12345678",sourceDigest:null},writes:[]}});
 expect(await prepareErrandAdoption({slug:"other",from:"project:12345678"},h.context)).toMatchObject({status:"refused",refusal:{code:"entry-held",remedy:{text:expect.stringContaining(target.reference.owner.name)}}});
});

it("links beside a minted description while preserving capture fields and date",async()=>{
 const h=createInboxHarness();await h.inbox("personal",entry().replace("- _Id:_", "- _Hold:_ `true`\n- _WU_Target:_ `target`\n- _Cites:_ `87654321`\n- _Id:_"));const target=await h.errand("linked",entry("11111111","Minted"));
 const plan=await prepareErrandAdoption({slug:target.reference.owner.name,from:"personal:12345678"},h.context);if(plan.status!=="ok")throw new Error(plan.refusal.condition);
 await h.context.store.batch({writes:plan.result.writes,provenance:{verb:"errand-link",lifecycleAction:"link"}});
 const listed=await listInbox({list:target.reference.owner.name},h.context);expect(listed).toMatchObject({entries:[{id:"11111111"},{id:"12345678",fields:{Created:"2026-01-01",Hold:"true",WU_Target:"target"}}]});
 if(listed.state!=="refused")expect(listed.entries[1]?.fields.Cites).toBeUndefined();
});
it("mints a fresh description under a slug only completed records hold, and refuses a live work unit's",async()=>{
 const h=createInboxHarness();await h.inbox("personal");
 const ended=[await h.errand("shared","",true),await h.errand("shared","",true),await h.workUnit("done","test-user","completed")];
 for(const slug of ["work-item-shared","work-item-done"]){
  const plan=await prepareErrandAdoption({slug,intent:"Fresh intent"},h.context);
  expect(plan,JSON.stringify(plan)).toMatchObject({status:"ok",result:{origin:null,writes:[{reference:{kind:"work-item/description",owner:{name:slug}},expected:null}]}});
  if(plan.status!=="ok")throw new Error(plan.refusal.condition);
  for(const generation of ended)expect(plan.result.writes[0]?.reference.owner).not.toEqual(generation.reference.owner);
 }
 await h.workUnit("live");
 expect(await prepareErrandAdoption({slug:"work-item-live",intent:"Fresh intent"},h.context)).toMatchObject({status:"refused",refusal:{code:"invalid-destination"}});
});
it("keeps a conflicted generation's refusal, and a cohort's, in a completed tie",async()=>{
 const h=createInboxHarness();await h.inbox("personal");
 const [first,second]=[await h.errand("shared","",true),await h.errand("shared","",true)];
 const read=h.context.store.read.bind(h.context.store);
 const conflicted=vi.spyOn(h.context.store,"read").mockImplementation(async input=>{const result=await read(input);
  return result.status==="ok"&&sameReference(result.result.reference,first.reference)?{...result,result:{...result.result,conflicts:[second.reference]}}:result;});
 expect(await prepareErrandAdoption({slug:"work-item-shared",intent:"Fresh intent"},h.context)).toMatchObject({status:"refused",refusal:{code:"record-conflicted"}});
 conflicted.mockRestore();
 const cohort=recordReferences["cohort/document"](OwnerIdentitySchema.parse({type:"cohort",name:"work-item-shared"}));
 vi.spyOn(h.context.store,"lookup").mockResolvedValue({status:"refused",refusal:{code:"ambiguous-match",class:"recoverable",candidates:[first.reference,cohort],
  tie:{liveness:"completed",name:"current"},condition:"The lookup matches more than one record generation.",remedy:{text:"Name the intended owner by UID, then repeat the lookup."}}});
 expect(await prepareErrandAdoption({slug:"work-item-shared",intent:"Fresh intent"},h.context)).toMatchObject({status:"refused",refusal:{code:"ambiguous-match"}});
});
it("keeps a conflicted Errand's refusal behind the shipped work unit a lookup selects",async()=>{
 const h=createInboxHarness();await h.inbox("personal");
 const ended=await h.errand("held","",true);await h.workUnit("held","test-user","completed");
 const read=h.context.store.read.bind(h.context.store),conflict=recordReferences["work-item/conflict-record"](ended.reference.owner,"review-conflict");
 vi.spyOn(h.context.store,"read").mockImplementation(async input=>{const result=await read(input);
  return result.status==="ok"&&sameReference(result.result.reference,ended.reference)?{...result,result:{...result.result,conflicts:[conflict]}}:result;});
 expect(await prepareErrandAdoption({slug:"work-item-held",intent:"Fresh intent"},h.context)).toMatchObject({status:"refused",refusal:{code:"record-conflicted"}});
});
it("names the live generation each plan expects to resume, and none for a fresh Errand",async()=>{
 const h=createInboxHarness();await h.inbox("project");const target=await h.errand(),slug=target.reference.owner.name;
 const uid=target.reference.owner.type==="work-item"?target.reference.owner.uid:undefined;
 expect(await prepareErrandAdoption({slug,intent:"Fresh intent"},h.context)).toMatchObject({status:"ok",result:{origin:null,writes:[],resumes:uid}});
 const moved=await prepareErrandAdoption({slug,from:"project:12345678"},h.context);if(moved.status!=="ok")throw new Error(moved.refusal.condition);
 expect(moved.result.resumes).toBe(uid);
 await h.context.store.batch({writes:moved.result.writes,provenance:{verb:"errand-open",lifecycleAction:"open"}});
 expect(await prepareErrandAdoption({slug,from:"project:12345678"},h.context)).toMatchObject({status:"ok",result:{writes:[],resumes:uid}});
 const fresh=await prepareErrandAdoption({slug:"fresh-text",intent:"Fresh intent"},h.context);if(fresh.status!=="ok")throw new Error(fresh.refusal.condition);
 expect(fresh.result.resumes).toBeUndefined();
});
it("resumes the generation the entry's holder named when it closes before the slug's second read",async()=>{
 const h=createInboxHarness();await h.inbox("project");const target=await h.errand(),slug=target.reference.owner.name;
 const uid=target.reference.owner.type==="work-item"?target.reference.owner.uid:undefined;
 const moved=await prepareErrandAdoption({slug,from:"project:12345678"},h.context);if(moved.status!=="ok")throw new Error(moved.refusal.condition);
 await h.context.store.batch({writes:moved.result.writes,provenance:{verb:"errand-open",lifecycleAction:"open"}});
 // The holder check finds the Errand live; from the slug's own read on, it has closed with the entry archived in its description.
 const read=h.context.store.read.bind(h.context.store),lookup=h.context.store.lookup.bind(h.context.store);let closed=false;
 vi.spyOn(h.context.store,"lookup").mockImplementation(async input=>{if(input.kind==="slug"&&input.slug===slug)closed=true;return lookup(input);});
 vi.spyOn(h.context.store,"read").mockImplementation(async input=>{const result=await read(input);
  return closed&&result.status==="ok"&&sameReference(result.result.reference,target.reference)
   ?{...result,result:{...result.result,placement:{kind:"completed",quarter:ArchiveQuarterSchema.parse("2026-q1")}}}:result;});
 expect(await prepareErrandAdoption({slug,from:"project:12345678"},h.context)).toMatchObject({status:"ok",result:{writes:[],resumes:uid}});
 expect(closed).toBe(true);
});
it("refuses a partial open of a capture a stored Errand holds, since a partial open cannot resume it",async()=>{
 const h=createInboxHarness();await h.inbox("project");const target=await h.errand(),slug=target.reference.owner.name;
 const moved=await prepareErrandAdoption({slug,from:"project:12345678"},h.context);if(moved.status!=="ok")throw new Error(moved.refusal.condition);
 await h.context.store.batch({writes:moved.result.writes,provenance:{verb:"errand-open",lifecycleAction:"open"}});
 expect(await prepareErrandAdoption({slug,from:"project:12345678",partial:true},h.context))
  .toMatchObject({status:"refused",refusal:{code:"entry-held",remedy:{text:expect.stringContaining(slug)}}});
});
