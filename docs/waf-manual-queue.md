# WAF-Protected Systems Manual Ingestion Queue

Generated: 2026-12-16T06:19:14.545Z

Total hospitals tagged `fetchStrategy: "waf_manual"`: **493** across **325** parent domains (`waf_403`: 466, `rate_limit_429`: 27).

These domains returned HTTP 403/429 or WAF bot-challenge pages (Cloudflare, Akamai, Imperva, PerimeterX, etc.). They are excluded from automated `linkErrors` alerts. See [`docs/access-resolution-guide.md`](access-resolution-guide.md) for full details on each sanctioned, non-bypassing resolution flag.

## Breakdown by Sanctioned Resolution Flag

| Solution Flag | Domains | Hospitals | Primary Action |
| --- | ---: | ---: | --- |
| `manual_system_ingest` | 43 | 208 | Browser download + `scripts/ingest-system-pdf.mjs` (propagates across multi-hospital system) |
| `state_registry` | 8 | 8 | Fetch official filed FAP from state government registry (`CA/CO/MD/NJ/NY/OR/WA`) |
| `polite_retry_429` | 24 | 27 | Compliant `Retry-After` + `--only-429 --host-delay 1500` pacing |
| `manual_single_ingest` | 250 | 250 | Manual browser download + `scripts/ingest-system-pdf.mjs` or direct outreach |

```bash
node scripts/ingest-system-pdf.mjs --domain <domain> --file ./downloads/<file>.pdf --source-url "https://..." --type fap
```

## Domain Queue (Flagged by Solution)

