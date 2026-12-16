# WAF-Protected Systems Manual Ingestion Queue

Generated: 2026-12-16T22:21:50.277Z

Total hospitals tagged `fetchStrategy: "waf_manual"`: **289** across **167** parent domains (`waf_403`: 263, `rate_limit_429`: 26).

These domains returned HTTP 403/429 or WAF bot-challenge pages (Cloudflare, Akamai, Imperva, PerimeterX, etc.). They are excluded from automated `linkErrors` alerts. See [`docs/access-resolution-guide.md`](access-resolution-guide.md) for full details on each sanctioned, non-bypassing resolution flag.

## Breakdown by Sanctioned Resolution Flag

| Solution Flag | Domains | Hospitals | Primary Action |
| --- | ---: | ---: | --- |
| `manual_system_ingest` | 36 | 155 | Browser download + `scripts/ingest-system-pdf.mjs` (propagates across multi-hospital system) |
| `state_registry` | 6 | 6 | Fetch official filed FAP from state government registry (`CA/CO/MD/NJ/NY/OR/WA`) |
| `polite_retry_429` | 23 | 26 | Compliant `Retry-After` + `--only-429 --host-delay 1500` pacing |
| `manual_single_ingest` | 102 | 102 | Manual browser download + `scripts/ingest-system-pdf.mjs` or direct outreach |

```bash
node scripts/ingest-system-pdf.mjs --domain <domain> --file ./downloads/<file>.pdf --source-url "https://..." --type fap
```

## Domain Queue (Flagged by Solution)

