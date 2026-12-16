import mongoose from 'mongoose';
import {Project} from '../business/business.model.js';
import {db} from './storage.js';
/**
 * Whose name a project's slides carry. The internal project uses Maple's mark unless a different brand has completed onboarding.
 * Every other project is somebody's brand, and nothing made for it may carry Maple's name.
 */
export type ProjectBrand={name:string;footer:string};
const maple='6b0edcdd63642319d8242c9b';
/** The footer lines Maple's built-in styles carry. They are Maple's, so a brand's slides take the brand's line in their place. */
const mapleFooters=new Set(['Maple Studios','maplestudios.ai']);
// Pictures such as emoji are left out of a name: the fonts of the deck file sent to Canva do not hold them.
const line=(value:string,max:number)=>value.replace(/\p{Extended_Pictographic}|\u200d|\ufe0f/gu,'').replace(/\s+/g,' ').trim().slice(0,max).trim();
export async function projectBrand(projectId:string):Promise<ProjectBrand|null>{
 const saved=await db().collection<{_id:string;profile?:{planning?:{themes?:string[]};brand?:{name?:string;website?:string}}}>('content_studio_settings').findOne({_id:'creative:'+projectId},{projection:{'profile.brand':1,'profile.planning.themes':1}});
 if(projectId===maple&&(!saved?.profile?.planning?.themes?.length||!saved.profile.brand?.name?.trim()||/^maple studios$/i.test(saved.profile.brand.name.trim())))return null;
 // A project that has saved no creative settings is named by its title. With neither, the slides carry no name, never Maple's.
 const name=line(saved?.profile?.brand?.name??(mongoose.isValidObjectId(projectId)?(await Project.findById(projectId).select('title').lean<{title?:string}>())?.title:'')??'',40);
 let site='';try{site=saved?.profile?.brand?.website?new URL(saved.profile.brand.website).hostname.replace(/^www\./,''):'';}catch{/* a saved address that does not parse is left out */}
 return {name,footer:line(site||name,60)};
}
/** A style as this project's slides take it: a footer line of Maple's is replaced by the brand's. */
export const styleForBrand=<T extends {tokens:{footer:string}}>(style:T,brand:ProjectBrand|null):T=>brand&&mapleFooters.has(style.tokens.footer)?{...style,tokens:{...style.tokens,footer:brand.footer}}:style;
type Branded={id:string;brand?:string;footer?:string};
/**
 * Names the brand on slides that are new to a deck. A slide that was saved before keeps the name it had, or its lack of one, so no
 * saved deck changes by itself. What the sender says the brand is does not count: it can neither drop the name nor write another.
 */
export const brandSlides=<T extends Branded>(slides:T[],saved:readonly Branded[],brand:ProjectBrand|null):T[]=>{
 const known=new Map(saved.map(slide=>[slide.id,slide.brand]));
 return slides.map(({brand:sent,...rest})=>{
  const slide=rest as T,name=known.has(slide.id)?known.get(slide.id):brand?.name;
  if(name===undefined)return slide;
  if(!brand)return {...slide,brand:name};
  // A new slide, or an earlier version brought back, may carry Maple's footer. On a slide that already had the name, the footer is what someone typed.
  const named=known.has(slide.id)&&sent!==undefined;
  return {...slide,brand:name,footer:slide.footer===undefined||!named&&mapleFooters.has(slide.footer)?brand.footer:slide.footer};
 });
};
