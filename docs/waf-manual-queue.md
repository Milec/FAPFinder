# WAF-Protected Systems Manual Ingestion Queue

Generated: 2026-12-16T06:41:11.305Z

Total hospitals tagged `fetchStrategy: "waf_manual"`: **358** across **198** parent domains (`waf_403`: 331, `rate_limit_429`: 27).

These domains returned HTTP 403/429 or WAF bot-challenge pages (Cloudflare, Akamai, Imperva, PerimeterX, etc.). They are excluded from automated `linkErrors` alerts. See [`docs/access-resolution-guide.md`](access-resolution-guide.md) for full details on each sanctioned, non-bypassing resolution flag.

## Breakdown by Sanctioned Resolution Flag

| Solution Flag | Domains | Hospitals | Primary Action |
| --- | ---: | ---: | --- |
| `manual_system_ingest` | 42 | 199 | Browser download + `scripts/ingest-system-pdf.mjs` (propagates across multi-hospital system) |
| `state_registry` | 7 | 7 | Fetch official filed FAP from state government registry (`CA/CO/MD/NJ/NY/OR/WA`) |
| `polite_retry_429` | 24 | 27 | Compliant `Retry-After` + `--only-429 --host-delay 1500` pacing |
| `manual_single_ingest` | 125 | 125 | Manual browser download + `scripts/ingest-system-pdf.mjs` or direct outreach |

```bash
node scripts/ingest-system-pdf.mjs --domain <domain> --file ./downloads/<file>.pdf --source-url "https://..." --type fap
```

## Domain Queue (Flagged by Solution)

