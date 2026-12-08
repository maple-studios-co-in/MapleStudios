import {Router,type Request} from 'express';
import {id,channel} from './workflow.js';
import {params} from './studio.js';
import {listProducts,createProduct,renameProduct,addProductImage,addProductClip,removeProductFile,sendProductFile} from './product-library.js';
import {listReelTemplates,applyReelTemplate} from './reel-templates.js';
export const productRoutes=Router();
// The product library of a project: reading needs content.read in the project, changing it content.update in the project.
// A photo, a logo and a clip come in as copies of files already stored in Maple; nothing is uploaded through these routes.
const base='/projects/:projectId/products',one=base+'/:productId';
const ids=(req:Request)=>({projectId:id.parse(req.params.projectId),productId:id.parse(req.params.productId)});
productRoutes.get(base,async(req,res)=>{res.set('Cache-Control','private, no-store').json(await listProducts(req,id.parse(req.params.projectId)));});
productRoutes.post(base,async(req,res)=>{res.status(201).json(await createProduct(req,id.parse(req.params.projectId),req.body));});
productRoutes.patch(one,async(req,res)=>{const p=ids(req);res.json(await renameProduct(req,p.projectId,p.productId,req.body));});
productRoutes.post(one+'/images',async(req,res)=>{const p=ids(req);res.status(201).json(await addProductImage(req,p.projectId,p.productId,req.body));});
productRoutes.post(one+'/clips',async(req,res)=>{const p=ids(req);res.status(201).json(await addProductClip(req,p.projectId,p.productId,req.body));});
productRoutes.post(one+'/remove',async(req,res)=>{const p=ids(req);res.json(await removeProductFile(req,p.projectId,p.productId,req.body));});
productRoutes.get(one+'/files/:assetId',async(req,res)=>{const p=ids(req);await sendProductFile(req,res,p.projectId,p.productId,id.parse(req.params.assetId));});
// Templates for a reel. Listing needs content.read in the project. Starting a reel from one replaces its storyboard and clip plan,
// so it needs the right to change the item and add files to it; it generates nothing and costs nothing.
productRoutes.get('/projects/:projectId/reel-templates',async(req,res)=>{res.set('Cache-Control','private, no-store').json(await listReelTemplates(req,id.parse(req.params.projectId)));});
productRoutes.post('/projects/:projectId/items/:itemId/reel/:channel/template',async(req,res)=>{const p=params(req),c=channel.parse(req.params.channel);res.json(await applyReelTemplate(req,p.projectId,p.itemId,c,req.body));});
