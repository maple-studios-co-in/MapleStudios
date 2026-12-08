/** Shapes and wording for a person's own video connection. The server decides; this says it in words. */
export type VideoProviderInfo={id:string;name:string;model:string;account:string;rate:{perSecondUsd:number;readOn:string;source:string}};
export type VideoConnection={provider:string;providerName:string;account:string;addedAt:string;testedAt:string;test:{ok:boolean;modelListed?:boolean;note:string}};
export type VideoConnectionView={/** False where the server has not switched video generation on: no key can be added or tested there. */enabled?:boolean;providers:VideoProviderInfo[];connection:VideoConnection|null};
const day=(iso:string)=>{const at=new Date(iso);return Number.isNaN(at.getTime())?'':at.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});};
/** The word on the card's badge. */
export function connectionBadge(view:VideoConnectionView|undefined,loading:boolean):string{
 if(loading)return 'Loading';
 if(!view)return 'Unavailable';
 if(!view.connection)return 'Not connected';
 if(!view.connection.test.ok)return 'Key refused';
 return view.connection.test.modelListed===false?'Connected, model not listed':'Connected';
}
/** What the card says about the saved key. No part of the key is ever shown, because the server never sends one. */
export function connectionLines(connection:VideoConnection):string[]{
 return [`Your ${connection.providerName} key was added on ${day(connection.addedAt)}. It is stored encrypted and is never shown again; to change it, paste a new one.`,
  `${connection.test.note}${day(connection.testedAt)?` Last tested on ${day(connection.testedAt)}.`:''}`];
}
/** What a person is told before they paste a key. */
export function connectionTerms(provider:VideoProviderInfo):string[]{
 return [`Clips are made with your own ${provider.name} API key and are charged by Google to ${provider.account}, at about $${provider.rate.perSecondUsd.toFixed(2)} a second of video (Google's published rate, read on ${day(provider.rate.readOn+'T00:00:00Z')}). Maple cannot see, hold or refund that money.`,
  'Google receives what you send for a clip: the wording, the still, and the character and product images that travel with it.',
  'Only you can use, replace or remove your key. Other people in Maple, owners included, cannot use it or see it.'];
}
/** A quick check before a key is sent to be tested, so an obvious slip is caught without a round trip. */
export function keyProblem(value:string):string{
 const key=value.trim();
 if(!key)return 'Paste your API key.';
 if(/\s/.test(key))return 'An API key has no spaces or line breaks.';
 if(key.length<20)return 'That is too short to be an API key. Paste the whole key.';
 if(key.length>300)return 'That is too long to be an API key.';
 return '';
}
