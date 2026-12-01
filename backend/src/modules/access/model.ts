import mongoose, { Schema, model, type Model, type InferSchemaType } from 'mongoose';
import type { Grant } from './catalog.js';
export interface RoleRecord {name:string;description:string;grants:Grant[];status:'active'|'disabled'|'archived';revision:number;createdBy?:string;updatedBy?:string;baselineKey?:string}
const schema = new Schema<RoleRecord>({name:{type:String,required:true,maxlength:100},description:{type:String,default:'',maxlength:1000},grants:{type:[{resource:String,action:String,scope:{type:String,enum:['all','project','own']}}],default:[]},status:{type:String,enum:['active','disabled','archived'],default:'active'},revision:{type:Number,default:0},createdBy:String,updatedBy:String,baselineKey:{type:String,sparse:true,unique:true}},{timestamps:true});
export const AccessRole:Model<RoleRecord>=(mongoose.models.AccessRole as Model<RoleRecord>) || model<RoleRecord>('AccessRole',schema);
const auditSchema = new Schema({actor:{type:String,required:true},operation:{type:String,required:true},target:String,before:Schema.Types.Mixed,after:Schema.Types.Mixed,status:{type:String,enum:['pending','applied','failed'],default:'pending'},requestId:String,error:String},{timestamps:true});
type Audit = InferSchemaType<typeof auditSchema>;
export const AccessAudit:Model<Audit>=(mongoose.models.AccessAudit as Model<Audit>) || model<Audit>('AccessAudit',auditSchema);
const lockSchema=new Schema({_id:String,token:String,actor:String,acquiredAt:Date});
type Lock=InferSchemaType<typeof lockSchema>;
export const AccessLock:Model<Lock>=(mongoose.models.AccessLock as Model<Lock>) || model<Lock>('AccessLock',lockSchema);
