import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const states = 'AL AR IA IL IN KS KY LA MI MN MO MS ND NE SD TN WI'.split(' ');
const getJSON = async (url, headers = {}) => {
  const r = await fetch(url, {headers, signal: AbortSignal.timeout(45000)});
  if (!r.ok) throw new Error(`${new URL(url).host}: HTTP ${r.status}`);
  return r.json();
};
const cmsPages = await Promise.all([0,1500,3000,4500].map(offset => getJSON(`https://data.cms.gov/provider-data/api/1/datastore/query/xubh-q36u/0?limit=1500&offset=${offset}`, {'Accept':'application/json','User-Agent':'curl/8.5.0'})));
const isNonS10Ccn = ccn => { const s = String(ccn ?? '').trim(); if (s.length !== 6 || !/^\d{4}$/.test(s.slice(2))) return false; const n = Number(s.slice(2)); return (n >= 2000 && n <= 2299) || (n >= 3025 && n <= 3099) || (n >= 3300 && n <= 3399) || (n >= 4000 && n <= 4499); };
const isFederalCms = x => /F$/i.test(String(x.facility_id ?? '').trim()) || /FEDERAL|DEFENSE|VETERANS HEALTH/i.test(String(x.hospital_ownership ?? '')) || /\b(INDIAN HEALTH SERVICE|P\.?\s*H\.?\s*S\.?\s+INDIAN)\b/i.test(String(x.facility_name ?? ''));
const cms = cmsPages.flatMap(p => p.results).filter(x => states.includes(x.state) && !isNonS10Ccn(x.facility_id) && !isFederalCms(x));
const hifld = [];
for (let offset = 0;; offset += 1000) {
  const p = new URLSearchParams({where:`STATUS='OPEN' AND STATE IN (${states.map(s=>`'${s}'`).join(',')})`,outFields:'FID,ID,NAME,ADDRESS,CITY,STATE,OWNER,TYPE,STATUS,WEBSITE,TELEPHONE,ZIP',orderByFields:'FID',resultOffset:String(offset),resultRecordCount:'1000',f:'json'});
  const page = await getJSON(`https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/Hospitals/FeatureServer/0/query?${p}`);
  if (page.error || !Array.isArray(page.features)) throw new Error(`HIFLD error: ${JSON.stringify(page.error)}`);
  hifld.push(...page.features.map(f=>f.attributes));
  if (page.features.length < 1000) break;
}
const norm = s => String(s || '').toLowerCase().replace(/\b(st|mt)\.?\b/g, x => x.startsWith('st') ? 'saint' : 'mount').replace(/[^a-z0-9]+/g,' ').split(/\s+/).filter(x=>x && !['the','inc','llc','incorporated'].includes(x)).join(' ');
const zip = s => /^\d{5}/.exec(String(s || '').trim())?.[0] ?? null;
const title = s => String(s || '').toLowerCase().replace(/\b[a-z]+(?:'[a-z]+)?/g, (w,i,str) => {
  const acronyms = ['va','ucsf','ucla','unc','nyu','upmc','musc','uab','osu','ut','md','hca','us','usaf','llc','ii','iii'];
  if (acronyms.includes(w)) return w.toUpperCase();
  if (i && ['of','and','the','at','in','for'].includes(w)) return w;
  if (/^mc[a-z]/.test(w)) return 'Mc' + w[2].toUpperCase() + w.slice(3);
  return w[0].toUpperCase()+w.slice(1);
});
const cleanURL = raw => { let s=String(raw || '').trim(); if (!s || /^(not available|n\/?a|none|null|unknown)$/i.test(s)) return null; if (!/^[a-z][a-z\d+.-]*:\/\//i.test(s)) s='http://'+s; try { const u=new URL(s); if (!['http:','https:'].includes(u.protocol) || !u.hostname.includes('.') || /\s/.test(s) || u.username || u.password) return null; return u.href; } catch {return null;} };
const mapping = (owner, type, name) => {
  const o=String(owner || '').toLowerCase();
  if (o.includes('federal') || /department of defense|veterans health administration/.test(o) || /^military$/i.test(type || '')) return ['federal','non-profit'];
  if (o.includes('state')) return ['state','non-profit'];
  if (/proprietary|physician/.test(o)) return ['community','profit'];
  if (/non.profit|government - local|government - district|government - hospital district|tribal/.test(o)) return ['community','non-profit'];
  if (/\b(va|veterans|army|navy|naval|military|indian health)\b|air force/i.test(name)) return ['federal','non-profit'];
  if (/state hospital/i.test(name)) return ['state','non-profit'];
  return ['unknown','unknown'];
};
const facilityType = s => { s=String(s || ''); if (/critical access/i.test(s)) return 'Critical Access'; if (/children/i.test(s)) return "Children's"; if (/psychiatr/i.test(s)) return 'Psychiatric'; if (/rehab/i.test(s)) return 'Rehabilitation'; if (/long.term/i.test(s)) return 'Long Term Care'; if (/military|veteran/i.test(s)) return 'Military / VA'; if (/general|acute/i.test(s)) return 'Acute Care'; return 'Specialty'; };
const score = (a,b) => {const x=new Set(norm(a).split(' ')), y=new Set(norm(b).split(' ')); return [...x].filter(t=>y.has(t)).length / new Set([...x,...y]).size;};
const phone = v => { const d=String(v||'').replace(/\D/g,''); return d.length===11 && d[0]==='1' ? d.slice(1) : d.length===10 ? d : ''; };
const addressKey = v => { const a=norm(v).split(' '); return /^\d+$/.test(a[0]) && a[1] ? a[0]+' '+a[1] : ''; };
const generic = new Set('the of and at in for inc llc ltd corp hospital medical center health healthcare system regional memorial community general clinic'.split(' '));
const containment = (a,b) => {const x=new Set(norm(a).split(' ').filter(t=>t&&!generic.has(t))),y=new Set(norm(b).split(' ').filter(t=>t&&!generic.has(t)));return x.size&&y.size ? [...x].filter(t=>y.has(t)).length/Math.min(x.size,y.size) : 0;};
const used = new Set();
const records=[];
for (const c of cms) {
  const candidates=hifld.map((h,i)=>({h,i})).filter(({h,i})=>!used.has(i) && h.STATE===c.state);
  let match=candidates.find(({h})=>norm(h.NAME)===norm(c.facility_name));
  if (!match && phone(c.telephone_number)) match=candidates.find(({h})=>phone(h.TELEPHONE)===phone(c.telephone_number));
  if (!match && zip(c.zip_code) && addressKey(c.address)) match=candidates.find(({h})=>zip(h.ZIP)===zip(c.zip_code) && addressKey(h.ADDRESS)===addressKey(c.address));
  if (!match) match=candidates.map(v=>({...v,score:Math.max(score(c.facility_name,v.h.NAME),containment(c.facility_name,v.h.NAME)*0.85)})).filter(({h,score:s})=>s>=0.55 && ((zip(c.zip_code) && zip(c.zip_code)===zip(h.ZIP)) || norm(c.citytown)===norm(h.CITY))).sort((a,b)=>b.score-a.score)[0];
  if (match) used.add(match.i);
  const [ownership,funding]=mapping(c.hospital_ownership,c.hospital_type,c.facility_name);
  records.push({id:`cms-${c.facility_id}`,name:title(c.facility_name),city:title(c.citytown),state:c.state,ownership,funding,website:cleanURL(match?.h.WEBSITE),type:facilityType(c.hospital_type),zip:zip(c.zip_code),cmsId:c.facility_id,hifldId:match ? String(match.h.FID) : null,source:match?'cms+hifld':'cms'});
}
// Scope: Medicare-certified (CMS) hospitals only; HIFLD is used solely for website enrichment.
// Detect source ID collisions after CMS matching, before any output is written.
// Different HIFLD features may share an ID; discarding either loses a hospital.
const outputIds = new Set(), collisions = new Set();
for (const r of records) { if (outputIds.has(r.id)) collisions.add(r.id); outputIds.add(r.id); }
if (collisions.size) throw new Error(`Cannot generate schema-compliant shard: ${collisions.size} duplicate unmatched HIFLD IDs (examples: ${[...collisions].slice(0,5).join(', ')})`);
// Fetch hospital names and websites first, then ask for locations only for
// names present in this shard. This avoids a costly global location traversal.
const sparql = q => getJSON('https://query.wikidata.org/sparql?format=json&query='+encodeURIComponent(q), {'User-Agent':'FAPFinder/1.0 (https://github.com/Milec/FAPFinder)'});
try {
 const query=`SELECT ?hospital ?hospitalLabel ?web WHERE { ?hospital wdt:P31/wdt:P279* wd:Q16917; wdt:P17 wd:Q30; wdt:P856 ?web. SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`;
 const data=await sparql(query);
 const missing=new Set(records.filter(r=>!r.website).map(r=>norm(r.name)));
 const candidates=data.results.bindings.filter(b=>missing.has(norm(b.hospitalLabel?.value)) && cleanURL(b.web?.value));
 const byId=new Map(); for (const b of candidates) { const id=b.hospital.value.split('/').pop(); if (/^Q[0-9]+$/.test(id)) byId.set(id,b); }
 const ids=[...byId.keys()], locations=new Map();
 for (let i=0;i<ids.length;i+=100) {
   const group=ids.slice(i,i+100);
   const q=`SELECT ?hospital ?placeLabel WHERE { VALUES ?hospital { ${group.map(x=>'wd:'+x).join(' ')} } ?hospital wdt:P131/wdt:P131* ?place. SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`;
   const result=await sparql(q); for (const b of result.results.bindings) {const id=b.hospital.value.split('/').pop(); if (!locations.has(id)) locations.set(id,new Set()); locations.get(id).add(norm(b.placeLabel?.value));}
 }
 const stateNames={AL:'Alabama',AR:'Arkansas',IA:'Iowa',IL:'Illinois',IN:'Indiana',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',MI:'Michigan',MN:'Minnesota',MO:'Missouri',MS:'Mississippi',ND:'North Dakota',NE:'Nebraska',SD:'South Dakota',TN:'Tennessee',WI:'Wisconsin'};
 for (const r of records) if (!r.website) {const matches=[...byId].filter(([id,b])=>norm(b.hospitalLabel.value)===norm(r.name) && locations.get(id)?.has(norm(r.city)) && locations.get(id)?.has(norm(stateNames[r.state]))); if (matches.length===1) {r.website=cleanURL(matches[0][1].web.value);r.source+='+wikidata';}}
} catch (e) { console.error(`Wikidata unavailable: ${e.message}`); }
// CareCarta's public facility catalog provides websites keyed by CMS CCN.
// Parse RFC 4180 quoting, including commas and newlines inside quoted fields.
try {
 const response=await fetch('https://raw.githubusercontent.com/carecarta/carecarta-mrf-catalog/main/data/facilities.csv',{signal:AbortSignal.timeout(30000)});
 if (!response.ok) throw new Error(`HTTP ${response.status}`);
 const input=await response.text(), rows=[]; let row=[],field='',quoted=false;
 for (let i=0;i<input.length;i++) {const c=input[i]; if (quoted) {if(c==='"' && input[i+1]==='"'){field+='"';i++;} else if(c==='"') quoted=false; else field+=c;} else if(c==='"') quoted=true; else if(c===','){row.push(field);field='';} else if(c==='\n'){row.push(field.replace(/\r$/,''));rows.push(row);row=[];field='';} else field+=c;}
 if (field || row.length) {row.push(field);rows.push(row);}
 const keys=rows.shift(); const catalog=rows.map(a=>Object.fromEntries(keys.map((k,i)=>[k,a[i]||'']))).filter(x=>states.includes(x.state) && cleanURL(x.hospital_website));
 for (const r of records) if (!r.website) {let matches=r.cmsId ? catalog.filter(x=>x.ccn===r.cmsId && x.state===r.state) : []; if (!matches.length) matches=catalog.filter(x=>x.state===r.state && norm(x.city)===norm(r.city) && norm(x.hospital_name)===norm(r.name)); const websites=[...new Set(matches.map(x=>cleanURL(x.hospital_website)))]; if (websites.length===1) {r.website=websites[0];r.source+='+web';}}
} catch (e) { console.error(`CareCarta unavailable: ${e.message}`); }
const urls=[...new Set(records.map(r=>r.website).filter(x=>x?.startsWith('http://')))];
let cursor=0; const upgraded=new Map(); const deadline=Date.now()+90000;
await Promise.all(Array.from({length:30},async()=>{while(cursor<urls.length && Date.now()<deadline){const u=urls[cursor++]; const https='https://'+u.slice(7); try {const res=await fetch(https,{method:'HEAD',signal:AbortSignal.timeout(3500)}); if ((res.status>=200 && res.status<400)||res.status===403||res.status===405) {const final=cleanURL(res.url); upgraded.set(u,final?.startsWith('https://') ? final : https);} } catch { /* Keep the source URL on network failures. */ }}}));
for (const r of records) if (upgraded.has(r.website)) r.website=upgraded.get(r.website);
records.sort((a,b)=>a.state.localeCompare(b.state)||a.city.localeCompare(b.city)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
const ids=new Set(); for (const r of records) {assert(!ids.has(r.id),`Duplicate id ${r.id}`);ids.add(r.id);assert(states.includes(r.state));assert(r.name && r.city && r.type);assert(['community','federal','state','unknown'].includes(r.ownership));assert(['profit','non-profit','unknown'].includes(r.funding));assert(r.website===null || cleanURL(r.website)===r.website);assert(r.zip===null || /^\d{5}$/.test(r.zip));assert(r.cmsId || r.hifldId);assert(/^(cms\+hifld|cms|hifld)(\+wikidata)?(\+web)?$/.test(r.source));}
await writeFile('data/shards/central.json',JSON.stringify(records,null,2)+'\n');
const count = key => Object.fromEntries([...new Set(records.map(r=>r[key]))].sort().map(v=>[v,records.filter(r=>r[key]===v).length]));
const websites=records.filter(r=>r.website).length;
console.log(JSON.stringify({total:records.length,cmsMatched:records.filter(r=>r.cmsId&&r.hifldId).length,cmsOnly:records.filter(r=>r.cmsId&&!r.hifldId).length,hifldOnly:records.filter(r=>!r.cmsId).length,websites,websitePercent:+(websites/records.length*100).toFixed(2),ownership:count('ownership'),funding:count('funding'),states:Object.fromEntries(states.map(s=>[s,records.filter(r=>r.state===s).length])),schema:'PASS',samples:records.slice(0,3)}));
