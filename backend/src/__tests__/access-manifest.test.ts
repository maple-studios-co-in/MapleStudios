import {expect,it} from 'vitest';
import request from 'supertest';
import {createApp} from '../app.js';
import {waitlistRoutes} from '../modules/waitlist/routes.js';
import {collectRoutes,platformRoutes,type RouteLayer} from '../scripts/access-inventory.js';
import {routeManifest} from '../modules/access/route-manifest.js';
import {catalog} from '../modules/access/catalog.js';
import {api} from '../routes.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {signAccessToken} from '../middleware/auth.js';
it('maps every mounted endpoint and validates all declared grants',async()=>{
 // Inventory this router directly until access-inventory.ts includes it.
 const waitlist=collectRoutes(waitlistRoutes.stack as unknown as RouteLayer[], '/api/v1/waitlist');
 const actual=[...await platformRoutes(),...waitlist].map(r=>r.method+' '+r.path).sort();
 const declared=routeManifest.map(r=>r.method+' '+r.path).sort();
 expect(declared).toEqual(actual);
 expect(new Set(routeManifest.map(r=>r.method+' '+r.path)).size).toBe(routeManifest.length);
 for(const route of routeManifest){expect(['public','session','owner','permission']).toContain(route.authority);if(route.authority==='permission')expect(route.permissions.length).toBeGreaterThan(0);for(const grant of route.permissions){const dot=grant.lastIndexOf('.');expect(catalog[grant.slice(0,dot)]?.actions,route.path+' '+grant).toContain(grant.slice(dot+1));}}
});
it('denies a newly mounted unregistered endpoint even to the owner',async()=>{
 api.get('/access-unregistered-test',(_req,res)=>res.json({leaked:true}));
 const owner=await AdminUser.create({name:'Owner',email:'manifest@example.test',passwordHash:'unused',role:'owner'});
 const token=signAccessToken({sub:owner.id,email:owner.email,role:'owner',ver:0});
 const result=await request(createApp()).get('/api/v1/access-unregistered-test').auth(token,{type:'bearer'});
 expect(result.status).toBe(403);expect(result.body.leaked).toBeUndefined();
});
