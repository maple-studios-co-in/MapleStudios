import {Router} from 'express';
import {z} from 'zod';
import {videoConnectionStatus,saveVideoConnection,testVideoConnection,removeVideoConnection} from './video-connection.js';
export const videoRoutes=Router();
// A person's own video connection. Every route acts on the signed-in person's own key and on no one else's.
const path='/studio/connectors/video';
videoRoutes.use(path,(_req,res,next)=>{res.setHeader('Cache-Control','private, no-store');next();});
videoRoutes.get(path,async(req,res)=>res.json(await videoConnectionStatus(req)));
videoRoutes.put(path,async(req,res)=>res.json(await saveVideoConnection(req,req.body)));
videoRoutes.post(path+'/test',async(req,res)=>{z.object({}).strict().parse(req.body??{});res.json(await testVideoConnection(req));});
videoRoutes.delete(path,async(req,res)=>res.json(await removeVideoConnection(req)));