| Rank | Parent Domain | Hospitals | Non-Profit | Solution Flag | Access Note(s) | States | Sample Website |
| ---: | --- | ---: | ---: | --- | --- | --- | --- |
| 1 | `adventhealth.com` (26) | 26 | 22 | `manual_system_ingest` (+`state_registry`) | waf_403 (26) | CO, FL, KS, NC, TX | https://www.adventhealth.com/hospital/adventhealth-dade-city |
| 2 | `avera.org` (20) | 20 | 19 | `manual_system_ingest` | waf_403 (20) | IA, MN, NE, SD | https://locations.avera.org/avera-merrill-pioneer-hospital |
| 3 | `peacehealth.org` (9) | 9 | 9 | `manual_system_ingest` (+`state_registry`) | waf_403 (9) | AK, OR, WA | https://www.peacehealth.org/ |
| 4 | `centracare.com` (8) | 8 | 8 | `manual_system_ingest` | waf_403 (8) | MN | https://www.centracare.com/locations/long-prairie/ |
| 5 | `northwell.edu` (7) | 7 | 7 | `manual_system_ingest` (+`state_registry`) | waf_403 (7) | NY | https://www.northwell.edu/find-care/locations/southside-hospital |
| 6 | `phhealthcare.org` (7) | 7 | 7 | `manual_system_ingest` | waf_403 (7) | PA | https://www.phhealthcare.org/ |
| 7 | `promedica.org` (7) | 7 | 7 | `manual_system_ingest` | waf_403 (7) | MI, OH | https://www.promedica.org/defiance-regional-hospital/Pages/default.aspx |
| 8 | `presencehealth.org` (7) | 7 | 6 | `manual_system_ingest` | waf_403 (7) | IL | http://www.presencehealth.org/ |
| 9 | `forresthealth.org` (6) | 6 | 6 | `manual_system_ingest` | waf_403 (6) | MS | https://www.forresthealth.org/our-locations/marion-general-hospital/ |
| 10 | `multicare.org` (6) | 6 | 6 | `manual_system_ingest` (+`state_registry`) | waf_403 (6) | WA | https://www.multicare.org/location/auburn-medical-center/ |
| 11 | `valleyhealthlink.com` (6) | 6 | 6 | `manual_system_ingest` | waf_403 (6) | VA, WV | https://www.valleyhealthlink.com/warren-memorial-hospital/ |
| 12 | `integrishealth.org` (5) | 5 | 5 | `manual_system_ingest` | waf_403 (5) | OK | https://integrishealth.org/locations/hospital/integris-health-enid-hospital |
| 13 | `mcleodhealth.org` (5) | 5 | 5 | `manual_system_ingest` | waf_403 (5) | SC | https://www.mcleodhealth.org/locations/mcleod-cheraw/?rf=mcleodhealthcheraw |
| 14 | `northside.com` (5) | 5 | 5 | `manual_system_ingest` | waf_403 (5) | GA | https://www.northside.com/ |
| 15 | `midmichigan.org` (5) | 5 | 4 | `manual_system_ingest` | waf_403 (5) | MI | https://www.midmichigan.org/gratiot |
| 16 | `browardhealth.org` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | FL | https://www.browardhealth.org/bhcs |
| 17 | `keepingyouwell.com` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | IL | http://www.keepingyouwell.com/abh/ |
| 18 | `mymichigan.org` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | MI | https://www.mymichigan.org/locations/profile/medical-center-saginaw/ |
| 19 | `bryanhealth.com` (4) | 4 | 3 | `manual_system_ingest` | waf_403 (4) | NE | https://www.bryanhealth.com/locations/profile/merrick-medical-center/ |
| 20 | `abrazohealth.com` (4) | 4 | 0 | `manual_system_ingest` | waf_403 (4) | AZ | https://www.abrazohealth.com/ |
| 21 | `lovelace.com` (4) | 4 | 0 | `manual_system_ingest` | waf_403 (4) | NM | http://www.lovelace.com/albuquerque-hospital/lovelace-medical-center |
| 22 | `bronsonhealth.com` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | MI | https://www.bronsonhealth.com/ |
| 23 | `stbernards.info` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | AR | https://www.stbernards.info/locations/profile/st-bernards-medical-center/ |
| 24 | `carondelet.org` (3) | 3 | 2 | `manual_system_ingest` | waf_403 (3) | AZ | https://www.carondelet.org/ |
| 25 | `thehospitalsofprovidence.com` (3) | 3 | 0 | `manual_system_ingest` | waf_403 (3) | TX | https://www.thehospitalsofprovidence.com/our-locations/east-campus |
| 26 | `adventisthealthcare.com` (2) | 2 | 2 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | MD | https://www.adventisthealthcare.com/ |
| 27 | `capecodhealth.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MA | https://www.capecodhealth.org/hospitals-facilities/falmouth-hospital/ |
| 28 | `creekhealth.org` (2) | 2 | 2 | `polite_retry_429` | rate_limit_429 (2) | OK | https://www.creekhealth.org/ |
| 29 | `evergreenhealth.com` (2) | 2 | 2 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | WA | https://www.evergreenhealth.com/ |
| 30 | `firelands.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.firelands.com/ |
| 31 | `hhsc.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | HI | https://www.hhsc.org/ |
| 32 | `holzer.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.holzer.org/ |
| 33 | `integrisok.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OK | https://integrisok.com/edmond |
| 34 | `mhsystem.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.mhsystem.org/locations/hospital/marietta-memorial/ |
| 35 | `neshobageneral.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MS | https://www.neshobageneral.com/ |
| 36 | `prohealthcare.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | WI | http://www.prohealthcare.org/locations/locations-v2-detail/?id=1123 |
| 37 | `ridgeviewmedical.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MN | https://www.ridgeviewmedical.org/location/profile/ridgeview-le-sueur-medical-center-le-sueur/ |
| 38 | `sanlucaspr.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | PR | https://www.sanlucaspr.org/ |
| 39 | `smrmc.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MS | https://www.smrmc.com/ |
| 40 | `tidelandshealth.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | SC | https://www.tidelandshealth.org/locations/profile/?id=3 |
| 41 | `nacmedicalcenter.com` (2) | 2 | 1 | `manual_system_ingest` | waf_403 (2) | TX | https://www.nacmedicalcenter.com/ |
| 42 | `pihhealth.org` (2) | 2 | 1 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | CA | https://www.pihhealth.org/ |
| 43 | `bullockcountyhospital.com` (2) | 2 | 0 | `polite_retry_429` | rate_limit_429 (2) | AL | https://www.bullockcountyhospital.com/ |
| 44 | `cancercenter.com` (2) | 2 | 0 | `manual_system_ingest` | waf_403 (2) | GA, IL | https://www.cancercenter.com/southeastern/ |
| 45 | `phghouston.com` (2) | 2 | 0 | `polite_retry_429` | rate_limit_429 (2) | MS | https://www.phghouston.com/ |
| 46 | `alwaysnhs.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.alwaysnhs.org/ |
| 47 | `armc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.armc.com/ |
| 48 | `auxiliomutuo.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | http://www.auxiliomutuo.com/ |
| 49 | `avera-holyfamily.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | http://www.avera-holyfamily.org/ |
| 50 | `averamckennan.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averamckennan.org/ |
| 51 | `averamilbank.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averamilbank.org/ |
| 52 | `averaqueenofpeace.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averaqueenofpeace.org/ |
| 53 | `averasacredheart.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averasacredheart.com/ |
| 54 | `averastbenedict.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averastbenedict.org/ |
| 55 | `averaweskota.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averaweskota.org/ |
| 56 | `beloithealthsystem.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.beloithealthsystem.org/ |
| 57 | `benefis.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.benefis.org/ |
| 58 | `blountmemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TN | http://www.blountmemorial.org/ |
| 59 | `brodstonehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.brodstonehospital.org/ |
| 60 | `brookingshealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | https://www.brookingshealth.org/ |
| 61 | `bvhpr.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | https://www.bvhpr.org/ |
| 62 | `caldwellmemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.caldwellmemorial.org/locations/profile/caldwell-memorial-hospital/ |
| 63 | `capitalmedical.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | http://www.capitalmedical.com/ |
| 64 | `centralvalleymedicalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | UT | https://www.centralvalleymedicalcenter.com/ |
| 65 | `chathamhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.chathamhospital.org/ |
| 66 | `chicotmemorial.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AR | https://www.chicotmemorial.com/ |
| 67 | `childresshospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.childresshospital.com/ |
| 68 | `chippewavalleyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.chippewavalleyhospital.com/ |
| 69 | `cnhsa.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://www.cnhsa.com/ |
| 70 | `conehealth.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.conehealth.com/locations/moses-cone-hospital/ |
| 71 | `coopermc.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | http://www.coopermc.com/ |
| 72 | `cottagehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NH | https://www.cottagehospital.org/ |
| 73 | `creteareamedicalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.creteareamedicalcenter.com/ |
| 74 | `fcmh.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | NE | https://www.fcmh.com/ |
| 75 | `fcmh.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.fcmh.net/ |
| 76 | `floridahospitalmemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | http://www.floridahospitalmemorial.org/ |
| 77 | `forrestgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.forrestgeneral.com/ |
| 78 | `frhs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | https://www.frhs.org/ |
| 79 | `fwhuston.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.fwhuston.com/ |
| 80 | `gordonhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | http://www.gordonhospital.com/ |
| 81 | `gothenburghealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | https://www.gothenburghealth.org/ |
| 82 | `greenwichhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.greenwichhospital.org/ |
| 83 | `grmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NM | https://www.grmc.org/ |
| 84 | `hanoverhospitalks.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.hanoverhospitalks.org/ |
| 85 | `hardinmedicalcenter.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | TN | http://www.hardinmedicalcenter.org/ |
| 86 | `hennepinhealthcare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | https://www.hennepinhealthcare.org/clinic/hcmc/ |
| 87 | `huhealthcare.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | DC | https://www.huhealthcare.com/ |
| 88 | `iberiamedicalcenter.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | LA | https://www.iberiamedicalcenter.com/ |
| 89 | `jeffersoncountyhospital.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.jeffersoncountyhospital.net/ |
| 90 | `johnstonhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.johnstonhealth.org/ |
| 91 | `jrmcnd.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | ND | https://jrmcnd.com/ |
| 92 | `k-d-h.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | http://www.k-d-h.com/ |
| 93 | `kchs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.kchs.org/ |
| 94 | `kearnycountyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.kearnycountyhospital.com/ |
| 95 | `lakeside-wh.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://lakeside-wh.com/ |
| 96 | `ljmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.ljmh.org/ |
| 97 | `lmhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.lmhospital.org/ |
| 98 | `magruderhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.magruderhospital.com/ |
| 99 | `manchestermemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KY | http://www.manchestermemorial.org/ |
| 100 | `matherhospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NY | https://www.matherhospital.org/ |
| 101 | `mchswecare.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.mchswecare.com/ |
| 102 | `mdh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.mdh.org/ |
| 103 | `meadehospital.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.meadehospital.com/ |
| 104 | `mercycare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | https://www.mercycare.org/ |
| 105 | `methodisthospitals.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | https://www.methodisthospitals.org/ |
| 106 | `mgmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | https://www.mgmc.org/ |
| 107 | `mmhok.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.mmhok.net/ |
| 108 | `moffitt.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | https://www.moffitt.org/ |
| 109 | `morehead.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.morehead.org/ |
| 110 | `morrishospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.morrishospital.org/ |
| 111 | `mplex.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | http://www.mplex.org/about-us/rollins-brook |
| 112 | `mrcohosp.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.mrcohosp.com/ |
| 113 | `mrmcfb.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.mrmcfb.org/ |
| 114 | `ms.us` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | http://www.msh.state.ms.us/tour/WMSH.htm |
| 115 | `murraymedical.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | http://www.murraymedical.org/ |
| 116 | `mvhospital-clinic.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.mvhospital-clinic.com/ |
| 117 | `mybreckhealth.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KY | https://www.mybreckhealth.org/ |
| 118 | `myomc.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | WI | https://www.myomc.org/ |
| 119 | `myrgh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NM | https://www.myrgh.org/ |
| 120 | `ndhc.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | https://www.ndhc.net/ |
| 121 | `newbridgehealth.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NJ | https://www.newbridgehealth.org/ |
| 122 | `nhcs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.nhcs.org/ |
| 123 | `northernhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | http://www.northernhospital.com/ |
| 124 | `northoaks.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.northoaks.org/ |
| 125 | `okmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.okmh.org/ |
| 126 | `olmmed.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | https://www.olmmed.org/ |
| 127 | `opelousasgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.opelousasgeneral.com/ |
| 128 | `ozarksmedicalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MO | https://www.ozarksmedicalcenter.com/ |
| 129 | `pardeehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.pardeehospital.org/ |
| 130 | `parkridgehealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | http://www.parkridgehealth.org/ |
| 131 | `pattersonhc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://pattersonhc.org/ |
| 132 | `pcmchealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | http://www.pcmchealth.org/ |
| 133 | `phcavera.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.phcavera.org/ |
| 134 | `pmhmedicalcenter.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | https://pmhmedicalcenter.com/ |
| 135 | `porterhospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CO | http://www.porterhospital.org/ |
| 136 | `presbypr.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | https://www.presbypr.com/ |
| 137 | `rexhealth.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.rexhealth.com/ |
| 138 | `rlshospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VI | https://www.rlshospital.org/Home.aspx |
| 139 | `rmchospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.rmchospital.com/ |
| 140 | `rrmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VT | https://www.rrmc.org/ |
| 141 | `rushmemorial.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | http://www.rushmemorial.com/ |
| 142 | `satantahospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | http://www.satantahospital.org/ |
| 143 | `scbh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | http://www.scbh.org/ |
| 144 | `scrmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.scrmc.org/ |
| 145 | `selectspecialtyhospitals.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AZ | https://phoenix.selectspecialtyhospitals.com/ |
| 146 | `shawneemission.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | http://www.shawneemission.org/ |
| 147 | `somc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.somc.org/ |
| 148 | `srmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.srmc.org/main/ |
| 149 | `staffordcountyhospital.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.staffordcountyhospital.com/ |
| 150 | `stamfordhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.stamfordhealth.org/ |
| 151 | `stclair.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PA | https://www.stclair.org/ |
| 152 | `sthph.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | LA | https://www.sthph.com/ |
| 153 | `tcmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MO | https://www.tcmh.org/ |
| 154 | `tetonmedicalcenter.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.tetonmedicalcenter.net/ |
| 155 | `tfhd.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NV | https://tfhd.com/inclinehospital.asp |
| 156 | `thibodaux.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.thibodaux.com/ |
| 157 | `tiogahealth.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | https://www.tiogahealth.org/ |
| 158 | `umhtx.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.umhtx.org/ |
| 159 | `unchealthcare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.unchealthcare.org/ |
| 160 | `unclenoir.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.unclenoir.org/ |
| 161 | `unitymedicalmanchester.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | TN | http://www.unitymedicalmanchester.com/ |
| 162 | `upstate.edu` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NY | https://www.upstate.edu/hospital/ |
| 163 | `utmedicalcenter.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TN | http://www.utmedicalcenter.org/ |
| 164 | `virginiahospitalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VA | https://www.virginiahospitalcenter.com/ |
| 165 | `wallacethomson.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SC | https://www.wallacethomson.com/ |
| 166 | `warmemorialhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MI | https://www.warmemorialhospital.org/ |
| 167 | `waynehealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.waynehealth.org/ |
| 168 | `westerlyhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | RI | https://www.westerlyhospital.org/ |
| 169 | `westparkhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WY | https://www.westparkhospital.org/ |
| 170 | `westsuburbanmc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.westsuburbanmc.com/Home.aspx |
| 171 | `yakimamemorial.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | https://www.yakimamemorial.org/ |
| 172 | `ynhh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.ynhh.org/ |
| 173 | `adcare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MA | https://adcare.com/ |
| 174 | `alexandriaer.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | LA | https://www.alexandriaer.com/ |
| 175 | `arizonaspecialtyhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | AZ | https://arizonaspecialtyhospital.com/ |
| 176 | `azspineandjoint.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | AZ | http://www.azspineandjoint.com/ |
| 177 | `blueridgehealth.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | NC | https://www.blueridgehealth.org/morganton.html |
| 178 | `cityofhope.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | AZ | https://www.cityofhope.org/locations/phoenix/phoenix-cancer-center |
| 179 | `communityhospitalokc.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | OK | https://communityhospitalokc.com/ |
| 180 | `dunessurgicalhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | SD | https://dunessurgicalhospital.com/ |
| 181 | `fairviewparkhospital.com` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | GA | http://www.fairviewparkhospital.com/ |
| 182 | `freseniuskidneycare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PR | https://www.freseniuskidneycare.com/ |
| 183 | `fshsanantonio.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://fshsanantonio.com/ |
| 184 | `houstonphysicianshospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://houstonphysicianshospital.com/ |
| 185 | `kapiolani.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | HI | http://www.kapiolani.org/ |
| 186 | `mayhillhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.mayhillhospital.com/ |
| 187 | `ocomhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | OK | https://ocomhospital.com/ |
| 188 | `odessaregionalmedicalcenter.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | http://www.odessaregionalmedicalcenter.com/ |
| 189 | `palmbayhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | FL | http://palmbayhospital.com/hospitals_services/pbch/index.cfm |
| 190 | `panolamed.com` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | MS | https://www.panolamed.com/ |
| 191 | `pmcindiana.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | IN | https://www.pmcindiana.com/ |
| 192 | `redmondregional.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | GA | http://www.redmondregional.com/ |
| 193 | `ricelandhealthcare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.ricelandhealthcare.com/locations/ |
| 194 | `sharonregional.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PA | https://www.sharonregional.com/ |
| 195 | `sireading.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PA | https://sireading.com/ |
| 196 | `straubhealth.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | HI | http://www.straubhealth.org/ |
| 197 | `tops-hospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.tops-hospital.com/ |
| 198 | `weisshospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | IL | https://www.weisshospital.com/ |
