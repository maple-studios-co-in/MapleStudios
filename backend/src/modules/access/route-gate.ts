import type {RequestHandler} from 'express';
import {authenticate} from '../../middleware/auth.js';
import {AppError} from '../../lib/AppError.js';
import {canAny} from './policy.js';
import {AdminUser} from '../auth/admin.model.js';
import {routeManifest} from './route-manifest.js';
import {reelTeamManifest,reelTeamEnabled} from './reel-team-manifest.js';
import {reelConnectorManifest,reelConnectorEnabled} from './reel-connector-manifest.js';
const compile=(entries:typeof routeManifest)=>entries.map(r=>({...r,pattern:new RegExp('^'+r.path.replace('/api/v1','').split('/').map(p=>p.startsWith(':')?'[^/]+':p.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('/')+'/?$','i')}));
const routes=compile(routeManifest);
const disabled=compile([...(reelTeamEnabled ? [] : reelTeamManifest),...(reelConnectorEnabled ? [] : reelConnectorManifest)]);
/** Unknown protected routes cannot become reachable simply by mounting a router. */
export const routeGate:RequestHandler=(req,res,next)=>{
 const route=routes.find(r=>r.method===(req.method==='HEAD'?'GET':req.method)&&r.pattern.test(req.path));
 if(!route && disabled.some(r=>r.method===(req.method==='HEAD'?'GET':req.method)&&r.pattern.test(req.path)))return next(AppError.notFound());
 if(!route)return next(AppError.forbidden('This endpoint has no registered access policy.'));
 if(route.public)return next();
 authenticate(req,res,async(error)=>{
  if(error)return next(error);
  try{
   if(route.authority==='owner'){
    if(req.admin?.legacy)throw AppError.forbidden('Individual Owner account required.');
    const account=await AdminUser.findById(req.admin!.id);
    if(!account||account.role!=='owner'||account.active===false||account.setupPending||account.tokenVersion!==req.admin!.tokenVersion)throw AppError.forbidden('Owner access required.');
   }else if(route.authority==='permission'){
    let allowed=false;for(const permission of route.permissions){const dot=permission.lastIndexOf('.');if(await canAny(req,permission.slice(0,dot),permission.slice(dot+1))){allowed=true;break;}}
    if(!allowed){if(/^\/business\/(projects|deliverables|drafts)\/[^/]+/i.test(req.path))throw AppError.notFound();throw AppError.forbidden('Missing endpoint permission.');}
   }
   next();
  }catch(e){next(e);}
 });
};
