import fs from 'fs';
const spec = JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const keys=["uninsured_discount_in_fap","uninsured_100pct_charity_care","uninsured_sliding_scale","insured_charity_care","insured_high_medical_cost_hurdle","catastrophic_tier_above_fpg","presumptive_eligibility","explicit_medicaid_noncovered_los","insured_opt_out_red_flag","medicare_bad_debt_asset_carveout","covers_physician_services","excludes_cash_pay_special_pricing","includes_international_patients","default_payment_plan_cap"];
const red=["insured_opt_out_red_flag","medicare_bad_debt_asset_carveout"];
const id=spec.id;
const md=fs.readFileSync(`reviews/markdown/${id}.md`,'utf8').replace(/\s+/g,' ');
const crit={},ev={};
for(const k of keys){
  const c=spec.c?.[k];
  if(!c){crit[k]={yes_no:"No",percentage:null}; if(red.includes(k)) ev[k]={quotes:[],silent:true}; continue;}
  const [yn,pct,quotes,page]=c;
  crit[k]={yes_no:yn,percentage:pct??null};
  const e={quotes:quotes||[]}; if(page) e.page=page;
  if(!quotes||!quotes.length){ if(red.includes(k)&&yn==="No") e.silent=true; }
  ev[k]=e;
  for(const q of e.quotes) if(!md.includes(q.replace(/\s+/g,' '))) console.error("QUOTE NOT FOUND",id,k,q.slice(0,60));
}
for(const q of [...spec.ptq,...spec.dq]) if(!md.includes(q.replace(/\s+/g,' '))) console.error("QUOTE NOT FOUND",id,q.slice(0,60));
const res={file_name:id+".md",policy_type:spec.type,effective_or_approval_date:spec.date,criteria:crit,summary:spec.summary};
const evd={docId:id,reviewer:"claude/sonnet",reviewed_at:new Date().toISOString(),codebook_version:2,unreadable:!!spec.unreadable,policy_type:{quotes:spec.ptq},effective_or_approval_date:{quotes:spec.dq},criteria:ev};
fs.writeFileSync(`reviews/results/${id}.json`,JSON.stringify(res,null,2)+"\n");
fs.writeFileSync(`reviews/evidence/${id}.json`,JSON.stringify(evd,null,2)+"\n");
console.log("ok",id,spec.summary.length);
