export type InquiryStatement={text:string;receivedAt:string;messageId:string;source:'inbound_email'|'inquiry';sourceRef:string};

// Quoted agent questions are context, never the customer's stated criteria.
export function replyText(text:string){
 return text.split(/\n(?:On [^\n]{0,500}wrote:|[- ]*Original Message[- ]*|From:|>)/i)[0].trim().slice(0,8000);
}
export function inquiryProfile(statements:InquiryStatement[]){
 const current=[...statements].sort((a,b)=>a.receivedAt.localeCompare(b.receivedAt));
 const text=current.map(s=>replyText(s.text)).join('\n');
 const positive=text.split(/[.!?\n]/).filter(s=>! /\b(no|not|never|don't|do not)\b/i.test(s)).join('\n');
 const investor=/\b(?:investor|investment|investments|rental properties|rental investment|long[- ]term rentals?)\b/i.test(positive);
 const goals=[[/strong tenant demand/i,'Strong tenant demand'],[/low vacancy/i,'Low vacancy'],[/appreciation/i,'Appreciation potential'],[/taxes/i,'Property taxes'],[/insurance/i,'Insurance costs'],[/maintenance/i,'Maintenance costs']] as const;
 const lastCall=[...current].reverse().find(s=>/\bcall\b/i.test(replyText(s.text))&&/\btomorrow\b/i.test(replyText(s.text)));
 let callDate:string|null=null;
 if(lastCall){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(lastCall.receivedAt));
  const part=(type:string)=>parts.find(p=>p.type===type)!.value;
  callDate=new Date(Date.parse(`${part('year')}-${part('month')}-${part('day')}T12:00:00Z`)+86400000).toISOString().slice(0,10);
 }
 return {buyerType:investor?'investor':'unspecified',
  strategy:/long[- ]term rental/i.test(positive)?'Long-term rental':null,
  propertyType:/single[- ]family/i.test(positive)?'Single-family':null,
  market:/\b(Kansas City|KC)\b/i.test(positive)?'Kansas City area':null,
  priceFlexibility:/provided the numbers work/i.test(positive)?'Flexible, provided the numbers work':null,
  statedConsiderations:goals.filter(([pattern])=>pattern.test(positive)).map(([,label])=>label),
  // Preserve dollar figures and financing details in the statement for owner review.
  // These fields are never guessed from keywords or a phone's geography.
  budget:null,financing:null,targetReturn:null,neighborhoods:[],timeline:null,
  matchingStatus:'needs_qualification',
  matchingNeeds:['Confirm budget','Confirm search boundaries','Confirm financing and target return'],
  callRequest:callDate?{date:callDate,timeZone:'America/Chicago',time:null,messageId:lastCall!.messageId}:null,
 };
}
export const investorQuestions=[
 'What purchase budget and financing should we use: cash, conventional investment loan, DSCR, or a 1031 exchange?',
 'What minimum cash flow, cap rate or cash-on-cash return would make the numbers work?',
 'Which Kansas City areas should we compare, and what is your purchase timeline?',
 'Do you prefer turnkey homes or value-add work, and what repair and capital-expense reserves are comfortable?',
 'Will you use a property manager, and how many rentals do you plan to buy?',
 'What is your best phone number and a good time for the requested call?',
];
