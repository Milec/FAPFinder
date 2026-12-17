# WAF-Protected Systems Manual Ingestion Queue

Generated: 2026-12-17T01:12:16.266Z

Total hospitals tagged `fetchStrategy: "waf_manual"`: **245** across **141** parent domains (`waf_403`: 220, `rate_limit_429`: 25).

These domains returned HTTP 403/429 or WAF bot-challenge pages (Cloudflare, Akamai, Imperva, PerimeterX, etc.). They are excluded from automated `linkErrors` alerts. See [`docs/access-resolution-guide.md`](access-resolution-guide.md) for full details on each sanctioned, non-bypassing resolution flag.

## Breakdown by Sanctioned Resolution Flag

| Solution Flag | Domains | Hospitals | Primary Action |
| --- | ---: | ---: | --- |
| `manual_system_ingest` | 30 | 131 | Browser download + `scripts/ingest-system-pdf.mjs` (propagates across multi-hospital system) |
| `state_registry` | 4 | 4 | Fetch official filed FAP from state government registry (`CA/CO/MD/NJ/NY/OR/WA`) |
| `polite_retry_429` | 22 | 25 | Compliant `Retry-After` + `--only-429 --host-delay 1500` pacing |
| `manual_single_ingest` | 85 | 85 | Manual browser download + `scripts/ingest-system-pdf.mjs` or direct outreach |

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
| 10 | `browardhealth.org` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | FL | https://www.browardhealth.org/bhcs |
| 11 | `keepingyouwell.com` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | IL | http://www.keepingyouwell.com/abh/ |
| 12 | `mymichigan.org` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | MI | https://www.mymichigan.org/locations/profile/medical-center-saginaw/ |
| 13 | `bryanhealth.com` (4) | 4 | 3 | `manual_system_ingest` | waf_403 (4) | NE | https://www.bryanhealth.com/locations/profile/merrick-medical-center/ |
| 14 | `abrazohealth.com` (4) | 4 | 0 | `manual_system_ingest` | waf_403 (4) | AZ | https://www.abrazohealth.com/ |
| 15 | `lovelace.com` (4) | 4 | 0 | `manual_system_ingest` | waf_403 (4) | NM | http://www.lovelace.com/albuquerque-hospital/lovelace-medical-center |
| 16 | `bronsonhealth.com` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | MI | https://www.bronsonhealth.com/ |
| 17 | `northwell.edu` (3) | 3 | 3 | `manual_system_ingest` (+`state_registry`) | waf_403 (3) | NY | https://www.northwell.edu/locations/putnam-hospital |
| 18 | `stbernards.info` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | AR | https://www.stbernards.info/locations/profile/st-bernards-medical-center/ |
| 19 | `carondelet.org` (3) | 3 | 2 | `manual_system_ingest` | waf_403 (3) | AZ | https://www.carondelet.org/ |
| 20 | `thehospitalsofprovidence.com` (3) | 3 | 0 | `manual_system_ingest` | waf_403 (3) | TX | https://www.thehospitalsofprovidence.com/our-locations/east-campus |
| 21 | `creekhealth.org` (2) | 2 | 2 | `polite_retry_429` | rate_limit_429 (2) | OK | https://www.creekhealth.org/ |
| 22 | `evergreenhealth.com` (2) | 2 | 2 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | WA | https://www.evergreenhealth.com/ |
| 23 | `firelands.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.firelands.com/ |
| 24 | `integrisok.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OK | https://integrisok.com/edmond |
| 25 | `mhsystem.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.mhsystem.org/locations/hospital/marietta-memorial/ |
| 26 | `neshobageneral.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MS | https://www.neshobageneral.com/ |
| 27 | `ridgeviewmedical.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MN | https://www.ridgeviewmedical.org/location/profile/ridgeview-le-sueur-medical-center-le-sueur/ |
| 28 | `sanlucaspr.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | PR | https://www.sanlucaspr.org/ |
| 29 | `smrmc.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MS | https://www.smrmc.com/ |
| 30 | `tidelandshealth.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | SC | https://www.tidelandshealth.org/locations/profile/?id=3 |
| 31 | `nacmedicalcenter.com` (2) | 2 | 1 | `manual_system_ingest` | waf_403 (2) | TX | https://www.nacmedicalcenter.com/ |
| 32 | `bullockcountyhospital.com` (2) | 2 | 0 | `polite_retry_429` | rate_limit_429 (2) | AL | https://www.bullockcountyhospital.com/ |
| 33 | `phghouston.com` (2) | 2 | 0 | `polite_retry_429` | rate_limit_429 (2) | MS | https://www.phghouston.com/ |
| 34 | `alwaysnhs.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.alwaysnhs.org/ |
| 35 | `armc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.armc.com/ |
| 36 | `auxiliomutuo.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | http://www.auxiliomutuo.com/ |
| 37 | `avera-holyfamily.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | http://www.avera-holyfamily.org/ |
| 38 | `averaqueenofpeace.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averaqueenofpeace.org/ |
| 39 | `averasacredheart.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averasacredheart.com/ |
| 40 | `benefis.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.benefis.org/ |
| 41 | `brodstonehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.brodstonehospital.org/ |
| 42 | `brookingshealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | https://www.brookingshealth.org/ |
| 43 | `bvhpr.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | https://www.bvhpr.org/ |
| 44 | `chicotmemorial.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AR | https://www.chicotmemorial.com/ |
| 45 | `childresshospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.childresshospital.com/ |
| 46 | `chippewavalleyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.chippewavalleyhospital.com/ |
| 47 | `cnhsa.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://www.cnhsa.com/ |
| 48 | `conehealth.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.conehealth.com/locations/moses-cone-hospital/ |
| 49 | `coopermc.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | http://www.coopermc.com/ |
| 50 | `cottagehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NH | https://www.cottagehospital.org/ |
| 51 | `fcmh.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | NE | https://www.fcmh.com/ |
| 52 | `fcmh.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.fcmh.net/ |
| 53 | `floridahospitalmemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | http://www.floridahospitalmemorial.org/ |
| 54 | `forrestgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.forrestgeneral.com/ |
| 55 | `fwhuston.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.fwhuston.com/ |
| 56 | `gordonhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | http://www.gordonhospital.com/ |
| 57 | `gothenburghealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | https://www.gothenburghealth.org/ |
| 58 | `greenwichhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.greenwichhospital.org/ |
| 59 | `grmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NM | https://www.grmc.org/ |
| 60 | `hanoverhospitalks.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.hanoverhospitalks.org/ |
| 61 | `hardinmedicalcenter.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | TN | http://www.hardinmedicalcenter.org/ |
| 62 | `hennepinhealthcare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | https://www.hennepinhealthcare.org/clinic/hcmc/ |
| 63 | `hhsc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | HI | https://kauai.hhsc.org/ |
| 64 | `iberiamedicalcenter.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | LA | https://www.iberiamedicalcenter.com/ |
| 65 | `jeffersoncountyhospital.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.jeffersoncountyhospital.net/ |
| 66 | `k-d-h.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | http://www.k-d-h.com/ |
| 67 | `kchs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.kchs.org/ |
| 68 | `kearnycountyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.kearnycountyhospital.com/ |
| 69 | `lakeside-wh.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://lakeside-wh.com/ |
| 70 | `lmhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.lmhospital.org/ |
| 71 | `magruderhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.magruderhospital.com/ |
| 72 | `manchestermemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KY | http://www.manchestermemorial.org/ |
| 73 | `mchswecare.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.mchswecare.com/ |
| 74 | `mdh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.mdh.org/ |
| 75 | `meadehospital.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.meadehospital.com/ |
| 76 | `mgmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | https://www.mgmc.org/ |
| 77 | `mmhok.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.mmhok.net/ |
| 78 | `morrishospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.morrishospital.org/ |
| 79 | `mplex.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | http://www.mplex.org/about-us/rollins-brook |
| 80 | `mrcohosp.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.mrcohosp.com/ |
| 81 | `ms.us` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | http://www.msh.state.ms.us/tour/WMSH.htm |
| 82 | `murraymedical.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | http://www.murraymedical.org/ |
| 83 | `mvhospital-clinic.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.mvhospital-clinic.com/ |
| 84 | `mybreckhealth.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KY | https://www.mybreckhealth.org/ |
| 85 | `myrgh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NM | https://www.myrgh.org/ |
| 86 | `newbridgehealth.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NJ | https://www.newbridgehealth.org/ |
| 87 | `northoaks.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.northoaks.org/ |
| 88 | `okmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.okmh.org/ |
| 89 | `olmmed.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | https://www.olmmed.org/ |
| 90 | `opelousasgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.opelousasgeneral.com/ |
| 91 | `parkridgehealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | http://www.parkridgehealth.org/ |
| 92 | `pattersonhc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://pattersonhc.org/ |
| 93 | `porterhospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CO | http://www.porterhospital.org/ |
| 94 | `presbypr.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | https://www.presbypr.com/ |
| 95 | `rlshospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VI | https://www.rlshospital.org/Home.aspx |
| 96 | `rmchospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.rmchospital.com/ |
| 97 | `rushmemorial.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | http://www.rushmemorial.com/ |
| 98 | `satantahospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | http://www.satantahospital.org/ |
| 99 | `shawneemission.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | http://www.shawneemission.org/ |
| 100 | `somc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.somc.org/ |
| 101 | `staffordcountyhospital.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.staffordcountyhospital.com/ |
| 102 | `stamfordhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.stamfordhealth.org/ |
| 103 | `sthph.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | LA | https://www.sthph.com/ |
| 104 | `tcmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MO | https://www.tcmh.org/ |
| 105 | `thibodaux.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.thibodaux.com/ |
| 106 | `tiogahealth.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | https://www.tiogahealth.org/ |
| 107 | `umhtx.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.umhtx.org/ |
| 108 | `unitymedicalmanchester.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | TN | http://www.unitymedicalmanchester.com/ |
| 109 | `upstate.edu` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NY | https://www.upstate.edu/hospital/ |
| 110 | `virginiahospitalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VA | https://www.virginiahospitalcenter.com/ |
| 111 | `wallacethomson.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SC | https://www.wallacethomson.com/ |
| 112 | `warmemorialhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MI | https://www.warmemorialhospital.org/ |
| 113 | `washingtoncountyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.washingtoncountyhospital.com/ |
| 114 | `westerlyhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | RI | https://www.westerlyhospital.org/ |
| 115 | `westparkhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WY | https://www.westparkhospital.org/ |
| 116 | `westsuburbanmc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.westsuburbanmc.com/Home.aspx |
| 117 | `yakimamemorial.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | https://www.yakimamemorial.org/ |
| 118 | `ych.us` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://ych.us/ |
| 119 | `ynhh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.ynhh.org/ |
| 120 | `adcare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MA | https://adcare.com/ |
| 121 | `alexandriaer.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | LA | https://www.alexandriaer.com/ |
| 122 | `azspineandjoint.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | AZ | http://www.azspineandjoint.com/ |
| 123 | `communityhospitalokc.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | OK | https://communityhospitalokc.com/ |
| 124 | `dunessurgicalhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | SD | https://dunessurgicalhospital.com/ |
| 125 | `fairviewparkhospital.com` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | GA | http://www.fairviewparkhospital.com/ |
| 126 | `freseniuskidneycare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PR | https://www.freseniuskidneycare.com/ |
| 127 | `fshsanantonio.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://fshsanantonio.com/ |
| 128 | `hendersoncchospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TN | http://www.hendersoncchospital.com/ |
| 129 | `houstonphysicianshospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://houstonphysicianshospital.com/ |
| 130 | `kapiolani.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | HI | http://www.kapiolani.org/ |
| 131 | `mayhillhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.mayhillhospital.com/ |
| 132 | `odessaregionalmedicalcenter.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | http://www.odessaregionalmedicalcenter.com/ |
| 133 | `panolamed.com` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | MS | https://www.panolamed.com/ |
| 134 | `pmcindiana.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | IN | https://www.pmcindiana.com/ |
| 135 | `redmondregional.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | GA | http://www.redmondregional.com/ |
| 136 | `ricelandhealthcare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.ricelandhealthcare.com/locations/ |
| 137 | `sharonregional.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PA | https://www.sharonregional.com/ |
| 138 | `sireading.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PA | https://sireading.com/ |
| 139 | `straubhealth.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | HI | http://www.straubhealth.org/ |
| 140 | `tops-hospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.tops-hospital.com/ |
| 141 | `weisshospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | IL | https://www.weisshospital.com/ |
