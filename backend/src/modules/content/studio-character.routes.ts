import {Router,type Request} from 'express';
import {reconcileCharacterCandidate,listCharacters,readCharacter,createCharacter,updateCharacter,setCharacterStatus,characterSheetEstimate,queueCharacterSheet,listCharacterSheets,chooseCharacterReferences,sendCharacterImage} from './studio-characters.js';
/** Characters of one project. Reading follows generation read or run; every write is owner-only, checked in the handler and again inside the write. */
export const studioCharacterRoutes=Router();
const base='/projects/:projectId/studio/characters',one=base+'/:characterId';
const p=(req:Request)=>({projectId:String(req.params.projectId),characterId:String(req.params.characterId)});
studioCharacterRoutes.get(base,async(req,res)=>res.json(await listCharacters(req,p(req).projectId)));
studioCharacterRoutes.post(base,async(req,res)=>res.status(201).json({character:await createCharacter(req,p(req).projectId,req.body)}));
studioCharacterRoutes.get(one,async(req,res)=>{const k=p(req);res.json(await readCharacter(req,k.projectId,k.characterId));});
studioCharacterRoutes.put(one,async(req,res)=>{const k=p(req);res.json({character:await updateCharacter(req,k.projectId,k.characterId,req.body)});});
studioCharacterRoutes.post(one+'/status',async(req,res)=>{const k=p(req);res.json({character:await setCharacterStatus(req,k.projectId,k.characterId,req.body)});});
studioCharacterRoutes.get(one+'/sheets/estimate',async(req,res)=>{const k=p(req);res.json(await characterSheetEstimate(req,k.projectId,k.characterId,req.query));});
studioCharacterRoutes.get(one+'/sheets',async(req,res)=>{const k=p(req);res.json({sheets:await listCharacterSheets(req,k.projectId,k.characterId)});});
studioCharacterRoutes.post(one+'/sheets',async(req,res)=>{const k=p(req),sheet=await queueCharacterSheet(req,k.projectId,k.characterId,req.body);res.status(202).json({sheet:{id:sheet._id,state:sheet.state}});});
studioCharacterRoutes.post(one+'/sheets/reconcile',async(req,res)=>{const k=p(req);res.json({sheet:await reconcileCharacterCandidate(req,k.projectId,k.characterId,req.body)});});
studioCharacterRoutes.post(one+'/references',async(req,res)=>{const k=p(req);res.json({character:await chooseCharacterReferences(req,k.projectId,k.characterId,req.body)});});
studioCharacterRoutes.get(one+'/images/:assetId',async(req,res)=>{const k=p(req);await sendCharacterImage(req,res,k.projectId,k.characterId,String(req.params.assetId));});
