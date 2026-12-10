'use client';
import {useEffect,useRef,useState} from 'react';
import type {Map as LeafletMap,LayerGroup} from 'leaflet';
import type {FeatureCollection} from 'geojson';
import 'leaflet/dist/leaflet.css';
import counties from '@/lib/bob/counties.json';
import places from '@/lib/housing-areas.json';
import {calculate,type Property} from '@/lib/bob/portfolio';
import type {Research} from '@/lib/bob/store';
const dollars=(n:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0,notation:'compact'}).format(n);
type Mode='permits'|'renters'|'cashflow'|'projected'|'realized';
export default function InvestorMap({research,properties,onArea,onProperty,placing,onPlace,onAdd}:{research:Research;properties:Property[];onArea:(key:string)=>void;onProperty:(id:string)=>void;placing:string|null;onPlace:(lat:number,lng:number)=>void;onAdd:()=>void}){
 const root=useRef<HTMLDivElement>(null);const map=useRef<LeafletMap|null>(null);const layer=useRef<LayerGroup|null>(null);const callbacks=useRef({onArea,onProperty,onPlace,placing});callbacks.current={onArea,onProperty,onPlace,placing};
 const [ready,setReady]=useState(false);const [zoom,setZoom]=useState(9.5);const [mode,setMode]=useState<Mode>(research.snapshot?.permits.some(p=>p.location)?'permits':'renters');const [detail,setDetail]=useState<{title:string;body:string;area?:string;property?:string}|null>(null);const [streets,setStreets]=useState(false);const [mapError,setMapError]=useState(false);const [tileError,setTileError]=useState(false);
 const mapped=research.snapshot?.permits.filter(p=>p.location).length||0;
 useEffect(()=>{let disposed=false;let current:LeafletMap|null=null;let observer:ResizeObserver|null=null;
  import('leaflet').then(L=>{if(disposed||!root.current)return;const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
   current=L.map(root.current,{scrollWheelZoom:false,zoomControl:false,zoomSnap:.5,zoomAnimation:!reduced,fadeAnimation:!reduced,minZoom:7,maxZoom:17}).setView([39.06,-94.55],9.5);map.current=current;current.attributionControl.setPrefix(false);current.attributionControl.addAttribution('Boundaries & area evidence: <a href="https://www.census.gov/">US Census</a>');L.control.zoom({position:'bottomright'}).addTo(current);
   current.on('zoomend',()=>setZoom(current?.getZoom()||9.5));
   current.on('click',e=>{if(callbacks.current.placing)callbacks.current.onPlace(e.latlng.lat,e.latlng.lng)});
   observer=new ResizeObserver(()=>current?.invalidateSize());observer.observe(root.current);setReady(true);
  }).catch(()=>setMapError(true));return()=>{disposed=true;observer?.disconnect();current?.remove();map.current=null;};
 },[]);
 useEffect(()=>{if(!ready||!map.current)return;let cancelled=false;import('leaflet').then(L=>{if(cancelled||!map.current)return;layer.current?.remove();const group=L.layerGroup().addTo(map.current);layer.current=group;
  L.geoJSON(counties as unknown as FeatureCollection,{style:feature=>{const key='county:'+feature?.properties?.GEOID;const area=research.areas.areas.find(a=>a.key===key);const share=area?.renterSharePct??0;return {color:'#7dace0',weight:1.3,fillColor:mode==='renters'?(share>40?'#006dd8':share>30?'#3299ee':share>20?'#85c3fa':'#c5e5fc'):'#e9f5ff',fillOpacity:mode==='renters'?.72:.54};},onEachFeature:(feature,polygon)=>{
   const key='county:'+feature.properties?.GEOID;const a=research.areas.areas.find(a=>a.key===key);if(!a)return;const el=document.createElement('span');el.textContent=a.label+' · '+(a.renterSharePct?.toFixed(1)??'?')+'% renter households';polygon.bindTooltip(el,{sticky:true});polygon.on('click',e=>{if(callbacks.current.placing)return;L.DomEvent.stopPropagation(e.originalEvent);setDetail({title:a.label,body:`${a.renterSharePct?.toFixed(1)??'Unknown'}% renter households · ${a.medianGrossRent===null?'Unknown rent':dollars(a.medianGrossRent)+' median gross rent'}. ${a.period}; area context, not current property rent.`,area:key});});}}).addTo(group);
  for(const city of places.areas.filter(p=>p.primary)){const el=document.createElement('span');el.textContent=city.name;L.marker([city.latitude,city.longitude],{icon:L.divIcon({className:'bob-city-label',html:el,iconSize:[100,20]}),interactive:false}).addTo(group);}
  if(mode==='permits'){
   const buckets=new Map<string,{lat:number;lng:number;count:number}>();for(const p of research.snapshot?.permits||[]){if(!p.location)continue;const screen=map.current!.project([p.location.lat,p.location.lng],zoom);const gx=Math.floor(screen.x/70),gy=Math.floor(screen.y/70);const center=map.current!.unproject([gx*70+35,gy*70+35],zoom);const lat=center.lat,lng=center.lng;const key=gx+','+gy;const old=buckets.get(key);if(old)old.count++;else buckets.set(key,{lat,lng,count:1});}
   for(const b of buckets.values()){
    L.circle([b.lat,b.lng],{radius:700+Math.sqrt(b.count)*300,color:'#0983ea',weight:1,fillColor:b.count>=5?'#0064f4':'#37bff4',fillOpacity:.23,interactive:false}).addTo(group);
    const el=document.createElement('span');el.textContent=String(b.count);const marker=L.marker([b.lat,b.lng],{title:`${b.count} renovation research properties`,icon:L.divIcon({className:'bob-cluster',html:el,iconSize:[34,34]})}).addTo(group);
    marker.on('click',()=>setDetail({title:`${b.count} renovation research ${b.count===1?'property':'properties'}`,body:'Grouped for map readability. Zoom in to separate nearby records. Based on matched public permits; ownership, listing status and intent to sell remain unverified.'}));
   }
  }
  if(['cashflow','projected','realized'].includes(mode))for(const p of properties){if(!p.location)continue;const c=calculate(p);const value=mode==='realized'?p.realizedProfit:mode==='cashflow'?(p.strategy==='rental'?c.monthlyCashFlow:null):(p.strategy==='flip'?c.flipProfit:null);const el=document.createElement('span');el.textContent=value===null?'?':dollars(value);const marker=L.marker([p.location.lat,p.location.lng],{title:p.address,icon:L.divIcon({className:'bob-money-pin '+(value===null?'unknown':value<0?'loss':'gain'),html:el,iconSize:[76,30]})}).addTo(group);marker.on('click',()=>setDetail({title:p.address,body:value===null?'Enter this measure in your property card to compare it.':`${dollars(value)} ${mode==='cashflow'?'monthly rental cash flow':mode==='realized'?'actual profit entered by you':'projected flip profit'}. Based on your inputs.`,property:p.id}));}
 });return()=>{cancelled=true;};},[ready,mode,research,properties,zoom]);
 useEffect(()=>{if(!ready||!streets||!map.current)return;let cancelled=false;let tile:import('leaflet').TileLayer|null=null;import('leaflet').then(L=>{if(cancelled||!map.current)return;tile=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,updateWhenIdle:true,keepBuffer:1,referrerPolicy:'strict-origin-when-cross-origin',attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map.current);tile.on('tileerror',()=>setTileError(true));tile.on('tileload',()=>setTileError(false));});return()=>{cancelled=true;tile?.remove();}},[ready,streets]);
 const metricLabel=mode==='permits'?'Mapped renovation records':mode==='renters'?'Renter households':mode==='cashflow'?'Monthly rental cash flow':mode==='realized'?'Actual profit entered':'Projected flip profit';
 return <section className="bob-map-section" aria-label="Interactive Kansas City investor map"><div className="bob-map-heading"><div><p className="bob-eyebrow">YOUR MARKET, AT A GLANCE</p><h2>Find your next move.</h2></div><button className="bob-primary" onClick={onAdd}>+ Add my property</button></div>
 <div className="bob-map-modes" aria-label="Map layers">{([['permits','Renovation activity'],['renters','Rental concentration'],['cashflow','My cash flow'],['projected','My flip estimates'],['realized','My actual profit']] as const).map(([key,label])=><button key={key} aria-pressed={mode===key} onClick={()=>{setMode(key);setDetail(null)}}>{label}</button>)}</div>
 <div className={'bob-map-shell'+(placing?' placing':'')}><div ref={root} className="bob-map-canvas" aria-label="Pan and zoom Kansas City map"/>
 <div className="bob-map-top"><span className="bob-map-live">KC METRO</span><button onClick={()=>setStreets(s=>!s)} aria-pressed={streets}>{streets?'Hide streets':'Show streets'}</button><button aria-label="Reset map view" onClick={()=>map.current?.setView([39.06,-94.55],9.5,{animate:!matchMedia('(prefers-reduced-motion: reduce)').matches})}>↺</button></div>
 <div className="bob-map-legend"><strong>{metricLabel}</strong>{mode==='permits'?<><span><i/>Fewer records <b/> More records</span><small>{mapped} of {research.snapshot?.permits.length||0} research properties mapped · approximate locations</small></>:mode==='renters'?<><span><i/>Lower share <b/> Higher share</span><small>2020–2024 ACS · county-level context</small></>:<><span><i className="loss"/>Negative <b className="gain"/>Positive</span><small>{properties.filter(p=>p.location).length} saved properties mapped · your inputs only</small></>}</div>
 {detail&&<div className="bob-map-detail" role="status"><button aria-label="Close map detail" onClick={()=>setDetail(null)}>×</button><h3>{detail.title}</h3><p>{detail.body}</p>{detail.area&&<button onClick={()=>onArea(detail.area!)}>Explore this area →</button>}{detail.property&&<button onClick={()=>onProperty(detail.property!)}>Open my property →</button>}</div>}
 {placing&&<div className="bob-map-instruction">Tap the map to place your property pin.</div>}
 {mapError&&<div className="bob-map-instruction">Map unavailable. Your properties and area data are still available below.</div>}
 {!mapped&&mode==='permits'&&<div className="bob-map-instruction">Permit locations are not available yet. Try Rental concentration.</div>}
 {['cashflow','projected','realized'].includes(mode)&&!properties.some(p=>p.location)&&<div className="bob-map-instruction">Add a property below, then locate it to compare your numbers on the map.</div>}
 </div><div className="bob-map-caption"><span>Drag to explore · tap a cluster or county · zoom for detail</span><span>{tileError?'Street tiles unavailable; evidence layers remain visible.':'Activity is a research signal, not a prediction of a sale.'}</span></div>
 </section>;
}
