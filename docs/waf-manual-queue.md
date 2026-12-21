# WAF-Protected Systems Manual Ingestion Queue

Generated: 2026-12-17T03:37:14.864Z

Total hospitals tagged `fetchStrategy: "waf_manual"`: **229** across **131** parent domains (`waf_403`: 196, `rate_limit_429`: 33).

These domains returned HTTP 403/429 or WAF bot-challenge pages (Cloudflare, Akamai, Imperva, PerimeterX, etc.). They are excluded from automated `linkErrors` alerts. See [`docs/access-resolution-guide.md`](access-resolution-guide.md) for full details on each sanctioned, non-bypassing resolution flag.

## Breakdown by Sanctioned Resolution Flag

| Solution Flag | Domains | Hospitals | Primary Action |
| --- | ---: | ---: | --- |
| `manual_system_ingest` | 25 | 119 | Browser download + `scripts/ingest-system-pdf.mjs` (propagates across multi-hospital system) |
| `state_registry` | 3 | 3 | Fetch official filed FAP from state government registry (`CA/CO/MD/NJ/NY/OR/WA`) |
| `polite_retry_429` | 29 | 33 | Compliant `Retry-After` + `--only-429 --host-delay 1500` pacing |
| `manual_single_ingest` | 74 | 74 | Manual browser download + `scripts/ingest-system-pdf.mjs` or direct outreach |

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
| 11 | `hhsc.org` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | HI | https://www.hhsc.org/regions-and-facilities/west-hawaii-region/ |
| 12 | `keepingyouwell.com` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | IL | http://www.keepingyouwell.com/abh/ |
| 13 | `mymichigan.org` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | MI | https://www.mymichigan.org/locations/profile/medical-center-saginaw/ |
| 14 | `abrazohealth.com` (4) | 4 | 0 | `manual_system_ingest` | waf_403 (4) | AZ | https://www.abrazohealth.com/ |
| 15 | `lovelace.com` (4) | 4 | 0 | `manual_system_ingest` | waf_403 (4) | NM | http://www.lovelace.com/albuquerque-hospital/lovelace-medical-center |
| 16 | `bronsonhealth.com` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | MI | https://www.bronsonhealth.com/ |
| 17 | `carondelet.org` (3) | 3 | 2 | `manual_system_ingest` | waf_403 (3) | AZ | https://www.carondelet.org/ |
| 18 | `thehospitalsofprovidence.com` (3) | 3 | 0 | `manual_system_ingest` | waf_403 (3) | TX | https://www.thehospitalsofprovidence.com/our-locations/east-campus |
| 19 | `creekhealth.org` (2) | 2 | 2 | `polite_retry_429` | rate_limit_429 (2) | OK | https://www.creekhealth.org/ |
| 20 | `firelands.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.firelands.com/ |
| 21 | `integrisok.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OK | https://integrisok.com/edmond |
| 22 | `mhsystem.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.mhsystem.org/locations/hospital/marietta-memorial/ |
| 23 | `neshobageneral.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MS | https://www.neshobageneral.com/ |
| 24 | `sanlucaspr.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | PR | https://www.sanlucaspr.org/ |
| 25 | `smrmc.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MS | https://www.smrmc.com/ |
| 26 | `nacmedicalcenter.com` (2) | 2 | 1 | `manual_system_ingest` | waf_403 (2) | TX | https://www.nacmedicalcenter.com/ |
| 27 | `baptistemergencyhospital.com` (2) | 2 | 0 | `polite_retry_429` | rate_limit_429 (2) | TX | http://www.baptistemergencyhospital.com/ |
| 28 | `bullockcountyhospital.com` (2) | 2 | 0 | `polite_retry_429` | rate_limit_429 (2) | AL | https://www.bullockcountyhospital.com/ |
| 29 | `phghouston.com` (2) | 2 | 0 | `polite_retry_429` | rate_limit_429 (2) | MS | https://www.phghouston.com/ |
| 30 | `alwaysnhs.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.alwaysnhs.org/ |
| 31 | `auxiliomutuo.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | http://www.auxiliomutuo.com/ |
| 32 | `brodstonehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.brodstonehospital.org/ |
| 33 | `brookingshealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | https://www.brookingshealth.org/ |
| 34 | `bvhpr.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | https://www.bvhpr.org/ |
| 35 | `ccghospital.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.ccghospital.com/ |
| 36 | `chicotmemorial.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AR | https://www.chicotmemorial.com/ |
| 37 | `childresshospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.childresshospital.com/ |
| 38 | `chippewavalleyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.chippewavalleyhospital.com/ |
| 39 | `cnhsa.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://www.cnhsa.com/ |
| 40 | `coopermc.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | http://www.coopermc.com/ |
| 41 | `cottagehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NH | https://www.cottagehospital.org/ |
| 42 | `fcmh.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | NE | https://www.fcmh.com/ |
| 43 | `fcmh.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.fcmh.net/ |
| 44 | `floridahospitalmemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | http://www.floridahospitalmemorial.org/ |
| 45 | `forrestgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.forrestgeneral.com/ |
| 46 | `fwhuston.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.fwhuston.com/ |
| 47 | `gordonhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | http://www.gordonhospital.com/ |
| 48 | `gothenburghealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | https://www.gothenburghealth.org/ |
| 49 | `grahamrmc.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | TX | https://www.grahamrmc.com/ |
| 50 | `greenwichhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.greenwichhospital.org/ |
| 51 | `grmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NM | https://www.grmc.org/ |
| 52 | `hanoverhospitalks.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.hanoverhospitalks.org/ |
| 53 | `hardinmedicalcenter.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | TN | http://www.hardinmedicalcenter.org/ |
| 54 | `hennepinhealthcare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | https://www.hennepinhealthcare.org/clinic/hcmc/ |
| 55 | `iberiamedicalcenter.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | LA | https://www.iberiamedicalcenter.com/ |
| 56 | `jeffersoncountyhospital.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.jeffersoncountyhospital.net/ |
| 57 | `k-d-h.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | http://www.k-d-h.com/ |
| 58 | `kchs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.kchs.org/ |
| 59 | `kearnycountyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.kearnycountyhospital.com/ |
| 60 | `lakeside-wh.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://lakeside-wh.com/ |
| 61 | `lmhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.lmhospital.org/ |
| 62 | `manchestermemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KY | http://www.manchestermemorial.org/ |
| 63 | `mchd.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://mchd.net/about/ |
| 64 | `mchswecare.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.mchswecare.com/ |
| 65 | `mdh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.mdh.org/ |
| 66 | `meadehospital.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.meadehospital.com/ |
| 67 | `mmhok.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.mmhok.net/ |
| 68 | `morrishospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.morrishospital.org/ |
| 69 | `mplex.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | http://www.mplex.org/about-us/rollins-brook |
| 70 | `mrcohosp.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.mrcohosp.com/ |
| 71 | `ms.us` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | http://www.msh.state.ms.us/tour/WMSH.htm |
| 72 | `murraymedical.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | http://www.murraymedical.org/ |
| 73 | `mybreckhealth.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KY | https://www.mybreckhealth.org/ |
| 74 | `myrgh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NM | https://www.myrgh.org/ |
| 75 | `newbridgehealth.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NJ | https://www.newbridgehealth.org/ |
| 76 | `northoaks.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.northoaks.org/ |
| 77 | `northvalleyhealth.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | MN | https://www.northvalleyhealth.org/ |
| 78 | `okmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.okmh.org/ |
| 79 | `olmmed.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | https://www.olmmed.org/ |
| 80 | `opelousasgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.opelousasgeneral.com/ |
| 81 | `parkridgehealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | http://www.parkridgehealth.org/ |
| 82 | `pattersonhc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://pattersonhc.org/ |
| 83 | `pershinghospital.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | NV | https://www.pershinghospital.org/ |
| 84 | `porterhospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CO | http://www.porterhospital.org/ |
| 85 | `presbypr.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | https://www.presbypr.com/ |
| 86 | `rlshospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VI | https://www.rlshospital.org/Home.aspx |
| 87 | `rmchospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.rmchospital.com/ |
| 88 | `rushmemorial.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | http://www.rushmemorial.com/ |
| 89 | `satantahospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | http://www.satantahospital.org/ |
| 90 | `shawneemission.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | http://www.shawneemission.org/ |
| 91 | `staffordcountyhospital.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.staffordcountyhospital.com/ |
| 92 | `stamfordhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.stamfordhealth.org/ |
| 93 | `sthph.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | LA | https://www.sthph.com/ |
| 94 | `tcmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MO | https://www.tcmh.org/ |
| 95 | `thibodaux.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.thibodaux.com/ |
| 96 | `tiogahealth.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | https://www.tiogahealth.org/ |
| 97 | `umhtx.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.umhtx.org/ |
| 98 | `umich.edu` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MI | https://www.med.umich.edu/ |
| 99 | `unitymedicalmanchester.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | TN | http://www.unitymedicalmanchester.com/ |
| 100 | `upstate.edu` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NY | https://www.upstate.edu/hospital/ |
| 101 | `wallacethomson.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SC | https://www.wallacethomson.com/ |
| 102 | `warmemorialhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MI | https://www.warmemorialhospital.org/ |
| 103 | `washingtoncountyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.washingtoncountyhospital.com/ |
| 104 | `westerlyhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | RI | https://www.westerlyhospital.org/ |
| 105 | `westparkhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WY | https://www.westparkhospital.org/ |
| 106 | `westsuburbanmc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.westsuburbanmc.com/Home.aspx |
| 107 | `ych.us` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://ych.us/ |
| 108 | `ynhh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.ynhh.org/ |
| 109 | `adcare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MA | https://adcare.com/ |
| 110 | `alexandriaer.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | LA | https://www.alexandriaer.com/ |
| 111 | `communityhospitalokc.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | OK | https://communityhospitalokc.com/ |
| 112 | `dunessurgicalhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | SD | https://dunessurgicalhospital.com/ |
| 113 | `fairviewparkhospital.com` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | GA | http://www.fairviewparkhospital.com/ |
| 114 | `freseniuskidneycare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PR | https://www.freseniuskidneycare.com/ |
| 115 | `fshsanantonio.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://fshsanantonio.com/ |
| 116 | `hendersoncchospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TN | http://www.hendersoncchospital.com/ |
| 117 | `houstonphysicianshospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://houstonphysicianshospital.com/ |
| 118 | `kapiolani.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | HI | http://www.kapiolani.org/ |
| 119 | `mayhillhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.mayhillhospital.com/ |
| 120 | `odessaregionalmedicalcenter.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | http://www.odessaregionalmedicalcenter.com/ |
| 121 | `panolamed.com` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | MS | https://www.panolamed.com/ |
| 122 | `pmcindiana.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | IN | https://www.pmcindiana.com/ |
| 123 | `redmondregional.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | GA | http://www.redmondregional.com/ |
| 124 | `ricelandhealthcare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.ricelandhealthcare.com/locations/ |
| 125 | `sharonregional.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PA | https://www.sharonregional.com/ |
| 126 | `sireading.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PA | https://sireading.com/ |
| 127 | `straubhealth.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | HI | http://www.straubhealth.org/ |
| 128 | `tops-hospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.tops-hospital.com/ |
| 129 | `wabashvalleyhealthcenter.org` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | PA | https://www.wabashvalleyhealthcenter.org/ |
| 130 | `weisshospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | IL | https://www.weisshospital.com/ |
| 131 | `wilmamed.com` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | PR | https://www.wilmamed.com/ |
