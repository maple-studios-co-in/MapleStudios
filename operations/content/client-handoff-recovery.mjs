import {createRequire} from 'node:module';
import {isDeepStrictEqual} from 'node:util';
const require=createRequire(new URL('../../backend/package.json',import.meta.url));
const {ObjectId}=require('mongoose').mongo;
const objectId=value=>typeof value==='string'&&/^[a-f0-9]{24}$/i.test(value)?new ObjectId(value):null;

// Capsules are immutable/gated. Their mutable domain parents are validated for
// relationship consistency; this does not claim byte snapshots of every lead.
export async function verifyClientHandoffs(db){
 const capsules=db.collection('client_sales_handoffs');
 for await(const row of capsules.find()){
  const lead=objectId(row.leadId)&&await db.collection('leads').findOne({_id:objectId(row.leadId)});
  if(!lead)throw Error('Missing parent lead for client handoff '+row._id);
  const h=lead.handoff;
  if(!h||!lead.deliveryContextRetained||row._id!==row.leadId)throw Error('Inconsistent client handoff parent '+row._id);
  const expected={leadId:row.leadId,clientId:h.clientId,requestKey:h.requestKey,contact:{name:h.contactName,email:h.email,phone:h.phone},source:h.source,sourceUrl:h.sourceUrl,enquiryIds:h.enquiryIds??[],acceptedScope:h.acceptedScope,proposalReference:h.proposalReference,proposalId:h.proposalId,proposalVersion:h.proposalVersion,proposalContentHash:h.proposalContentHash,approvalReference:h.approvalReference,commercialTerms:h.commercialTerms??'',recordedAt:h.requestedAt,recordedBy:h.requestedBy,recordedById:h.requestedById};
  for(const [key,value] of Object.entries(expected))if(!isDeepStrictEqual(row[key],value))throw Error('Inconsistent client handoff snapshot '+row._id+' field '+key);
  if(!objectId(row.clientId)||!await db.collection('businessclients').findOne({_id:objectId(row.clientId)}))throw Error('Missing client for client handoff '+row._id);
  for(const id of row.enquiryIds){
   if(!objectId(id)||!await db.collection('inquiries').findOne({_id:objectId(id),leadId:row.leadId}))throw Error('Missing linked enquiry for client handoff '+row._id);
  }
 }
 // A reserved/incomplete handoff may legitimately lack its capsule after a crash.
 // Completed pre-schema8 handoffs have no marker and remain valid legacy data.
 for await(const lead of db.collection('leads').find({deliveryContextRetained:true,'handoff.completedAt':{$exists:true,$ne:null}})){
  if(!await capsules.findOne({_id:String(lead._id),clientId:lead.handoff.clientId,requestKey:lead.handoff.requestKey}))throw Error('Missing completed client handoff capsule '+lead._id);
 }
}
