# WAF-Protected Systems Manual Ingestion Queue

Generated: 2026-12-16T23:21:20.952Z

Total hospitals tagged `fetchStrategy: "waf_manual"`: **275** across **165** parent domains (`waf_403`: 249, `rate_limit_429`: 26).

These domains returned HTTP 403/429 or WAF bot-challenge pages (Cloudflare, Akamai, Imperva, PerimeterX, etc.). They are excluded from automated `linkErrors` alerts. See [`docs/access-resolution-guide.md`](access-resolution-guide.md) for full details on each sanctioned, non-bypassing resolution flag.

## Breakdown by Sanctioned Resolution Flag

| Solution Flag | Domains | Hospitals | Primary Action |
| --- | ---: | ---: | --- |
| `manual_system_ingest` | 34 | 141 | Browser download + `scripts/ingest-system-pdf.mjs` (propagates across multi-hospital system) |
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
| 2 | `phhealthcare.org` (7) | 7 | 7 | `manual_system_ingest` | waf_403 (7) | PA | https://www.phhealthcare.org/ |
| 3 | `promedica.org` (7) | 7 | 7 | `manual_system_ingest` | waf_403 (7) | MI, OH | https://www.promedica.org/defiance-regional-hospital/Pages/default.aspx |
| 4 | `forresthealth.org` (6) | 6 | 6 | `manual_system_ingest` | waf_403 (6) | MS | https://www.forresthealth.org/our-locations/marion-general-hospital/ |
| 5 | `valleyhealthlink.com` (6) | 6 | 6 | `manual_system_ingest` | waf_403 (6) | VA, WV | https://www.valleyhealthlink.com/warren-memorial-hospital/ |
| 6 | `integrishealth.org` (5) | 5 | 5 | `manual_system_ingest` | waf_403 (5) | OK | https://integrishealth.org/locations/hospital/integris-health-enid-hospital |
| 7 | `northside.com` (5) | 5 | 5 | `manual_system_ingest` | waf_403 (5) | GA | https://www.northside.com/ |
| 8 | `midmichigan.org` (5) | 5 | 4 | `manual_system_ingest` | waf_403 (5) | MI | https://www.midmichigan.org/gratiot |
| 9 | `hillcrest.com` (5) | 5 | 0 | `manual_system_ingest` | waf_403 (5) | OK | https://hillcrest.com/locations/hillcrest-hospital-claremore/ |
| 10 | `avera.org` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | IA, MN, SD | https://locations.avera.org/avera-merrill-pioneer-hospital |
| 11 | `browardhealth.org` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | FL | https://www.browardhealth.org/bhcs |
| 12 | `keepingyouwell.com` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | IL | http://www.keepingyouwell.com/abh/ |
| 13 | `mymichigan.org` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | MI | https://www.mymichigan.org/locations/profile/medical-center-saginaw/ |
| 14 | `bryanhealth.com` (4) | 4 | 3 | `manual_system_ingest` | waf_403 (4) | NE | https://www.bryanhealth.com/locations/profile/merrick-medical-center/ |
| 15 | `abrazohealth.com` (4) | 4 | 0 | `manual_system_ingest` | waf_403 (4) | AZ | https://www.abrazohealth.com/ |
| 16 | `lovelace.com` (4) | 4 | 0 | `manual_system_ingest` | waf_403 (4) | NM | http://www.lovelace.com/albuquerque-hospital/lovelace-medical-center |
| 17 | `bronsonhealth.com` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | MI | https://www.bronsonhealth.com/ |
| 18 | `northwell.edu` (3) | 3 | 3 | `manual_system_ingest` (+`state_registry`) | waf_403 (3) | NY | https://www.northwell.edu/locations/putnam-hospital |
| 19 | `stbernards.info` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | AR | https://www.stbernards.info/locations/profile/st-bernards-medical-center/ |
| 20 | `carondelet.org` (3) | 3 | 2 | `manual_system_ingest` | waf_403 (3) | AZ | https://www.carondelet.org/ |
| 21 | `thehospitalsofprovidence.com` (3) | 3 | 0 | `manual_system_ingest` | waf_403 (3) | TX | https://www.thehospitalsofprovidence.com/our-locations/east-campus |
| 22 | `capecodhealth.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MA | https://www.capecodhealth.org/hospitals-facilities/falmouth-hospital/ |
| 23 | `creekhealth.org` (2) | 2 | 2 | `polite_retry_429` | rate_limit_429 (2) | OK | https://www.creekhealth.org/ |
| 24 | `evergreenhealth.com` (2) | 2 | 2 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | WA | https://www.evergreenhealth.com/ |
| 25 | `firelands.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.firelands.com/ |
| 26 | `holzer.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.holzer.org/ |
| 27 | `integrisok.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OK | https://integrisok.com/edmond |
| 28 | `mhsystem.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.mhsystem.org/locations/hospital/marietta-memorial/ |
| 29 | `neshobageneral.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MS | https://www.neshobageneral.com/ |
| 30 | `prohealthcare.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | WI | http://www.prohealthcare.org/locations/locations-v2-detail/?id=1123 |
| 31 | `ridgeviewmedical.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MN | https://www.ridgeviewmedical.org/location/profile/ridgeview-le-sueur-medical-center-le-sueur/ |
| 32 | `sanlucaspr.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | PR | https://www.sanlucaspr.org/ |
| 33 | `smrmc.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MS | https://www.smrmc.com/ |
| 34 | `tidelandshealth.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | SC | https://www.tidelandshealth.org/locations/profile/?id=3 |
| 35 | `nacmedicalcenter.com` (2) | 2 | 1 | `manual_system_ingest` | waf_403 (2) | TX | https://www.nacmedicalcenter.com/ |
| 36 | `bullockcountyhospital.com` (2) | 2 | 0 | `polite_retry_429` | rate_limit_429 (2) | AL | https://www.bullockcountyhospital.com/ |
| 37 | `phghouston.com` (2) | 2 | 0 | `polite_retry_429` | rate_limit_429 (2) | MS | https://www.phghouston.com/ |
| 38 | `alwaysnhs.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.alwaysnhs.org/ |
| 39 | `armc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.armc.com/ |
| 40 | `auxiliomutuo.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | http://www.auxiliomutuo.com/ |
| 41 | `avera-holyfamily.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | http://www.avera-holyfamily.org/ |
| 42 | `averamckennan.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averamckennan.org/ |
| 43 | `averamilbank.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averamilbank.org/ |
| 44 | `averaqueenofpeace.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averaqueenofpeace.org/ |
| 45 | `averasacredheart.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averasacredheart.com/ |
| 46 | `averastbenedict.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averastbenedict.org/ |
| 47 | `averaweskota.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averaweskota.org/ |
| 48 | `benefis.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.benefis.org/ |
| 49 | `blountmemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TN | http://www.blountmemorial.org/ |
| 50 | `brodstonehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.brodstonehospital.org/ |
| 51 | `brookingshealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | https://www.brookingshealth.org/ |
| 52 | `bvhpr.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | https://www.bvhpr.org/ |
| 53 | `capitalmedical.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | http://www.capitalmedical.com/ |
| 54 | `chicotmemorial.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AR | https://www.chicotmemorial.com/ |
| 55 | `childresshospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.childresshospital.com/ |
| 56 | `chippewavalleyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.chippewavalleyhospital.com/ |
| 57 | `cnhsa.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://www.cnhsa.com/ |
| 58 | `conehealth.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.conehealth.com/locations/moses-cone-hospital/ |
| 59 | `coopermc.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | http://www.coopermc.com/ |
| 60 | `cottagehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NH | https://www.cottagehospital.org/ |
| 61 | `creteareamedicalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.creteareamedicalcenter.com/ |
| 62 | `fcmh.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | NE | https://www.fcmh.com/ |
| 63 | `fcmh.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.fcmh.net/ |
| 64 | `floridahospitalmemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | http://www.floridahospitalmemorial.org/ |
| 65 | `forrestgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.forrestgeneral.com/ |
| 66 | `frhs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | https://www.frhs.org/ |
| 67 | `fwhuston.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.fwhuston.com/ |
| 68 | `gordonhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | http://www.gordonhospital.com/ |
| 69 | `gothenburghealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | https://www.gothenburghealth.org/ |
| 70 | `greenwichhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.greenwichhospital.org/ |
| 71 | `grmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NM | https://www.grmc.org/ |
| 72 | `hanoverhospitalks.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.hanoverhospitalks.org/ |
| 73 | `hardinmedicalcenter.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | TN | http://www.hardinmedicalcenter.org/ |
| 74 | `hennepinhealthcare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | https://www.hennepinhealthcare.org/clinic/hcmc/ |
| 75 | `hhsc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | HI | https://kauai.hhsc.org/ |
| 76 | `huhealthcare.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | DC | https://www.huhealthcare.com/ |
| 77 | `iberiamedicalcenter.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | LA | https://www.iberiamedicalcenter.com/ |
| 78 | `jeffersoncountyhospital.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.jeffersoncountyhospital.net/ |
| 79 | `k-d-h.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | http://www.k-d-h.com/ |
| 80 | `kchs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.kchs.org/ |
| 81 | `kearnycountyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.kearnycountyhospital.com/ |
| 82 | `lakeside-wh.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://lakeside-wh.com/ |
| 83 | `ljmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.ljmh.org/ |
| 84 | `lmhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.lmhospital.org/ |
| 85 | `magruderhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.magruderhospital.com/ |
| 86 | `manchestermemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KY | http://www.manchestermemorial.org/ |
| 87 | `mchswecare.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.mchswecare.com/ |
| 88 | `mdh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.mdh.org/ |
| 89 | `meadehospital.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.meadehospital.com/ |
| 90 | `mercycare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | https://www.mercycare.org/ |
| 91 | `mgmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | https://www.mgmc.org/ |
| 92 | `mmhok.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.mmhok.net/ |
| 93 | `morrishospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.morrishospital.org/ |
| 94 | `mplex.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | http://www.mplex.org/about-us/rollins-brook |
| 95 | `mrcohosp.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.mrcohosp.com/ |
| 96 | `mrmcfb.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.mrmcfb.org/ |
| 97 | `ms.us` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | http://www.msh.state.ms.us/tour/WMSH.htm |
| 98 | `murraymedical.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | http://www.murraymedical.org/ |
| 99 | `mvhospital-clinic.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.mvhospital-clinic.com/ |
| 100 | `mybreckhealth.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KY | https://www.mybreckhealth.org/ |
| 101 | `myomc.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | WI | https://www.myomc.org/ |
| 102 | `myrgh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NM | https://www.myrgh.org/ |
| 103 | `newbridgehealth.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NJ | https://www.newbridgehealth.org/ |
| 104 | `northoaks.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.northoaks.org/ |
| 105 | `okmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.okmh.org/ |
| 106 | `olmmed.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | https://www.olmmed.org/ |
| 107 | `opelousasgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.opelousasgeneral.com/ |
| 108 | `ozarksmedicalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MO | https://www.ozarksmedicalcenter.com/ |
| 109 | `parkridgehealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | http://www.parkridgehealth.org/ |
| 110 | `pattersonhc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://pattersonhc.org/ |
| 111 | `phcavera.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.phcavera.org/ |
| 112 | `pmhmedicalcenter.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | https://pmhmedicalcenter.com/ |
| 113 | `porterhospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CO | http://www.porterhospital.org/ |
| 114 | `presbypr.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | https://www.presbypr.com/ |
| 115 | `rlshospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VI | https://www.rlshospital.org/Home.aspx |
| 116 | `rmchospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.rmchospital.com/ |
| 117 | `rrmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VT | https://www.rrmc.org/ |
| 118 | `rushmemorial.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | http://www.rushmemorial.com/ |
| 119 | `satantahospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | http://www.satantahospital.org/ |
| 120 | `scbh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | http://www.scbh.org/ |
| 121 | `shawneemission.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | http://www.shawneemission.org/ |
| 122 | `somc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.somc.org/ |
| 123 | `staffordcountyhospital.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.staffordcountyhospital.com/ |
| 124 | `stamfordhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.stamfordhealth.org/ |
| 125 | `sthph.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | LA | https://www.sthph.com/ |
| 126 | `tcmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MO | https://www.tcmh.org/ |
| 127 | `tetonmedicalcenter.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.tetonmedicalcenter.net/ |
| 128 | `tfhd.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NV | https://tfhd.com/inclinehospital.asp |
| 129 | `thibodaux.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.thibodaux.com/ |
| 130 | `tiogahealth.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | https://www.tiogahealth.org/ |
| 131 | `umhtx.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.umhtx.org/ |
| 132 | `unitymedicalmanchester.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | TN | http://www.unitymedicalmanchester.com/ |
| 133 | `upstate.edu` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NY | https://www.upstate.edu/hospital/ |
| 134 | `virginiahospitalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VA | https://www.virginiahospitalcenter.com/ |
| 135 | `wallacethomson.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SC | https://www.wallacethomson.com/ |
| 136 | `warmemorialhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MI | https://www.warmemorialhospital.org/ |
| 137 | `washingtoncountyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.washingtoncountyhospital.com/ |
| 138 | `westerlyhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | RI | https://www.westerlyhospital.org/ |
| 139 | `westparkhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WY | https://www.westparkhospital.org/ |
| 140 | `westsuburbanmc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.westsuburbanmc.com/Home.aspx |
| 141 | `yakimamemorial.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | https://www.yakimamemorial.org/ |
| 142 | `ych.us` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://ych.us/ |
| 143 | `ynhh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.ynhh.org/ |
| 144 | `adcare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MA | https://adcare.com/ |
| 145 | `alexandriaer.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | LA | https://www.alexandriaer.com/ |
| 146 | `azspineandjoint.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | AZ | http://www.azspineandjoint.com/ |
| 147 | `communityhospitalokc.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | OK | https://communityhospitalokc.com/ |
| 148 | `dunessurgicalhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | SD | https://dunessurgicalhospital.com/ |
| 149 | `fairviewparkhospital.com` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | GA | http://www.fairviewparkhospital.com/ |
| 150 | `freseniuskidneycare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PR | https://www.freseniuskidneycare.com/ |
| 151 | `fshsanantonio.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://fshsanantonio.com/ |
| 152 | `hendersoncchospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TN | http://www.hendersoncchospital.com/ |
| 153 | `houstonphysicianshospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://houstonphysicianshospital.com/ |
| 154 | `kapiolani.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | HI | http://www.kapiolani.org/ |
| 155 | `mayhillhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.mayhillhospital.com/ |
| 156 | `odessaregionalmedicalcenter.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | http://www.odessaregionalmedicalcenter.com/ |
| 157 | `panolamed.com` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | MS | https://www.panolamed.com/ |
| 158 | `pmcindiana.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | IN | https://www.pmcindiana.com/ |
| 159 | `redmondregional.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | GA | http://www.redmondregional.com/ |
| 160 | `ricelandhealthcare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.ricelandhealthcare.com/locations/ |
| 161 | `sharonregional.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PA | https://www.sharonregional.com/ |
| 162 | `sireading.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PA | https://sireading.com/ |
| 163 | `straubhealth.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | HI | http://www.straubhealth.org/ |
| 164 | `tops-hospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.tops-hospital.com/ |
| 165 | `weisshospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | IL | https://www.weisshospital.com/ |
