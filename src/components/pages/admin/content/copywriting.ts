export type CopywritingSkillVersion = { version:number; name:string; filename:string; markdown:string; status:'proposed'|'active'|'disabled'; updatedBy:string; updatedAt:string; approvedBy?:string; approvedAt?:string };
export type CopywritingSkill = CopywritingSkillVersion & { id:string; createdBy:string; createdAt:string; versions:CopywritingSkillVersion[] };
export type CopywritingSkills = { projectId:string; revision:number; skills:CopywritingSkill[]; capabilities:{read:boolean;propose:boolean;activate:boolean;generate:boolean} };
export type ScriptBasis = { revision:number; variantRevision:number; channel:string; currentScript:string };
export type ScriptProposal = {id:string;revision:number;variantRevision:number;channel:string;script:string;summary:string;skillVersions:{id:string;name:string;version:number}[];createdAt:string};
export function canApplyScript(proposal:ScriptProposal,basis:ScriptBasis,current:ScriptBasis){
 return proposal.revision===current.revision&&proposal.variantRevision===current.variantRevision&&proposal.channel===current.channel&&basis.revision===current.revision&&basis.variantRevision===current.variantRevision&&basis.channel===current.channel&&basis.currentScript===current.currentScript&&proposal.script.length<=20000;
}
// Preserve matching outer lines while showing every removed and added line in the changed passage.
export function scriptDiff(before:string,after:string):{kind:'same'|'removed'|'added';text:string}[]{
 const a=before.split('\n'),b=after.split('\n');let start=0,end=0;
 while(start<a.length&&start<b.length&&a[start]===b[start])start++;
 while(end<a.length-start&&end<b.length-start&&a[a.length-1-end]===b[b.length-1-end])end++;
 return [...a.slice(0,start).map(text=>({kind:'same' as const,text})),...a.slice(start,a.length-end).map(text=>({kind:'removed' as const,text})),...b.slice(start,b.length-end).map(text=>({kind:'added' as const,text})),...a.slice(a.length-end).map(text=>({kind:'same' as const,text}))];
}
export function validateSkillFile(name:string,size:number){
 if(!/^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,95}\.md$/i.test(name)||name.includes('..'))throw Error('Use a .md filename starting with a letter or number, with only letters, numbers, spaces, hyphens, underscores and single dots (up to 99 characters).');
 if(size<1||size>16000)throw Error(`${name}: each skill must contain 1–16,000 bytes.`);
}
