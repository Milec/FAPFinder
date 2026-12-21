import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const states = 'CT DC DE FL GA MA MD ME NC NH NJ NY OH PA PR RI SC VA VI VT WV'.split(' ');
const stateSet = new Set(states);
const headers = { Accept: 'application/json', 'User-Agent': 'curl/8.5.0' };
async function json(url, options = {}) {
  let response;
  for (let attempt=0; attempt<3; attempt++) { try { response=await fetch(url, { ...options, signal: AbortSignal.timeout(45000) }); break; } catch(e) { if(attempt===2) throw e; } }
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url.slice(0,100)}`);
  const data = await response.json();
  if (data.error) throw new Error(JSON.stringify(data.error));
  return data;
}
const isNonS10Ccn = ccn => { const s = String(ccn ?? '').trim(); if (s.length !== 6 || !/^\d{4}$/.test(s.slice(2))) return false; const n = Number(s.slice(2)); return (n >= 2000 && n <= 2299) || (n >= 3025 && n <= 3099) || (n >= 3300 && n <= 3399) || (n >= 4000 && n <= 4499); };
const isFederalCms = x => /F$/i.test(String(x.facility_id ?? '').trim()) || /FEDERAL|DEFENSE|VETERANS HEALTH/i.test(String(x.hospital_ownership ?? '')) || /\b(INDIAN HEALTH SERVICE|P\.?\s*H\.?\s*S\.?\s+INDIAN)\b/i.test(String(x.facility_name ?? ''));
const cms = (await Promise.all([0,1500,3000,4500].map(offset => json(`https://data.cms.gov/provider-data/api/1/datastore/query/xubh-q36u/0?limit=1500&offset=${offset}`, {headers})))).flatMap(x => x.results).filter(x => stateSet.has(x.state) && !isNonS10Ccn(x.facility_id) && !isFederalCms(x));
const hifld = [];
for (let offset = 0;; offset += 1000) {
  const params = new URLSearchParams({where:`STATUS='OPEN' AND STATE IN (${states.map(s=>`'${s}'`).join(',')})`,outFields:'FID,ID,NAME,ADDRESS,CITY,STATE,OWNER,TYPE,STATUS,WEBSITE,TELEPHONE,ZIP',orderByFields:'FID',resultOffset:String(offset),resultRecordCount:'1000',returnGeometry:'false',f:'json'});
  const data = await json(`https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/Hospitals/FeatureServer/0/query?${params}`);
  if (!Array.isArray(data.features)) throw new Error('HIFLD response missing features');
  hifld.push(...data.features.map(f=>f.attributes));
  if (data.features.length < 1000) break;
}
const norm = s => (s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/\bveterans? affairs\b/g,'va').replace(/\buniv\b/g,'university').replace(/\bmedical cent(?:er|re)\b/g,'hospital').replace(/\bhca florida\b/g,'').replace(/\b(st)\.?\b/g,'saint').replace(/\b(mt)\.?\b/g,'mount').replace(/[^a-z0-9]+/g,' ').split(/\s+/).filter(x=>x && !['the','inc','incorporated','llc','ltd','corp','corporation'].includes(x)).join(' ');
const zip = s => String(s || '').match(/^\s*(\d{5})(?:\D|$)/)?.[1] ?? null;
function title(s) {
  const acronyms = new Set('VA UCSF UCLA UNC NYU UPMC MUSC UAB OSU UT MD HCA US USAF LLC II III'.split(' '));
  return String(s || '').toLowerCase().replace(/\b[a-z]+\b/g, (w,i,str) => {
    if (w === 's' && i > 0 && str[i-1] === "'") return w;
    const u=w.toUpperCase(); if(acronyms.has(u)) return u;
    if (w==='st' || w==='mt') return w[0].toUpperCase()+w.slice(1)+(str[i+w.length]==='.'?'':'.');
    if (/^mc[a-z]/.test(w)) return 'Mc'+w[2].toUpperCase()+w.slice(3);
    return w[0].toUpperCase()+w.slice(1);
  });
}
function ownership(value, type, name) {
  const v=(value||'').toUpperCase(), n=(name||'').toUpperCase();
  if (v.includes('FEDERAL') || v.includes('DEFENSE') || v.includes('VETERANS HEALTH') || (type||'').toUpperCase()==='MILITARY') return ['federal','non-profit'];
  if (v.includes('GOVERNMENT - STATE')) return ['state','non-profit'];
  if (v.includes('PROPRIETARY') || v==='PHYSICIAN') return ['community','profit'];
  if (v.includes('NON-PROFIT') || v.includes('GOVERNMENT - LOCAL') || v.includes('DISTRICT') || v==='TRIBAL') return ['community','non-profit'];
  if (/\b(VA|VETERANS?|ARMY|NAVY|NAVAL|MILITARY)\b|AIR FORCE|INDIAN HEALTH/.test(n)) return ['federal','non-profit'];
  if (/\bSTATE HOSPITAL\b/.test(n)) return ['state','non-profit'];
  return ['unknown','unknown'];
}
function facilityType(value) {
 const s=(value||'').toLowerCase();
 if (/critical access/.test(s)) return 'Critical Access'; if (/children|pediatric/.test(s)) return "Children's";
 if (/psychiatr/.test(s)) return 'Psychiatric'; if (/rehab/.test(s)) return 'Rehabilitation';
 if (/long.term|chronic/.test(s)) return 'Long Term Care'; if (/military|veteran/.test(s)) return 'Military / VA';
 if (/acute|general/.test(s)) return 'Acute Care'; return 'Specialty';
}
function url(s) {
 s=String(s||'').trim(); if (!s || /^(not available|n\/?a|none|null)$/i.test(s)) return null;
 if (!/^https?:\/\//i.test(s) && /^[\w-]+(?:\.[\w-]+)+(?::\d+)?(?:\/|$)/.test(s)) s='http://'+s;
 try { const u=new URL(s); return ['http:','https:'].includes(u.protocol) && u.hostname.includes('.') && !u.username && !u.password ? u.href : null; } catch { return null; }
}
function score(a,b) { const x=new Set(norm(a).split(' ').filter(Boolean)), y=new Set(norm(b).split(' ').filter(Boolean)); let common=0; for(const t of x) if(y.has(t)) common++; return common/(x.size+y.size-common || 1); }
const byState = new Map(states.map(s=>[s,[]]));
for (const h of hifld) if (stateSet.has(h.STATE)) byState.get(h.STATE).push(h);
const used = new Set();
let matched=0;
const records = cms.map(c=>{
 const candidates=byState.get(c.state).filter(h=>!used.has(h));
 let h=candidates.find(x=>norm(x.NAME)===norm(c.facility_name));
 const phone=x=>String(x||'').replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'');
 const addr=x=>{const a=norm(x).split(' ');return /^\d+$/.test(a[0]) && a[1]?a[0]+' '+a[1]:null;};
 if(!h && phone(c.telephone_number).length===10) h=candidates.find(x=>phone(x.TELEPHONE)===phone(c.telephone_number));
 if(!h && zip(c.zip_code) && addr(c.address)) h=candidates.find(x=>zip(x.ZIP)===zip(c.zip_code) && addr(x.ADDRESS)===addr(c.address));
 if(!h) h=candidates.map(x=>({h:x,score:score(c.facility_name,x.NAME)})).filter(x=>x.score>=0.7 && ((zip(c.zip_code) && zip(c.zip_code)===zip(x.h.ZIP)) || norm(c.citytown)===norm(x.h.CITY))).sort((a,b)=>b.score-a.score)[0]?.h;
 if(h) { used.add(h); matched++; }
 const [own,funding]=ownership(c.hospital_ownership,c.hospital_type,c.facility_name);
 return {id:`cms-${c.facility_id}`,name:title(c.facility_name),city:title(c.citytown),state:c.state,ownership:own,funding,website:url(h?.WEBSITE),type:facilityType(c.hospital_type),zip:zip(c.zip_code),cmsId:String(c.facility_id),hifldId:h?String(h.FID):null,source:h?'cms+hifld':'cms'};
});
// Scope: Medicare-certified (CMS) hospitals only; HIFLD is used solely for website enrichment.
// CareCarta's public catalog publishes facility websites keyed by CMS CCN.
// Require an unambiguous URL and matching state for each CCN.
function parseCsv(text) {
  const rows=[]; let row=[], field='', quoted=false;
  for(let i=0;i<text.length;i++) { const c=text[i];
    if(c==='"') { if(quoted && text[i+1]==='"') {field+='"';i++;} else quoted=!quoted; }
    else if(c===',' && !quoted) {row.push(field);field='';}
    else if(c==='\n' && !quoted) {row.push(field.replace(/\r$/, '')); rows.push(row);row=[];field='';}
    else field+=c;
  }
  if(row.length || field) {row.push(field);rows.push(row);} return rows;
}
try {
  const response=await fetch('https://raw.githubusercontent.com/carecarta/carecarta-mrf-catalog/61837292259256d05ca9f88f34b9dcbb949e61d1/data/facilities.csv',{signal:AbortSignal.timeout(45000)});
  if(!response.ok) throw new Error('HTTP '+response.status);
  const [header,...rows]=parseCsv(await response.text());
  const col=name=>header.indexOf(name);
  if(['ccn','state','hospital_website'].some(name=>col(name)<0)) throw new Error('catalog fields missing');
  const lookup=new Map();
  for(const row of rows) { const id=row[col('ccn')], state=row[col('state')], website=url(row[col('hospital_website')]);
    if(id && stateSet.has(state) && website) {const key=state+'|'+id; if(!lookup.has(key)) lookup.set(key,new Set());lookup.get(key).add(website);}
  }
  for(const r of records) if(!r.website && r.cmsId) {const matches=lookup.get(r.state+'|'+r.cmsId); if(matches?.size===1) {r.website=[...matches][0];r.source+='+web';}}
} catch(e) {console.error('Catalog enrichment unavailable: '+e.message);}