| Rank | Parent Domain | Hospitals | Non-Profit | Solution Flag | Access Note(s) | States | Sample Website |
| ---: | --- | ---: | ---: | --- | --- | --- | --- |
| 1 | `adventhealth.com` (26) | 26 | 22 | `manual_system_ingest` (+`state_registry`) | waf_403 (26) | CO, FL, KS, NC, TX | https://www.adventhealth.com/hospital/adventhealth-dade-city |
| 2 | `centracare.com` (8) | 8 | 8 | `manual_system_ingest` | waf_403 (8) | MN | https://www.centracare.com/locations/long-prairie/ |
| 3 | `phhealthcare.org` (7) | 7 | 7 | `manual_system_ingest` | waf_403 (7) | PA | https://www.phhealthcare.org/ |
| 4 | `promedica.org` (7) | 7 | 7 | `manual_system_ingest` | waf_403 (7) | MI, OH | https://www.promedica.org/defiance-regional-hospital/Pages/default.aspx |
| 5 | `forresthealth.org` (6) | 6 | 6 | `manual_system_ingest` | waf_403 (6) | MS | https://www.forresthealth.org/our-locations/marion-general-hospital/ |
| 6 | `multicare.org` (6) | 6 | 6 | `manual_system_ingest` (+`state_registry`) | waf_403 (6) | WA | https://www.multicare.org/location/auburn-medical-center/ |
| 7 | `valleyhealthlink.com` (6) | 6 | 6 | `manual_system_ingest` | waf_403 (6) | VA, WV | https://www.valleyhealthlink.com/warren-memorial-hospital/ |
| 8 | `integrishealth.org` (5) | 5 | 5 | `manual_system_ingest` | waf_403 (5) | OK | https://integrishealth.org/locations/hospital/integris-health-enid-hospital |
| 9 | `northside.com` (5) | 5 | 5 | `manual_system_ingest` | waf_403 (5) | GA | https://www.northside.com/ |
| 10 | `midmichigan.org` (5) | 5 | 4 | `manual_system_ingest` | waf_403 (5) | MI | https://www.midmichigan.org/gratiot |
| 11 | `hillcrest.com` (5) | 5 | 0 | `manual_system_ingest` | waf_403 (5) | OK | https://hillcrest.com/locations/hillcrest-hospital-claremore/ |
| 12 | `avera.org` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | IA, MN, SD | https://locations.avera.org/avera-merrill-pioneer-hospital |
| 13 | `browardhealth.org` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | FL | https://www.browardhealth.org/bhcs |
| 14 | `keepingyouwell.com` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | IL | http://www.keepingyouwell.com/abh/ |
| 15 | `mymichigan.org` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | MI | https://www.mymichigan.org/locations/profile/medical-center-saginaw/ |
| 16 | `bryanhealth.com` (4) | 4 | 3 | `manual_system_ingest` | waf_403 (4) | NE | https://www.bryanhealth.com/locations/profile/merrick-medical-center/ |
| 17 | `abrazohealth.com` (4) | 4 | 0 | `manual_system_ingest` | waf_403 (4) | AZ | https://www.abrazohealth.com/ |
| 18 | `lovelace.com` (4) | 4 | 0 | `manual_system_ingest` | waf_403 (4) | NM | http://www.lovelace.com/albuquerque-hospital/lovelace-medical-center |
| 19 | `bronsonhealth.com` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | MI | https://www.bronsonhealth.com/ |
| 20 | `northwell.edu` (3) | 3 | 3 | `manual_system_ingest` (+`state_registry`) | waf_403 (3) | NY | https://www.northwell.edu/locations/putnam-hospital |
| 21 | `stbernards.info` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | AR | https://www.stbernards.info/locations/profile/st-bernards-medical-center/ |
| 22 | `carondelet.org` (3) | 3 | 2 | `manual_system_ingest` | waf_403 (3) | AZ | https://www.carondelet.org/ |
| 23 | `thehospitalsofprovidence.com` (3) | 3 | 0 | `manual_system_ingest` | waf_403 (3) | TX | https://www.thehospitalsofprovidence.com/our-locations/east-campus |
| 24 | `capecodhealth.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MA | https://www.capecodhealth.org/hospitals-facilities/falmouth-hospital/ |
| 25 | `creekhealth.org` (2) | 2 | 2 | `polite_retry_429` | rate_limit_429 (2) | OK | https://www.creekhealth.org/ |
| 26 | `evergreenhealth.com` (2) | 2 | 2 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | WA | https://www.evergreenhealth.com/ |
| 27 | `firelands.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.firelands.com/ |
| 28 | `holzer.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.holzer.org/ |
| 29 | `integrisok.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OK | https://integrisok.com/edmond |
| 30 | `mhsystem.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.mhsystem.org/locations/hospital/marietta-memorial/ |
| 31 | `neshobageneral.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MS | https://www.neshobageneral.com/ |
| 32 | `prohealthcare.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | WI | http://www.prohealthcare.org/locations/locations-v2-detail/?id=1123 |
| 33 | `ridgeviewmedical.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MN | https://www.ridgeviewmedical.org/location/profile/ridgeview-le-sueur-medical-center-le-sueur/ |
| 34 | `sanlucaspr.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | PR | https://www.sanlucaspr.org/ |
| 35 | `smrmc.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MS | https://www.smrmc.com/ |
| 36 | `tidelandshealth.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | SC | https://www.tidelandshealth.org/locations/profile/?id=3 |
| 37 | `nacmedicalcenter.com` (2) | 2 | 1 | `manual_system_ingest` | waf_403 (2) | TX | https://www.nacmedicalcenter.com/ |
| 38 | `bullockcountyhospital.com` (2) | 2 | 0 | `polite_retry_429` | rate_limit_429 (2) | AL | https://www.bullockcountyhospital.com/ |
| 39 | `phghouston.com` (2) | 2 | 0 | `polite_retry_429` | rate_limit_429 (2) | MS | https://www.phghouston.com/ |
| 40 | `alwaysnhs.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.alwaysnhs.org/ |
| 41 | `armc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.armc.com/ |
| 42 | `auxiliomutuo.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | http://www.auxiliomutuo.com/ |
| 43 | `avera-holyfamily.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | http://www.avera-holyfamily.org/ |
| 44 | `averamckennan.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averamckennan.org/ |
| 45 | `averamilbank.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averamilbank.org/ |
| 46 | `averaqueenofpeace.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averaqueenofpeace.org/ |
| 47 | `averasacredheart.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averasacredheart.com/ |
| 48 | `averastbenedict.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averastbenedict.org/ |
| 49 | `averaweskota.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averaweskota.org/ |
| 50 | `benefis.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.benefis.org/ |
| 51 | `blountmemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TN | http://www.blountmemorial.org/ |
| 52 | `brodstonehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.brodstonehospital.org/ |
| 53 | `brookingshealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | https://www.brookingshealth.org/ |
| 54 | `bvhpr.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | https://www.bvhpr.org/ |
| 55 | `capitalmedical.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | http://www.capitalmedical.com/ |
| 56 | `chicotmemorial.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AR | https://www.chicotmemorial.com/ |
| 57 | `childresshospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.childresshospital.com/ |
| 58 | `chippewavalleyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.chippewavalleyhospital.com/ |
| 59 | `cnhsa.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://www.cnhsa.com/ |
| 60 | `conehealth.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.conehealth.com/locations/moses-cone-hospital/ |
| 61 | `coopermc.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | http://www.coopermc.com/ |
| 62 | `cottagehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NH | https://www.cottagehospital.org/ |
| 63 | `creteareamedicalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.creteareamedicalcenter.com/ |
| 64 | `fcmh.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | NE | https://www.fcmh.com/ |
| 65 | `fcmh.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.fcmh.net/ |
| 66 | `floridahospitalmemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | http://www.floridahospitalmemorial.org/ |
| 67 | `forrestgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.forrestgeneral.com/ |
| 68 | `frhs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | https://www.frhs.org/ |
| 69 | `fwhuston.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.fwhuston.com/ |
| 70 | `gordonhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | http://www.gordonhospital.com/ |
| 71 | `gothenburghealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | https://www.gothenburghealth.org/ |
| 72 | `greenwichhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.greenwichhospital.org/ |
| 73 | `grmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NM | https://www.grmc.org/ |
| 74 | `hanoverhospitalks.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.hanoverhospitalks.org/ |
| 75 | `hardinmedicalcenter.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | TN | http://www.hardinmedicalcenter.org/ |
| 76 | `hennepinhealthcare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | https://www.hennepinhealthcare.org/clinic/hcmc/ |
| 77 | `hhsc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | HI | https://kauai.hhsc.org/ |
| 78 | `huhealthcare.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | DC | https://www.huhealthcare.com/ |
| 79 | `iberiamedicalcenter.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | LA | https://www.iberiamedicalcenter.com/ |
| 80 | `jeffersoncountyhospital.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.jeffersoncountyhospital.net/ |
| 81 | `k-d-h.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | http://www.k-d-h.com/ |
| 82 | `kchs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.kchs.org/ |
| 83 | `kearnycountyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.kearnycountyhospital.com/ |
| 84 | `lakeside-wh.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://lakeside-wh.com/ |
| 85 | `ljmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.ljmh.org/ |
| 86 | `lmhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.lmhospital.org/ |
| 87 | `magruderhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.magruderhospital.com/ |
| 88 | `manchestermemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KY | http://www.manchestermemorial.org/ |
| 89 | `mchswecare.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.mchswecare.com/ |
| 90 | `mdh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.mdh.org/ |
| 91 | `meadehospital.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.meadehospital.com/ |
| 92 | `mercycare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | https://www.mercycare.org/ |
| 93 | `mgmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | https://www.mgmc.org/ |
| 94 | `mmhok.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.mmhok.net/ |
| 95 | `morrishospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.morrishospital.org/ |
| 96 | `mplex.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | http://www.mplex.org/about-us/rollins-brook |
| 97 | `mrcohosp.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.mrcohosp.com/ |
| 98 | `mrmcfb.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.mrmcfb.org/ |
| 99 | `ms.us` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | http://www.msh.state.ms.us/tour/WMSH.htm |
| 100 | `murraymedical.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | http://www.murraymedical.org/ |
| 101 | `mvhospital-clinic.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.mvhospital-clinic.com/ |
| 102 | `mybreckhealth.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KY | https://www.mybreckhealth.org/ |
| 103 | `myomc.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | WI | https://www.myomc.org/ |
| 104 | `myrgh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NM | https://www.myrgh.org/ |
| 105 | `newbridgehealth.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NJ | https://www.newbridgehealth.org/ |
| 106 | `northoaks.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.northoaks.org/ |
| 107 | `okmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.okmh.org/ |
| 108 | `olmmed.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | https://www.olmmed.org/ |
| 109 | `opelousasgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.opelousasgeneral.com/ |
| 110 | `ozarksmedicalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MO | https://www.ozarksmedicalcenter.com/ |
| 111 | `parkridgehealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | http://www.parkridgehealth.org/ |
| 112 | `pattersonhc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://pattersonhc.org/ |
| 113 | `phcavera.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.phcavera.org/ |
| 114 | `pmhmedicalcenter.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | https://pmhmedicalcenter.com/ |
| 115 | `porterhospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CO | http://www.porterhospital.org/ |
| 116 | `presbypr.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | https://www.presbypr.com/ |
| 117 | `rlshospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VI | https://www.rlshospital.org/Home.aspx |
| 118 | `rmchospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.rmchospital.com/ |
| 119 | `rrmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VT | https://www.rrmc.org/ |
| 120 | `rushmemorial.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | http://www.rushmemorial.com/ |
| 121 | `satantahospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | http://www.satantahospital.org/ |
| 122 | `scbh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | http://www.scbh.org/ |
| 123 | `shawneemission.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | http://www.shawneemission.org/ |
| 124 | `somc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.somc.org/ |
| 125 | `staffordcountyhospital.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.staffordcountyhospital.com/ |
| 126 | `stamfordhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.stamfordhealth.org/ |
| 127 | `sthph.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | LA | https://www.sthph.com/ |
| 128 | `tcmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MO | https://www.tcmh.org/ |
| 129 | `tetonmedicalcenter.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.tetonmedicalcenter.net/ |
| 130 | `tfhd.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NV | https://tfhd.com/inclinehospital.asp |
| 131 | `thibodaux.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.thibodaux.com/ |
| 132 | `tiogahealth.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | https://www.tiogahealth.org/ |
| 133 | `umhtx.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.umhtx.org/ |
| 134 | `unitymedicalmanchester.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | TN | http://www.unitymedicalmanchester.com/ |
| 135 | `upstate.edu` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NY | https://www.upstate.edu/hospital/ |
| 136 | `virginiahospitalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VA | https://www.virginiahospitalcenter.com/ |
| 137 | `wallacethomson.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SC | https://www.wallacethomson.com/ |
| 138 | `warmemorialhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MI | https://www.warmemorialhospital.org/ |
| 139 | `washingtoncountyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.washingtoncountyhospital.com/ |
| 140 | `westerlyhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | RI | https://www.westerlyhospital.org/ |
| 141 | `westparkhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WY | https://www.westparkhospital.org/ |
| 142 | `westsuburbanmc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.westsuburbanmc.com/Home.aspx |
| 143 | `yakimamemorial.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | https://www.yakimamemorial.org/ |
| 144 | `ych.us` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://ych.us/ |
| 145 | `ynhh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.ynhh.org/ |
| 146 | `adcare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MA | https://adcare.com/ |
| 147 | `alexandriaer.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | LA | https://www.alexandriaer.com/ |
| 148 | `azspineandjoint.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | AZ | http://www.azspineandjoint.com/ |
| 149 | `communityhospitalokc.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | OK | https://communityhospitalokc.com/ |
| 150 | `dunessurgicalhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | SD | https://dunessurgicalhospital.com/ |
| 151 | `fairviewparkhospital.com` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | GA | http://www.fairviewparkhospital.com/ |
| 152 | `freseniuskidneycare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PR | https://www.freseniuskidneycare.com/ |
| 153 | `fshsanantonio.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://fshsanantonio.com/ |
| 154 | `hendersoncchospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TN | http://www.hendersoncchospital.com/ |
| 155 | `houstonphysicianshospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://houstonphysicianshospital.com/ |
| 156 | `kapiolani.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | HI | http://www.kapiolani.org/ |
| 157 | `mayhillhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.mayhillhospital.com/ |
| 158 | `odessaregionalmedicalcenter.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | http://www.odessaregionalmedicalcenter.com/ |
| 159 | `panolamed.com` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | MS | https://www.panolamed.com/ |
| 160 | `pmcindiana.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | IN | https://www.pmcindiana.com/ |
| 161 | `redmondregional.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | GA | http://www.redmondregional.com/ |
| 162 | `ricelandhealthcare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.ricelandhealthcare.com/locations/ |
| 163 | `sharonregional.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PA | https://www.sharonregional.com/ |
| 164 | `sireading.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PA | https://sireading.com/ |
| 165 | `straubhealth.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | HI | http://www.straubhealth.org/ |
| 166 | `tops-hospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.tops-hospital.com/ |
| 167 | `weisshospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | IL | https://www.weisshospital.com/ |
