import { WhatsappMessage,WhatsappReceipt } from './model.js';
import { active } from './config.js';

type Receipt = { account?: string | null; phone?: string | null; providerId?: string | null; state?: string | null; occurredAt?: Date | null; errorCode?: string | null };
/** Persist progress separately from send acceptance so receipt expiry cannot undo it. */
export async function projectReceipt(receipt: Receipt) {
  if (!receipt.providerId || !receipt.occurredAt) return;
  const where = { account: receipt.account, phone: receipt.phone, providerId: receipt.providerId, direction: 'outbound', expiresAt: { $gt: new Date() } };
  const rank = ({ sent: 1, delivered: 2, read: 3 } as Record<string, number>)[receipt.state ?? ''];
  if (rank) await WhatsappMessage.updateOne(where, { $max: { deliveryRank: rank, ...(receipt.state === 'sent' ? { deliverySentAt: receipt.occurredAt } : {}) } });
  if (receipt.state === 'failed') await WhatsappMessage.updateOne({ ...where, $or: [{ deliveryFailedAt: null }, { deliveryFailedAt: { $lte: receipt.occurredAt } }] }, { $set: { deliveryFailedAt: receipt.occurredAt, deliveryErrorCode: receipt.errorCode ?? null } });
}
export async function reconcileDelivery(providerId: string) {
  // Covers receipts which arrived before the provider ID was saved on the intent.
  const receipts = await WhatsappReceipt.find({ ...active(), providerId }).lean();
  for (const receipt of receipts) await projectReceipt(receipt);
}