// Return the location hierarchy labels and names together so that an exact facility
// name is never associated with a location from a different Wikidata entity.
const query=`SELECT ?item ?itemLabel ?web ?placeLabel ?regionLabel WHERE { ?item wdt:P31/wdt:P279* wd:Q16917; wdt:P17 wd:Q30; wdt:P856 ?web. OPTIONAL { ?item wdt:P131 ?place. OPTIONAL { ?place wdt:P131* ?region. ?region wdt:P31 wd:Q35657. } } SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`;
try {
 const data=await json('https://query.wikidata.org/sparql?'+new URLSearchParams({format:'json',query}),{headers:{'User-Agent':'FAPFinder/1.0 (https://github.com/Milec/FAPFinder)','Accept':'application/sparql-results+json'}});
 const indexes=new Map();
 for(const b of data.results.bindings) {const key=norm(b.itemLabel?.value); if(!indexes.has(key)) indexes.set(key,[]); indexes.get(key).push(b);}
 const stateNames={CT:'Connecticut',DC:'District of Columbia',DE:'Delaware',FL:'Florida',GA:'Georgia',MA:'Massachusetts',MD:'Maryland',ME:'Maine',NC:'North Carolina',NH:'New Hampshire',NJ:'New Jersey',NY:'New York',OH:'Ohio',PA:'Pennsylvania',PR:'Puerto Rico',RI:'Rhode Island',SC:'South Carolina',VA:'Virginia',VI:'United States Virgin Islands',VT:'Vermont',WV:'West Virginia'};
 for(const r of records) if(!r.website) {const candidates=(indexes.get(norm(r.name))||[]).filter(b=>norm(b.regionLabel?.value)===norm(stateNames[r.state]) || norm(b.placeLabel?.value)===norm(r.city)); const urls=new Set(candidates.map(b=>url(b.web?.value)).filter(Boolean)); if(urls.size===1) {r.website=[...urls][0]; r.source+='+wikidata';}}
} catch(e) { console.error(`Wikidata enrichment unavailable: ${e.message}`); }
const httpUrls=[...new Set(records.map(r=>r.website).filter(s=>s?.startsWith('http://')))];
const upgrades=new Map(); let index=0;
await Promise.all(Array.from({length:30},async()=>{while(index<httpUrls.length){const old=httpUrls[index++], secure='https://'+old.slice(7); try {const response=await fetch(secure,{method:'HEAD',redirect:'follow',signal:AbortSignal.timeout(3500)}); if ((response.status>=200&&response.status<400)||[403,405].includes(response.status)) upgrades.set(old,url(response.url)?.startsWith('https://')?url(response.url):secure);} catch { /* retain source URL */ }}}));
for(const r of records) if(upgrades.has(r.website)) r.website=upgrades.get(r.website);
records.sort((a,b)=>a.state.localeCompare(b.state)||a.city.localeCompare(b.city, 'en', {sensitivity:'base'})||a.name.localeCompare(b.name,'en',{sensitivity:'base'}));
const ids=new Set(); for(const r of records) { assert(!ids.has(r.id),`duplicate id ${r.id}`);ids.add(r.id);assert(stateSet.has(r.state));assert(r.name && r.city && r.type);assert(['community','federal','state','unknown'].includes(r.ownership));assert(['profit','non-profit','unknown'].includes(r.funding));assert(r.website===null||url(r.website));assert(r.zip===null||/^\d{5}$/.test(r.zip));assert(r.cmsId===null||typeof r.cmsId==='string');assert(r.hifldId===null||typeof r.hifldId==='string');assert(/^(cms\+hifld|cms|hifld)(\+(?:wikidata|web))?$/.test(r.source));}
await writeFile('data/shards/east.json',JSON.stringify(records,null,2)+'\n');
const counts=(key,values)=>Object.fromEntries(values.map(v=>[v,records.filter(r=>r[key]===v).length]));
const websites=records.filter(r=>r.website).length;
console.log(JSON.stringify({total:records.length,cmsMatched:matched,cmsOnly:cms.length-matched,hifldOnly:hifld.length-used.size,websites,websitePercent:+(100*websites/records.length).toFixed(2),ownership:counts('ownership',['community','federal','state','unknown']),funding:counts('funding',['profit','non-profit','unknown']),states:counts('state',states),schemaCheck:'passed',samples:records.slice(0,3)}));
