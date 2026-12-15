import mongoose from 'mongoose';
import {Project} from '../business/business.model.js';
import {db} from './storage.js';
/**
 * Whose name a project's slides carry. Maple's own marketing project answers null: its slides keep Maple's mark and footer.
 * Every other project is somebody's brand, and nothing made for it may carry Maple's name.
 */
export type ProjectBrand={name:string;footer:string};
const maple='6b0edcdd63642319d8242c9b';
/** The footer lines Maple's built-in styles carry. They are Maple's, so a brand's slides take the brand's line in their place. */
const mapleFooters=new Set(['Maple Studios','maplestudios.ai']);
const line=(value:string,max:number)=>value.replace(/[\r\n\t]+/g,' ').trim().slice(0,max).trim();
export async function projectBrand(projectId:string):Promise<ProjectBrand|null>{
 if(projectId===maple)return null;
 const saved=await db().collection<{_id:string;profile?:{brand?:{name?:string;website?:string}}}>('content_studio_settings').findOne({_id:'creative:'+projectId},{projection:{'profile.brand':1}});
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
 * saved deck changes by itself, and an editor or a design tool that does not know the field cannot drop it.
 */
export const brandSlides=<T extends Branded>(slides:T[],saved:readonly Branded[],brand:ProjectBrand|null):T[]=>{
 if(!brand)return slides;
 const known=new Map(saved.map(slide=>[slide.id,slide.brand]));
 return slides.map(slide=>{
  if(slide.brand!==undefined)return slide;
  if(known.has(slide.id)){const kept=known.get(slide.id);return kept===undefined?slide:{...slide,brand:kept};}
  return {...slide,brand:brand.name,footer:slide.footer===undefined||mapleFooters.has(slide.footer)?brand.footer:slide.footer};
 });
};
