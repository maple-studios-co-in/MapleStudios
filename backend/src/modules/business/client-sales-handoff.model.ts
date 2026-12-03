import mongoose,{Schema,model,type Model} from 'mongoose';
export interface IClientSalesHandoff {
 _id:string;leadId:string;clientId:string;requestKey:string;
 contact:{name:string;email:string;phone:string};source:string;sourceUrl:string;enquiryIds:string[];
 acceptedScope:string;proposalReference:string;proposalId?:string;proposalVersion?:number;proposalContentHash?:string;
 approvalReference:string;commercialTerms:string;recordedAt:Date;recordedBy:string;recordedById?:string;
}
const schema=new Schema<IClientSalesHandoff>({
 _id:String,leadId:{type:String,required:true},clientId:{type:String,required:true},requestKey:{type:String,required:true},
 contact:{type:new Schema({name:String,email:String,phone:String},{_id:false}),required:true},
 source:String,sourceUrl:String,enquiryIds:{type:[String],default:[]},acceptedScope:String,proposalReference:String,
 proposalId:String,proposalVersion:Number,proposalContentHash:String,approvalReference:String,commercialTerms:String,
 recordedAt:{type:Date,required:true},recordedBy:{type:String,required:true},recordedById:String,
},{collection:'client_sales_handoffs',versionKey:false});
schema.index({leadId:1},{unique:true});schema.index({clientId:1,recordedAt:-1,_id:1});
export const ClientSalesHandoff:Model<IClientSalesHandoff>=(mongoose.models.ClientSalesHandoff as Model<IClientSalesHandoff>|undefined)??model<IClientSalesHandoff>('ClientSalesHandoff',schema);
