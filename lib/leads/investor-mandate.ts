import {createHash} from 'node:crypto';
import {replyText,type InquiryStatement} from './inquiry-profile';

type Brief={role?:string;statements?:InquiryStatement[]};
export function investorMandate(brief:Brief){
 const statements=[...(brief.statements||[])].sort((a,b)=>a.receivedAt.localeCompare(b.receivedAt));
 const texts=statements.map(s=>replyText(s.text));const text=texts.join('\n');
 const positive=text.split(/[.!?\n]/).filter(s=>! /\b(no|not|never|don't|do not)\b/i.test(s)).join('\n');
 const review:string[]=[];let priceMin:number|null=null,priceMax:number|null=null;
 // Only explicit purchase-budget phrases become hard price constraints. Rent/return figures do not.
 const amount='\\$?([\\d,]+(?:\\.\\d+)?)\\s*(k|m|million|thousand)?';
 const money=(n:string,u?:string)=>Number(n.replaceAll(',',''))*(u==='k'||u==='thousand'?1000:u==='m'||u==='million'?1000000:1);
 for(const t of texts){
  const range=new RegExp('(?:budget|purchase price|price range)\\s*(?:is|of|:)?\\s*(?:between|from)?\\s*'+amount+'\\s*(?:to|–|-|and)\\s*'+amount,'i').exec(t);
  const max=new RegExp('(?:budget|purchase price|maximum price|max price)\\s*(?:is|of|:)?\\s*(?:up to|under|below|maximum|at most)?\\s*'+amount,'i').exec(t);
  if(range){priceMin=money(range[1],range[2]?.toLowerCase()||range[4]?.toLowerCase());priceMax=money(range[3],range[4]?.toLowerCase());}
  else if(max){priceMin=null;priceMax=money(max[1],max[2]?.toLowerCase());}
  if(/\b(no|not|don't|do not|stop|pause|instead|exclude|avoid|only|except)\b/i.test(t))review.push('Review exclusions or changed instructions in the latest correspondence.');
  if(/\b(budget|price range|purchase price)\b/i.test(t)&&!range&&!max)review.push('Confirm the purchase-price constraint in the correspondence.');
 }
 if((priceMin!==null&&priceMin<10000)||(priceMax!==null&&priceMax<10000)||(priceMin!==null&&priceMax!==null&&priceMin>priceMax))review.push('Purchase-price range needs review.');
 const zips=[...new Set([...positive.matchAll(/\b(?:ZIP|ZIPs|zip code)\s*[:#]?\s*((?:\d{5}[, /]*)+)/gi)].flatMap(m=>m[1].match(/\d{5}/g)||[]))].slice(0,30);
 const cities=[...new Set([...positive.matchAll(/\b(?:in|near|around)\s+(Overland Park|Olathe|Lenexa|Shawnee|Independence|Lee['’]s Summit|Blue Springs|Liberty|Raytown|Gladstone|Leawood|Prairie Village)\b/gi)].map(m=>m[1].replace('’',"'")))];
 // Unknown local boundaries are kept for review, not silently converted into a metro-wide search.
 if(/\b(duplex|multifamily|multi-family|short-term|vacation rental|condominium|condo)\b/i.test(text))review.push('Confirm the changed property type or rental strategy.');
 if(/\b(neighborhood|school district|north of|south of|within \d+|Missouri side|Kansas side)\b/i.test(text))review.push('Confirm geographic boundary before filtering listings.');
 const eligible=['buyer','both'].includes(brief.role||'')&&/\b(investment|investor|rental)\b/i.test(positive)&&/long[- ]term rental/i.test(positive)&&/single[- ]family/i.test(positive)&&/\b(Kansas City|KC)\b/i.test(positive)&&review.length===0;
 const criteria={strategy:'long_term_rental',propertyType:'single_family',market:'Kansas City metro',priceMin,priceMax,zips,cities};
 const criteriaHash=createHash('sha256').update(JSON.stringify({criteria,eligible,statements:statements.map(s=>[s.messageId,s.receivedAt,replyText(s.text)])})).digest('hex');
 return {...criteria,eligible,mode:'exploratory',criteriaHash,review:[...new Set(review)],goals:['Tenant demand','Vacancy','Historical appreciation','Taxes','Insurance','Maintenance'],sources:statements.map(s=>({messageId:s.messageId,receivedAt:s.receivedAt,text:replyText(s.text)}))};
}
