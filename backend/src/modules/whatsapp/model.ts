import mongoose,{Schema} from 'mongoose';
const messageSchema=new Schema({
 account:{type:String,required:true},phone:{type:String,required:true},eventKey:{type:String,required:true,unique:true},
 conversation:{type:String,required:true,index:true},peerCipher:{type:String,required:true},peerType:{type:String,enum:['phone','bsuid'],required:true},
 phoneAliasCipher:String,deliveryRank:{type:Number,default:0},deliverySentAt:Date,deliveryFailedAt:Date,deliveryErrorCode:String,
 textCipher:String,type:{type:String,required:true},direction:{type:String,enum:['inbound','outbound'],required:true},
 providerId:String,occurredAt:{type:Date,required:true},expiresAt:{type:Date,required:true},
 state:String,actor:String,idempotencyKey:String,errorCode:String,requestHash:String,
},{timestamps:true});
messageSchema.index({expiresAt:1},{expireAfterSeconds:0});
messageSchema.index({account:1,phone:1,conversation:1,occurredAt:-1});
messageSchema.index({account:1,phone:1,providerId:1});
const receiptSchema=new Schema({eventKey:{type:String,unique:true,required:true},account:String,phone:String,providerId:String,state:String,errorCode:String,occurredAt:Date,expiresAt:Date},{timestamps:true});
receiptSchema.index({expiresAt:1},{expireAfterSeconds:0});
receiptSchema.index({account:1,phone:1,providerId:1});
const healthSchema=new Schema({key:{type:String,unique:true},verifiedAt:Date,lastEventAt:Date,checkedAt:Date,providerOk:Boolean,fingerprint:String},{timestamps:true});
export const WhatsappMessage=mongoose.models.WhatsappMessage as mongoose.Model<mongoose.InferSchemaType<typeof messageSchema>> || mongoose.model('WhatsappMessage',messageSchema);
export const WhatsappReceipt=mongoose.models.WhatsappReceipt as mongoose.Model<mongoose.InferSchemaType<typeof receiptSchema>> || mongoose.model('WhatsappReceipt',receiptSchema);
export const WhatsappHealth=mongoose.models.WhatsappHealth as mongoose.Model<mongoose.InferSchemaType<typeof healthSchema>> || mongoose.model('WhatsappHealth',healthSchema);
