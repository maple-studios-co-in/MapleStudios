import mongoose from 'mongoose';
import {env} from '../config/env.js';
import {migrateAccess} from '../modules/access/migrate.js';
await mongoose.connect(env.MONGODB_URI,{dbName:env.MONGODB_DB});
try{process.stdout.write(JSON.stringify(await migrateAccess({apply:process.argv.includes('--apply')}),null,2)+"\n");}finally{await mongoose.disconnect();}
