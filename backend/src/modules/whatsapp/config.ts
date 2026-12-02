import { z } from 'zod';
import { AppError } from '../../lib/AppError.js';
const schema=z.object({
 WHATSAPP_ENABLED:z.enum(['true','false']).default('false'),
 WHATSAPP_SEND_ENABLED:z.enum(['true','false']).default('false'),
 WHATSAPP_PUBLISHED:z.enum(['true','false']).default('false'),
 WHATSAPP_APP_SECRET:z.string().default(''),
 WHATSAPP_VERIFY_TOKEN:z.string().default(''),
 WHATSAPP_ACCESS_TOKEN:z.string().default(''),
 WHATSAPP_BUSINESS_ACCOUNT_ID:z.string().default(''),
 WHATSAPP_PHONE_NUMBER_ID:z.string().default(''),
 WHATSAPP_API_VERSION:z.string().regex(/^v\d+\.0$/).default('v27.0'),
 WHATSAPP_RETENTION_DAYS:z.coerce.number().int().min(1).max(365).default(30),
});
export function config(){
 const parsed=schema.safeParse(process.env);
 if(!parsed.success)throw AppError.unavailable('WhatsApp configuration needs attention.');
 const c=parsed.data;
 return {enabled:c.WHATSAPP_ENABLED==='true',sendEnabled:c.WHATSAPP_SEND_ENABLED==='true',published:c.WHATSAPP_PUBLISHED==='true',secret:c.WHATSAPP_APP_SECRET,verifyToken:c.WHATSAPP_VERIFY_TOKEN,accessToken:c.WHATSAPP_ACCESS_TOKEN,account:c.WHATSAPP_BUSINESS_ACCOUNT_ID,phone:c.WHATSAPP_PHONE_NUMBER_ID,version:c.WHATSAPP_API_VERSION,retentionDays:c.WHATSAPP_RETENTION_DAYS};
}
export function configured(c=config()) {return !!(c.secret.length>=16&&c.verifyToken.length>=32&&/^\d+$/.test(c.account)&&/^\d+$/.test(c.phone));}
export function requireConfigured(){const c=config();if(!c.enabled||!configured(c))throw AppError.unavailable('WhatsApp ingestion is not configured or enabled.');return c;}
export const scope=()=>{const c=config();return {account:c.account,phone:c.phone};};
export const active=()=>({...scope(),expiresAt:{$gt:new Date()}});