| Rank | Parent Domain | Hospitals | Non-Profit | Solution Flag | Access Note(s) | States | Sample Website |
| ---: | --- | ---: | ---: | --- | --- | --- | --- |
| 1 | `adventhealth.com` (26) | 26 | 22 | `manual_system_ingest` (+`state_registry`) | waf_403 (26) | CO, FL, KS, NC, TX | https://www.adventhealth.com/hospital/adventhealth-dade-city |
| 2 | `avera.org` (20) | 20 | 19 | `manual_system_ingest` | waf_403 (20) | IA, MN, NE, SD | https://locations.avera.org/avera-merrill-pioneer-hospital |
| 3 | `northwell.edu` (14) | 14 | 14 | `manual_system_ingest` (+`state_registry`) | waf_403 (14) | NY | https://www.northwell.edu/find-care/locations/southside-hospital |
| 4 | `peacehealth.org` (9) | 9 | 9 | `manual_system_ingest` (+`state_registry`) | waf_403 (9) | AK, OR, WA | https://www.peacehealth.org/ |
| 5 | `centracare.com` (8) | 8 | 8 | `manual_system_ingest` | waf_403 (8) | MN | https://www.centracare.com/locations/long-prairie/ |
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
| 39 | `selectspecialtyhospitals.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | AZ, OH | https://warren.selectspecialtyhospitals.com/ |
| 40 | `smrmc.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MS | https://www.smrmc.com/ |
| 41 | `tidelandshealth.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | SC | https://www.tidelandshealth.org/locations/profile/?id=3 |
| 42 | `nacmedicalcenter.com` (2) | 2 | 1 | `manual_system_ingest` | waf_403 (2) | TX | https://www.nacmedicalcenter.com/ |
| 43 | `pihhealth.org` (2) | 2 | 1 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | CA | https://www.pihhealth.org/ |
| 44 | `bullockcountyhospital.com` (2) | 2 | 0 | `polite_retry_429` | rate_limit_429 (2) | AL | https://www.bullockcountyhospital.com/ |
| 45 | `cancercenter.com` (2) | 2 | 0 | `manual_system_ingest` | waf_403 (2) | GA, IL | https://www.cancercenter.com/southeastern/ |
| 46 | `phghouston.com` (2) | 2 | 0 | `polite_retry_429` | rate_limit_429 (2) | MS | https://www.phghouston.com/ |
| 47 | `acmconline.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AR | https://www.acmconline.org/ |
| 48 | `alwaysnhs.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.alwaysnhs.org/ |
| 49 | `amhmoab.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | UT | http://www.amhmoab.org/ |
| 50 | `armc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.armc.com/ |
| 51 | `auxiliomutuo.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | http://www.auxiliomutuo.com/ |
| 52 | `avera-holyfamily.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | http://www.avera-holyfamily.org/ |
| 53 | `averamckennan.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averamckennan.org/ |
| 54 | `averamilbank.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averamilbank.org/ |
| 55 | `averaqueenofpeace.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averaqueenofpeace.org/ |
| 56 | `averasacredheart.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averasacredheart.com/ |
| 57 | `averastbenedict.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averastbenedict.org/ |
| 58 | `averaweskota.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averaweskota.org/ |
| 59 | `baldwinhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.baldwinhospital.com/ |
| 60 | `baxterregional.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AR | https://www.baxterregional.org/ |
| 61 | `bayfront.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | https://www.bayfront.org/ |
| 62 | `beebemed.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | DE | http://www.beebemed.org/index.cfm |
| 63 | `beloithealthsystem.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.beloithealthsystem.org/ |
| 64 | `benefis.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.benefis.org/ |
| 65 | `berrienhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | https://www.berrienhospital.com/ |
| 66 | `bhset.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.bhset.net/ |
| 67 | `blountmemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TN | http://www.blountmemorial.org/ |
| 68 | `bmhutah.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | UT | https://www.bmhutah.org/ |
| 69 | `bremenhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | http://www.bremenhospital.com/ |
| 70 | `bridgtonhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | ME | https://www.bridgtonhospital.org/ |
| 71 | `broadwaterhealthcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.broadwaterhealthcenter.com/ |
| 72 | `brodstonehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.brodstonehospital.org/ |
| 73 | `brookingshealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | https://www.brookingshealth.org/ |
| 74 | `bvhpr.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | https://www.bvhpr.org/ |
| 75 | `cabriniworld.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.cabriniworld.org/ |
| 76 | `caldwellmemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.caldwellmemorial.org/locations/profile/caldwell-memorial-hospital/ |
| 77 | `cameronhealth.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | https://cameronhealth.com/ |
| 78 | `capitalmedical.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | http://www.capitalmedical.com/ |
| 79 | `carsonvalleymedicalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NV | https://www.carsonvalleymedicalcenter.com/ |
| 80 | `ccbhs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.ccbhs.org/pages/ProvidentHospitalofCookCounty.htm |
| 81 | `cchospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KY | https://www.cchospital.org/ |
| 82 | `ccmh.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WY | https://www.ccmh.net/ |
| 83 | `centralvalleymedicalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | UT | https://www.centralvalleymedicalcenter.com/ |
| 84 | `chathamhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.chathamhospital.org/ |
| 85 | `chicotmemorial.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AR | https://www.chicotmemorial.com/ |
| 86 | `childresshospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.childresshospital.com/ |
| 87 | `chippewavalleyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.chippewavalleyhospital.com/ |
| 88 | `cnhsa.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://www.cnhsa.com/ |
| 89 | `communityanderson.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | http://www.communityanderson.com/ |
| 90 | `conehealth.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.conehealth.com/locations/moses-cone-hospital/ |
| 91 | `connallymmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.connallymmc.org/ |
| 92 | `coopermc.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | http://www.coopermc.com/ |
| 93 | `cottagehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NH | https://www.cottagehospital.org/ |
| 94 | `creteareamedicalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.creteareamedicalcenter.com/ |
| 95 | `dchosp.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | https://www.dchosp.org/ |
| 96 | `deltahealthsystem.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.deltahealthsystem.org/locations/the-medical-center/ |
| 97 | `dh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PA | http://www.dh.org/ |
| 98 | `doctorsmemorialhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | http://www.doctorsmemorialhospital.com/ |
| 99 | `ejgh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.ejgh.org/ |
| 100 | `fcmh.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | NE | https://www.fcmh.com/ |
| 101 | `fcmh.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.fcmh.net/ |
| 102 | `floridahospitalmemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | http://www.floridahospitalmemorial.org/ |
| 103 | `fmdh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.fmdh.org/ |
| 104 | `forrestgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.forrestgeneral.com/ |
| 105 | `frhs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | https://www.frhs.org/ |
| 106 | `fwhuston.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.fwhuston.com/ |
| 107 | `gcmcpa.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PA | http://www.gcmcpa.org/ |
| 108 | `gmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.gmc.org/ |
| 109 | `gordonhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | http://www.gordonhospital.com/ |
| 110 | `gothenburghealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | https://www.gothenburghealth.org/ |
| 111 | `grahamhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | http://www.grahamhospital.org/ |
| 112 | `greenwichhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.greenwichhospital.org/ |
| 113 | `grmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NM | https://www.grmc.org/ |
| 114 | `hallmarkhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MA | http://www.hallmarkhealth.org/melrose-wakefield.html |
| 115 | `hanoverhospitalks.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.hanoverhospitalks.org/ |
| 116 | `hardinmedicalcenter.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | TN | http://www.hardinmedicalcenter.org/ |
| 117 | `haskellmemorialhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://haskellmemorialhospital.com/ |
| 118 | `hcmhosp.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://hcmhosp.net/ |
| 119 | `hennepinhealthcare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | https://www.hennepinhealthcare.org/clinic/hcmc/ |
| 120 | `henrycountyhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.henrycountyhospital.org/ |
| 121 | `henryfordmacomb.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MI | http://www.henryfordmacomb.com/ |
| 122 | `hmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | http://www.hmc.org/ |
| 123 | `homestead.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.homestead.com/ |
| 124 | `huhealthcare.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | DC | https://www.huhealthcare.com/ |
| 125 | `iberiamedicalcenter.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | LA | https://www.iberiamedicalcenter.com/ |
| 126 | `infirmaryhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AL | https://www.infirmaryhealth.org/hospitals/mobile-infirmary |
| 127 | `jeffersoncountyhospital.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.jeffersoncountyhospital.net/ |
| 128 | `johnstonhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.johnstonhealth.org/ |
| 129 | `jrmcnd.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | ND | https://jrmcnd.com/ |
| 130 | `jupitermed.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | https://www.jupitermed.com/ |
| 131 | `k-d-h.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | http://www.k-d-h.com/ |
| 132 | `kchs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.kchs.org/ |
| 133 | `kdmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.kdmc.org/ |
| 134 | `kdmcohio.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | http://www.kdmcohio.com/ |
| 135 | `kearnycountyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.kearnycountyhospital.com/ |
| 136 | `kirbyhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.kirbyhealth.org/ |
| 137 | `lakeside-wh.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://lakeside-wh.com/ |
| 138 | `lcmh.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.lcmh.com/ |
| 139 | `ljmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.ljmh.org/ |
| 140 | `lmhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.lmhospital.org/ |
| 141 | `lorettohospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.lorettohospital.org/ |
| 142 | `magnoliahospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AR | http://www.magnoliahospital.org/ |
| 143 | `magruderhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.magruderhospital.com/ |
| 144 | `majorhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | https://www.majorhospital.org/ |
| 145 | `manchestermemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KY | http://www.manchestermemorial.org/ |
| 146 | `marthajefferson.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VA | http://www.marthajefferson.org/ |
| 147 | `matherhospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NY | https://www.matherhospital.org/ |
| 148 | `mchodessa.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.mchodessa.com/locations/medical-center-hospital/ |
| 149 | `mchospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | http://www.mchospital.org/ |
| 150 | `mchswecare.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.mchswecare.com/ |
| 151 | `mckenziehealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MI | https://www.mckenziehealth.org/ |
| 152 | `mcmh.us` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | https://mcmh.us/ |
| 153 | `mdh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.mdh.org/ |
| 154 | `meadehospital.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.meadehospital.com/ |
| 155 | `mercy-chicago.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | http://www.mercy-chicago.org/ |
| 156 | `mercycare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | https://www.mercycare.org/ |
| 157 | `methodisthospital.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KY | https://www.methodisthospital.net/ |
| 158 | `methodisthospitals.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | https://www.methodisthospitals.org/ |
| 159 | `mgh.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | https://www.mgh.net/ |
| 160 | `mgmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | https://www.mgmc.org/ |
| 161 | `mhhcc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | https://www.mhhcc.org/ |
| 162 | `midwayclinic.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WY | http://www.midwayclinic.com/ |
| 163 | `mmhok.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.mmhok.net/ |
| 164 | `mobileinfirmary.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AL | https://www.mobileinfirmary.org/ |
| 165 | `moffitt.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | https://www.moffitt.org/ |
| 166 | `morehead.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.morehead.org/ |
| 167 | `morrishospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.morrishospital.org/ |
| 168 | `mplex.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | http://www.mplex.org/about-us/rollins-brook |
| 169 | `mrcohosp.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.mrcohosp.com/ |
| 170 | `mrmcfb.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.mrmcfb.org/ |
| 171 | `ms.us` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | http://www.msh.state.ms.us/tour/WMSH.htm |
| 172 | `murraymedical.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | http://www.murraymedical.org/ |
| 173 | `mvhospital-clinic.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.mvhospital-clinic.com/ |
| 174 | `mvmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.mvmc.org/ |
| 175 | `mwmc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MA | https://www.mwmc.com/ |
| 176 | `mybreckhealth.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KY | https://www.mybreckhealth.org/ |
| 177 | `mymountpleasanthospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SC | https://www.mymountpleasanthospital.com/ |
| 178 | `myomc.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | WI | https://www.myomc.org/ |
| 179 | `myrgh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NM | https://www.myrgh.org/ |
| 180 | `myrtuemedical.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | https://www.myrtuemedical.org/ |
| 181 | `nanticoke.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | DE | https://www.nanticoke.org/ |
| 182 | `nasonhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PA | http://www.nasonhospital.org/ |
| 183 | `ndhc.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | https://www.ndhc.net/ |
| 184 | `nemhs.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.nemhs.net/index.php/facilities/critical-access-hospital/96-poplar-hospital |
| 185 | `newbridgehealth.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NJ | https://www.newbridgehealth.org/ |
| 186 | `nhcs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.nhcs.org/ |
| 187 | `noehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.noehospital.org/main/intro.php |
| 188 | `normanregional.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://www.normanregional.com/en/locations.html?location_list=9 |
| 189 | `northernhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | http://www.northernhospital.com/ |
| 190 | `northoaks.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.northoaks.org/ |
| 191 | `norwalkhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | http://www.norwalkhospital.org/ |
| 192 | `okmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.okmh.org/ |
| 193 | `olmmed.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | https://www.olmmed.org/ |
| 194 | `opelousasgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.opelousasgeneral.com/ |
| 195 | `oumedicine.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://www.oumedicine.com/oumedicalcenter |
| 196 | `ovsurgical.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.ovsurgical.com/ |
| 197 | `ozarksmedicalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MO | https://www.ozarksmedicalcenter.com/ |
| 198 | `pardeehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.pardeehospital.org/ |
| 199 | `pariscommunityhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.pariscommunityhospital.com/ |
| 200 | `parkridgehealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | http://www.parkridgehealth.org/ |
| 201 | `parrishhealthcare.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | https://www.parrishhealthcare.com/locations/parrish-medical-center/ |
| 202 | `pattersonhc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://pattersonhc.org/ |
| 203 | `pchospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | https://www.pchospital.org/ |
| 204 | `pcmchealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | http://www.pcmchealth.org/ |
| 205 | `phcavera.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.phcavera.org/ |
| 206 | `pmhmedicalcenter.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | https://pmhmedicalcenter.com/ |
| 207 | `porterhospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CO | http://www.porterhospital.org/ |
| 208 | `prairieridge.health` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | https://prairieridge.health/location/prairie-ridge-health-hospital/ |
| 209 | `presbypr.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | https://www.presbypr.com/ |
| 210 | `rexhealth.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.rexhealth.com/ |
| 211 | `rlshospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VI | https://www.rlshospital.org/Home.aspx |
| 212 | `rmchospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.rmchospital.com/ |
| 213 | `rmhmt.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.rmhmt.org/ |
| 214 | `rrmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VT | https://www.rrmc.org/ |
| 215 | `rsfh.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SC | https://www.rsfh.com/berkeley-hospital/ |
| 216 | `rushmemorial.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | http://www.rushmemorial.com/ |
| 217 | `satantahospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | http://www.satantahospital.org/ |
| 218 | `saukprairiehealthcare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.saukprairiehealthcare.org/Clinic-Details/location/Sauk-Prairie-Hospital |
| 219 | `scbh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | http://www.scbh.org/ |
| 220 | `scrmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.scrmc.org/ |
| 221 | `scvh.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://scvmc.scvh.org/home |
| 222 | `shawneemission.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | http://www.shawneemission.org/ |
| 223 | `sibley.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | DC | http://www.sibley.org/ |
| 224 | `somc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.somc.org/ |
| 225 | `srmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.srmc.org/main/ |
| 226 | `staffordcountyhospital.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.staffordcountyhospital.com/ |
| 227 | `stamfordhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.stamfordhealth.org/ |
| 228 | `stanleyhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | ND | https://www.stanleyhealth.org/ |
| 229 | `stclair.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PA | https://www.stclair.org/ |
| 230 | `sthph.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | LA | https://www.sthph.com/ |
| 231 | `stjameshhc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.stjameshhc.org/ |
| 232 | `swgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.swgeneral.com/ |
| 233 | `tcmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MO | https://www.tcmh.org/ |
| 234 | `tetonhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WY | https://www.tetonhospital.org/ |
| 235 | `tetonmedicalcenter.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.tetonmedicalcenter.net/ |
| 236 | `tfhd.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NV | https://tfhd.com/inclinehospital.asp |
| 237 | `tgmc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.tgmc.com/ |
| 238 | `thibodaux.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.thibodaux.com/ |
| 239 | `thomashospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AL | http://www.thomashospital.com/ |
| 240 | `threerivershealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MI | http://www.threerivershealth.org/ |
| 241 | `tiogahealth.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | https://www.tiogahealth.org/ |
| 242 | `touro.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.touro.com/ |
| 243 | `umcno.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.umcno.org/ |
| 244 | `umhtx.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.umhtx.org/ |
| 245 | `unchealthcare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.unchealthcare.org/ |
| 246 | `unclenoir.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.unclenoir.org/ |
| 247 | `unitedregional.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://unitedregional.org/ |
| 248 | `unitymedicalmanchester.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | TN | http://www.unitymedicalmanchester.com/ |
| 249 | `upstate.edu` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NY | https://www.upstate.edu/hospital/ |
| 250 | `utmedicalcenter.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TN | http://www.utmedicalcenter.org/ |
| 251 | `virginiahospitalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VA | https://www.virginiahospitalcenter.com/ |
| 252 | `wabashgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.wabashgeneral.com/ |
| 253 | `wallacethomson.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SC | https://www.wallacethomson.com/ |
| 254 | `warmemorialhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MI | https://www.warmemorialhospital.org/ |
| 255 | `warmspringsmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | https://www.warmspringsmc.org/ |
| 256 | `washingtoncountyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.washingtoncountyhospital.com/ |
| 257 | `waynehealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.waynehealth.org/ |
| 258 | `waynehealthcare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.waynehealthcare.org/ |
| 259 | `wcch.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.wcch.com/ |
| 260 | `westerlyhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | RI | https://www.westerlyhospital.org/ |
| 261 | `westparkhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WY | https://www.westparkhospital.org/ |
| 262 | `westsuburbanmc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.westsuburbanmc.com/Home.aspx |
| 263 | `wfph.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.wfph.org/ |
| 264 | `windbercare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PA | https://www.windbercare.org/ |
| 265 | `winnmed.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | https://winnmed.org/ |
| 266 | `wjmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.wjmc.org/ |
| 267 | `yakimamemorial.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | https://www.yakimamemorial.org/ |
| 268 | `ych.us` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://ych.us/ |
| 269 | `ynhh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.ynhh.org/ |
| 270 | `adcare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MA | https://adcare.com/ |
| 271 | `alexandriaer.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | LA | https://www.alexandriaer.com/ |
| 272 | `arizonaspecialtyhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | AZ | https://arizonaspecialtyhospital.com/ |
| 273 | `azspineandjoint.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | AZ | http://www.azspineandjoint.com/ |
| 274 | `baptisthealthsystem.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.baptisthealthsystem.com/ |
| 275 | `blueridgehealth.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | NC | https://www.blueridgehealth.org/morganton.html |
| 276 | `carterethealth.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | NC | https://www.carterethealth.org/ |
| 277 | `cityofhope.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | AZ | https://www.cityofhope.org/locations/phoenix/phoenix-cancer-center |
| 278 | `communityhospitalokc.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | OK | https://communityhospitalokc.com/ |
| 279 | `delraymedicalctr.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | FL | https://www.delraymedicalctr.com/ |
| 280 | `dmc.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MI | https://www.dmc.org/ |
| 281 | `dunessurgicalhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | SD | https://dunessurgicalhospital.com/ |
| 282 | `fairviewparkhospital.com` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | GA | http://www.fairviewparkhospital.com/ |
| 283 | `freseniuskidneycare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PR | https://www.freseniuskidneycare.com/ |
| 284 | `fshsanantonio.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://fshsanantonio.com/ |
| 285 | `goodsamaritanmc.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | FL | https://www.goodsamaritanmc.com/ |
| 286 | `harperhospital.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MI | http://www.harperhospital.org/ |
| 287 | `hendersoncchospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TN | http://www.hendersoncchospital.com/ |
| 288 | `houstonphysicianshospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://houstonphysicianshospital.com/ |
| 289 | `hrmc.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | KY | http://www.hrmc.org/ |
| 290 | `hvsh.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MI | https://www.hvsh.org/ |
| 291 | `kapiolani.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | HI | http://www.kapiolani.org/ |
| 292 | `livingstonhealthcare.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MT | https://www.livingstonhealthcare.org/ |
| 293 | `llanoregional.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://llanoregional.org/ |
| 294 | `mangoldmemorial.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.mangoldmemorial.org/ |
| 295 | `mayhillhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.mayhillhospital.com/ |
| 296 | `memorialhermannkingwood.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://memorialhermannkingwood.com/ |
| 297 | `milebluff.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | WI | http://www.milebluff.com/ |
| 298 | `nmcorovalley.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | AZ | http://www.nmcorovalley.com/ |
| 299 | `northcentral-sc.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://northcentral-sc.com/ |
| 300 | `ocomhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | OK | https://ocomhospital.com/ |
| 301 | `odessaregionalmedicalcenter.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | http://www.odessaregionalmedicalcenter.com/ |
| 302 | `ohow.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | WI | http://www.ohow.org/ |
| 303 | `palmbayhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | FL | http://palmbayhospital.com/hospitals_services/pbch/index.cfm |
| 304 | `panolamed.com` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | MS | https://www.panolamed.com/ |
| 305 | `pbgmc.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | FL | https://www.pbgmc.com/ |
| 306 | `physicianshouma.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | LA | https://www.physicianshouma.com/ |
| 307 | `piedmontmedicalcenter.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | SC | https://www.piedmontmedicalcenter.com/ |
| 308 | `pmcindiana.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | IN | https://www.pmcindiana.com/ |
| 309 | `redmondregional.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | GA | http://www.redmondregional.com/ |
| 310 | `resolutehealth.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.resolutehealth.com/ |
| 311 | `ricelandhealthcare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.ricelandhealthcare.com/locations/ |
| 312 | `saintfrancisbartlett.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TN | http://www.saintfrancisbartlett.com/en-US/Pages/default.aspx |
| 313 | `saintfrancishosp.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TN | http://www.saintfrancishosp.com/en-US/Pages/default.aspx |
| 314 | `sharonregional.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PA | https://www.sharonregional.com/ |
| 315 | `sinaigrace.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MI | https://www.sinaigrace.org/ |
| 316 | `sireading.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PA | https://sireading.com/ |
| 317 | `sphn.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.sphn.com/ |
| 318 | `stmarysmc.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | FL | https://www.stmarysmc.com/ |
| 319 | `straubhealth.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | HI | http://www.straubhealth.org/ |
| 320 | `stvincenthospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MA | https://www.stvincenthospital.com/ |
| 321 | `surgeryatsouthwoods.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | OH | https://surgeryatsouthwoods.com/ |
| 322 | `tops-hospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.tops-hospital.com/ |
| 323 | `valleybaptist.net` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.valleybaptist.net/brownsville/index.htm |
| 324 | `weisshospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | IL | https://www.weisshospital.com/ |
| 325 | `westbocamedctr.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | FL | https://www.westbocamedctr.com/ |
