/** Stage content defaults while retaining server-owned budgets and account selections. */
export function stageGenerationDefaults<T extends {provider:string;generation:{perRunUsd?:number;dailyUsd?:number;topicModel?:string}}>(saved:T,defaults:T['generation'],brief:string,available:readonly {id:string}[]):T{
 const preferred=saved.provider==='anthropic'?'claude-sonnet-5-5':'gpt-6.2-sol';
 const model=available.some(m=>m.id===preferred)?preferred:saved.generation.topicModel;
 return {...saved,time:'09:00',count:10,brief,generation:{...structuredClone(defaults),topicModel:model,scriptModel:model,perRunUsd:saved.generation.perRunUsd,dailyUsd:saved.generation.dailyUsd}};
}
