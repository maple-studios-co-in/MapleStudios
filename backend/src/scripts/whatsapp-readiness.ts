/** Run from backend with its protected environment; defaults to read-only checks. */
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { decrypt } from '../lib/crypto.js';
import { config, configured } from '../modules/whatsapp/config.js';
import { WhatsappMessage, WhatsappReceipt, WhatsappHealth } from '../modules/whatsapp/model.js';

try {
  if (process.argv.slice(2).some(arg => !['--create-indexes', '--check-ciphertext'].includes(arg)))
    throw new Error('Unsupported option');
  await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 8000 });
  const collections: Array<{ collection: string; count: number; indexesReady: boolean }> = [];
  for (const model of [WhatsappMessage, WhatsappReceipt, WhatsappHealth]) {
    if (process.argv.includes('--create-indexes')) await model.createIndexes();
    const present = await mongoose.connection.db!.listCollections({ name: model.collection.name }).hasNext();
    const actual = present ? await model.collection.indexes() : [];
    const indexesReady = model.schema.indexes().every(([keys, options]) => actual.some(index =>
      JSON.stringify(index.key) === JSON.stringify(keys)
      && (!options.unique || index.unique === true)
      && (options.expireAfterSeconds === undefined || index.expireAfterSeconds === options.expireAfterSeconds)));
    collections.push({ collection: model.collection.name, count: present ? await model.countDocuments() : 0, indexesReady });
  }
  let ciphertextChecked = 0;
  if (process.argv.includes('--check-ciphertext')) {
    for await (const message of WhatsappMessage.find({}).select('peerCipher textCipher phoneAliasCipher').cursor()) {
      for (const value of [message.peerCipher, message.textCipher, message.phoneAliasCipher]) if (value) decrypt(value);
      ciphertextChecked++;
    }
  }
  const c = config();
  const indexesReady = collections.every(item => item.indexesReady);
  process.stdout.write(JSON.stringify({ indexesReady, collections, ciphertextChecked,
    flags: { ingestionEnabled: c.enabled, sendingEnabled: c.sendEnabled, published: c.published },
    configurationPresent: { receiver: configured(c), accessToken: !!c.accessToken, encryptionKey: !!env.APP_ENCRYPTION_KEY },
    providerChecked: false,
  }, null, 2) + '\n');
  if (!indexesReady) process.exitCode = 2;
} catch {
  console.error('WhatsApp readiness check failed. No secret values or message content are printed.');
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
