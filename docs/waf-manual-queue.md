# WAF-Protected Systems Manual Ingestion Queue

Generated: 2026-12-16T05:49:38.559Z

Total hospitals tagged `fetchStrategy: "waf_manual"`: **631** across **401** parent domains (`waf_403`: 604, `rate_limit_429`: 27).

These domains returned HTTP 403/429 or WAF bot-challenge pages (Cloudflare, Akamai, Imperva, PerimeterX, etc.). They are excluded from automated `linkErrors` alerts. See [`docs/access-resolution-guide.md`](access-resolution-guide.md) for full details on each sanctioned, non-bypassing resolution flag.

## Breakdown by Sanctioned Resolution Flag

| Solution Flag | Domains | Hospitals | Primary Action |
| --- | ---: | ---: | --- |
| `manual_system_ingest` | 69 | 296 | Browser download + `scripts/ingest-system-pdf.mjs` (propagates across multi-hospital system) |
| `state_registry` | 60 | 60 | Fetch official filed FAP from state government registry (`CA/CO/MD/NJ/NY/OR/WA`) |
| `polite_retry_429` | 24 | 27 | Compliant `Retry-After` + `--only-429 --host-delay 1500` pacing |
| `manual_single_ingest` | 248 | 248 | Manual browser download + `scripts/ingest-system-pdf.mjs` or direct outreach |

```bash
node scripts/ingest-system-pdf.mjs --domain <domain> --file ./downloads/<file>.pdf --source-url "https://..." --type fap
```

## Domain Queue (Flagged by Solution)

| Rank | Parent Domain | Hospitals | Non-Profit | Solution Flag | Access Note(s) | States | Sample Website |
| ---: | --- | ---: | ---: | --- | --- | --- | --- |
| 1 | `adventhealth.com` (26) | 26 | 22 | `manual_system_ingest` (+`state_registry`) | waf_403 (26) | CO, FL, KS, NC, TX | https://www.adventhealth.com/hospital/adventhealth-dade-city |
| 2 | `avera.org` (20) | 20 | 19 | `manual_system_ingest` | waf_403 (20) | IA, MN, NE, SD | https://locations.avera.org/avera-merrill-pioneer-hospital |
| 3 | `northwell.edu` (14) | 14 | 14 | `manual_system_ingest` (+`state_registry`) | waf_403 (14) | NY | https://www.northwell.edu/find-care/locations/southside-hospital |
| 4 | `rwjbh.org` (12) | 12 | 12 | `manual_system_ingest` (+`state_registry`) | waf_403 (12) | NJ | https://www.rwjbh.org/clara-maass-medical-center/ |
| 5 | `prismahealth.org` (11) | 11 | 11 | `manual_system_ingest` | waf_403 (11) | SC | https://prismahealth.org/locations/hospitals/laurens-county-hospital |
| 6 | `peacehealth.org` (9) | 9 | 9 | `manual_system_ingest` (+`state_registry`) | waf_403 (9) | AK, OR, WA | https://www.peacehealth.org/ |
| 7 | `centracare.com` (8) | 8 | 8 | `manual_system_ingest` | waf_403 (8) | MN | https://www.centracare.com/locations/long-prairie/ |
| 8 | `presencehealth.org` (8) | 8 | 7 | `manual_system_ingest` | waf_403 (8) | IL | http://www.presencehealth.org/presence-mercy-medical-center-aurora |
| 9 | `phhealthcare.org` (7) | 7 | 7 | `manual_system_ingest` | waf_403 (7) | PA | https://www.phhealthcare.org/ |
| 10 | `promedica.org` (7) | 7 | 7 | `manual_system_ingest` | waf_403 (7) | MI, OH | https://www.promedica.org/defiance-regional-hospital/Pages/default.aspx |
| 11 | `gundersenhealth.org` (7) | 7 | 6 | `manual_system_ingest` | waf_403 (7) | IA, MN, WI | https://www.gundersenhealth.org/locations/palmer/palmer-lutheran-hospital |
| 12 | `forresthealth.org` (6) | 6 | 6 | `manual_system_ingest` | waf_403 (6) | MS | https://www.forresthealth.org/our-locations/marion-general-hospital/ |
| 13 | `multicare.org` (6) | 6 | 6 | `manual_system_ingest` (+`state_registry`) | waf_403 (6) | WA | https://www.multicare.org/location/auburn-medical-center/ |
| 14 | `valleyhealthlink.com` (6) | 6 | 6 | `manual_system_ingest` | waf_403 (6) | VA, WV | https://www.valleyhealthlink.com/warren-memorial-hospital/ |
| 15 | `integrishealth.org` (5) | 5 | 5 | `manual_system_ingest` | waf_403 (5) | OK | https://integrishealth.org/locations/hospital/integris-health-enid-hospital |
| 16 | `mcleodhealth.org` (5) | 5 | 5 | `manual_system_ingest` | waf_403 (5) | SC | https://www.mcleodhealth.org/locations/mcleod-cheraw/?rf=mcleodhealthcheraw |
| 17 | `northside.com` (5) | 5 | 5 | `manual_system_ingest` | waf_403 (5) | GA | https://www.northside.com/ |
| 18 | `midmichigan.org` (5) | 5 | 4 | `manual_system_ingest` | waf_403 (5) | MI | https://www.midmichigan.org/gratiot |
| 19 | `hillcrest.com` (5) | 5 | 0 | `manual_system_ingest` | waf_403 (5) | OK | https://hillcrest.com/locations/hillcrest-hospital-claremore/ |
| 20 | `archbold.org` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | GA | https://www.archbold.org/ |
| 21 | `browardhealth.org` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | FL | https://www.browardhealth.org/bhcs |
| 22 | `keepingyouwell.com` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | IL | http://www.keepingyouwell.com/abh/ |
| 23 | `mymichigan.org` (4) | 4 | 4 | `manual_system_ingest` | waf_403 (4) | MI | https://www.mymichigan.org/locations/profile/medical-center-saginaw/ |
| 24 | `bryanhealth.com` (4) | 4 | 3 | `manual_system_ingest` | waf_403 (4) | NE | https://www.bryanhealth.com/locations/profile/merrick-medical-center/ |
| 25 | `abrazohealth.com` (4) | 4 | 0 | `manual_system_ingest` | waf_403 (4) | AZ | https://www.abrazohealth.com/ |
| 26 | `lovelace.com` (4) | 4 | 0 | `manual_system_ingest` | waf_403 (4) | NM | http://www.lovelace.com/albuquerque-hospital/lovelace-medical-center |
| 27 | `bronsonhealth.com` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | MI | https://www.bronsonhealth.com/ |
| 28 | `excelahealth.org` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | PA | https://www.excelahealth.org/patients-and-visitors/hospitals-facilities/hospitals/excela-westmoreland.aspx |
| 29 | `hf.org` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | FL | https://www.hf.org/ |
| 30 | `hopkinsmedicine.org` (3) | 3 | 3 | `manual_system_ingest` (+`state_registry`) | waf_403 (3) | MD | https://www.hopkinsmedicine.org/ |
| 31 | `leehealth.org` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | FL | https://www.leehealth.org/ |
| 32 | `phoebeputney.com` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | GA | https://phoebeputney.com/PhoebeContentPage.aspx?nd=1523 |
| 33 | `spartanburgregional.com` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | SC | https://www.spartanburgregional.com/locations/cherokee-medical-center |
| 34 | `stbernards.info` (3) | 3 | 3 | `manual_system_ingest` | waf_403 (3) | AR | https://www.stbernards.info/locations/profile/st-bernards-medical-center/ |
| 35 | `carondelet.org` (3) | 3 | 2 | `manual_system_ingest` | waf_403 (3) | AZ | https://www.carondelet.org/ |
| 36 | `thehospitalsofprovidence.com` (3) | 3 | 0 | `manual_system_ingest` | waf_403 (3) | TX | https://www.thehospitalsofprovidence.com/our-locations/east-campus |
| 37 | `adventisthealthcare.com` (2) | 2 | 2 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | MD | https://www.adventisthealthcare.com/ |
| 38 | `bellin.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | WI | http://www.bellin.org/ |
| 39 | `billingsclinic.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MT | https://www.billingsclinic.com/ |
| 40 | `capecodhealth.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MA | https://www.capecodhealth.org/hospitals-facilities/falmouth-hospital/ |
| 41 | `creekhealth.org` (2) | 2 | 2 | `polite_retry_429` | rate_limit_429 (2) | OK | https://www.creekhealth.org/ |
| 42 | `dchsystem.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | AL | https://www.dchsystem.com/body.cfm?id=36928 |
| 43 | `evergreenhealth.com` (2) | 2 | 2 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | WA | https://www.evergreenhealth.com/ |
| 44 | `firelands.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.firelands.com/ |
| 45 | `henryfordhealth.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MI | http://www.henryfordhealth.org/ |
| 46 | `hhsc.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | HI | https://www.hhsc.org/ |
| 47 | `holzer.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.holzer.org/ |
| 48 | `integrisok.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OK | https://integrisok.com/edmond |
| 49 | `marywashingtonhealthcare.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | VA | https://www.marywashingtonhealthcare.com/ |
| 50 | `mhsystem.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | OH | https://www.mhsystem.org/locations/hospital/marietta-memorial/ |
| 51 | `mycmh.org` (2) | 2 | 2 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | CA | https://www.mycmh.org/locations/community-memorial-hospital-ojai/ |
| 52 | `neshobageneral.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MS | https://www.neshobageneral.com/ |
| 53 | `nyc.gov` (2) | 2 | 2 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | NY | https://www.nyc.gov/html/hhc/jacobi/home.html |
| 54 | `prohealthcare.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | WI | http://www.prohealthcare.org/locations/locations-v2-detail/?id=1123 |
| 55 | `ridgeviewmedical.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MN | https://www.ridgeviewmedical.org/location/profile/ridgeview-le-sueur-medical-center-le-sueur/ |
| 56 | `ropersaintfrancis.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | SC | https://www.ropersaintfrancis.com/ |
| 57 | `sanlucaspr.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | PR | https://www.sanlucaspr.org/ |
| 58 | `sanluisvalleyhealth.org` (2) | 2 | 2 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | CO | https://www.sanluisvalleyhealth.org/ |
| 59 | `selectspecialtyhospitals.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | AZ, OH | https://warren.selectspecialtyhospitals.com/ |
| 60 | `smrmc.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | MS | https://www.smrmc.com/ |
| 61 | `tfhd.com` (2) | 2 | 2 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | CA, NV | https://www.tfhd.com/ |
| 62 | `tidalhealth.org` (2) | 2 | 2 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | MD | https://www.tidalhealth.org/ |
| 63 | `tidelandshealth.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | SC | https://www.tidelandshealth.org/locations/profile/?id=3 |
| 64 | `unchealthappalachian.org` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | NC | https://www.unchealthappalachian.org/locations/profile/watauga-medical-center/ |
| 65 | `usahealthsystem.com` (2) | 2 | 2 | `manual_system_ingest` | waf_403 (2) | AL | https://www.usahealthsystem.com/locations/providence |
| 66 | `cityofhope.org` (2) | 2 | 1 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | AZ, CA | https://www.cityofhope.org/locations/phoenix/phoenix-cancer-center |
| 67 | `nacmedicalcenter.com` (2) | 2 | 1 | `manual_system_ingest` | waf_403 (2) | TX | https://www.nacmedicalcenter.com/ |
| 68 | `pihhealth.org` (2) | 2 | 1 | `manual_system_ingest` (+`state_registry`) | waf_403 (2) | CA | https://www.pihhealth.org/ |
| 69 | `shannonhealth.com` (2) | 2 | 1 | `manual_system_ingest` | waf_403 (2) | TX | https://www.shannonhealth.com/big-spring/ |
| 70 | `bullockcountyhospital.com` (2) | 2 | 0 | `polite_retry_429` | rate_limit_429 (2) | AL | https://www.bullockcountyhospital.com/ |
| 71 | `cancercenter.com` (2) | 2 | 0 | `manual_system_ingest` | waf_403 (2) | GA, IL | https://www.cancercenter.com/southeastern/ |
| 72 | `phghouston.com` (2) | 2 | 0 | `polite_retry_429` | rate_limit_429 (2) | MS | https://www.phghouston.com/ |
| 73 | `acmconline.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AR | https://www.acmconline.org/ |
| 74 | `alwaysnhs.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.alwaysnhs.org/ |
| 75 | `amhmoab.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | UT | http://www.amhmoab.org/ |
| 76 | `armc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.armc.com/ |
| 77 | `arrowheadregional.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.arrowheadregional.org/ |
| 78 | `auxiliomutuo.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | http://www.auxiliomutuo.com/ |
| 79 | `avera-holyfamily.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | http://www.avera-holyfamily.org/ |
| 80 | `averamckennan.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averamckennan.org/ |
| 81 | `averamilbank.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averamilbank.org/ |
| 82 | `averaqueenofpeace.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averaqueenofpeace.org/ |
| 83 | `averasacredheart.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averasacredheart.com/ |
| 84 | `averastbenedict.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averastbenedict.org/ |
| 85 | `averaweskota.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.averaweskota.org/ |
| 86 | `avmc.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.avmc.org/ |
| 87 | `baldwinhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.baldwinhospital.com/ |
| 88 | `bartonhealth.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.bartonhealth.org/ |
| 89 | `baxterregional.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AR | https://www.baxterregional.org/ |
| 90 | `bayfront.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | https://www.bayfront.org/ |
| 91 | `bch.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CO | https://www.bch.org/ |
| 92 | `beebemed.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | DE | http://www.beebemed.org/index.cfm |
| 93 | `beloithealthsystem.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.beloithealthsystem.org/ |
| 94 | `benefis.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.benefis.org/ |
| 95 | `berrienhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | https://www.berrienhospital.com/ |
| 96 | `bhset.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.bhset.net/ |
| 97 | `blountmemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TN | http://www.blountmemorial.org/ |
| 98 | `bmhutah.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | UT | https://www.bmhutah.org/ |
| 99 | `bremenhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | http://www.bremenhospital.com/ |
| 100 | `bridgtonhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | ME | https://www.bridgtonhospital.org/ |
| 101 | `broadwaterhealthcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.broadwaterhealthcenter.com/ |
| 102 | `brodstonehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.brodstonehospital.org/ |
| 103 | `brookingshealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | https://www.brookingshealth.org/ |
| 104 | `bvhpr.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | https://www.bvhpr.org/ |
| 105 | `cabriniworld.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.cabriniworld.org/ |
| 106 | `caldwellmemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.caldwellmemorial.org/locations/profile/caldwell-memorial-hospital/ |
| 107 | `cameronhealth.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | https://cameronhealth.com/ |
| 108 | `capitalmedical.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | http://www.capitalmedical.com/ |
| 109 | `carsonvalleymedicalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NV | https://www.carsonvalleymedicalcenter.com/ |
| 110 | `casacolina.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.casacolina.org/ |
| 111 | `ccbhs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.ccbhs.org/pages/ProvidentHospitalofCookCounty.htm |
| 112 | `cchospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KY | https://www.cchospital.org/ |
| 113 | `ccmh.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WY | https://www.ccmh.net/ |
| 114 | `centralvalleymedicalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | UT | https://www.centralvalleymedicalcenter.com/ |
| 115 | `chathamhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.chathamhospital.org/ |
| 116 | `chicotmemorial.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AR | https://www.chicotmemorial.com/ |
| 117 | `childresshospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.childresshospital.com/ |
| 118 | `chippewavalleyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.chippewavalleyhospital.com/ |
| 119 | `chomp.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.chomp.org/ |
| 120 | `claxtonhepburn.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NY | https://www.claxtonhepburn.org/ |
| 121 | `cliftonspringshospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NY | https://www.cliftonspringshospital.org/ |
| 122 | `cnhsa.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://www.cnhsa.com/ |
| 123 | `coalingamedicalcenter.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.coalingamedicalcenter.com/ |
| 124 | `communityanderson.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | http://www.communityanderson.com/ |
| 125 | `conehealth.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.conehealth.com/locations/moses-cone-hospital/ |
| 126 | `connallymmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.connallymmc.org/ |
| 127 | `coopermc.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | http://www.coopermc.com/ |
| 128 | `cottagehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NH | https://www.cottagehospital.org/ |
| 129 | `creteareamedicalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.creteareamedicalcenter.com/ |
| 130 | `dchosp.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | https://www.dchosp.org/ |
| 131 | `deborah.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NJ | http://www.deborah.org/ |
| 132 | `deltahealthsystem.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.deltahealthsystem.org/locations/the-medical-center/ |
| 133 | `dh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PA | http://www.dh.org/ |
| 134 | `doctorsmanteca.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.doctorsmanteca.com/ |
| 135 | `doctorsmemorialhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | http://www.doctorsmemorialhospital.com/ |
| 136 | `ecrmc.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.ecrmc.org/ |
| 137 | `ejgh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.ejgh.org/ |
| 138 | `enloe.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.enloe.org/ |
| 139 | `fcmh.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | NE | https://www.fcmh.com/ |
| 140 | `fcmh.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.fcmh.net/ |
| 141 | `floridahospitalmemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | http://www.floridahospitalmemorial.org/ |
| 142 | `fmdh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.fmdh.org/ |
| 143 | `fmh.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | MD | https://www.fmh.org/ |
| 144 | `forrestgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.forrestgeneral.com/ |
| 145 | `fortwashingtonmc.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | MD | https://www.fortwashingtonmc.org/ |
| 146 | `frhs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | https://www.frhs.org/ |
| 147 | `fwhuston.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.fwhuston.com/ |
| 148 | `gcmcpa.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PA | http://www.gcmcpa.org/ |
| 149 | `gmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.gmc.org/ |
| 150 | `gordonhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | http://www.gordonhospital.com/ |
| 151 | `gothenburghealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | https://www.gothenburghealth.org/ |
| 152 | `grahamhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | http://www.grahamhospital.org/ |
| 153 | `greenwichhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.greenwichhospital.org/ |
| 154 | `grmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NM | https://www.grmc.org/ |
| 155 | `gunnisonvalleyhealth.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CO | https://www.gunnisonvalleyhealth.org/ |
| 156 | `hallmarkhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MA | http://www.hallmarkhealth.org/melrose-wakefield.html |
| 157 | `hanoverhospitalks.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.hanoverhospitalks.org/ |
| 158 | `hardinmedicalcenter.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | TN | http://www.hardinmedicalcenter.org/ |
| 159 | `haskellmemorialhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://haskellmemorialhospital.com/ |
| 160 | `hazelhawkins.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.hazelhawkins.com/ |
| 161 | `hcmhosp.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://hcmhosp.net/ |
| 162 | `hdmc.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.hdmc.org/ |
| 163 | `hennepinhealthcare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | https://www.hennepinhealthcare.org/clinic/hcmc/ |
| 164 | `henrycountyhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.henrycountyhospital.org/ |
| 165 | `henryfordmacomb.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MI | http://www.henryfordmacomb.com/ |
| 166 | `henrymayo.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.henrymayo.com/ |
| 167 | `hmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | http://www.hmc.org/ |
| 168 | `homestead.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.homestead.com/ |
| 169 | `hopkinsbayview.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | MD | http://www.hopkinsbayview.org/ |
| 170 | `hrrmc.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CO | https://www.hrrmc.com/ |
| 171 | `huhealthcare.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | DC | https://www.huhealthcare.com/ |
| 172 | `huntingtonhealth.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.huntingtonhealth.org/ |
| 173 | `iberiamedicalcenter.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | LA | https://www.iberiamedicalcenter.com/ |
| 174 | `infirmaryhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AL | https://www.infirmaryhealth.org/hospitals/mobile-infirmary |
| 175 | `jeffersoncountyhospital.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.jeffersoncountyhospital.net/ |
| 176 | `jmhny.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NY | https://www.jmhny.org/ |
| 177 | `johnstonhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.johnstonhealth.org/ |
| 178 | `jrmcnd.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | ND | https://jrmcnd.com/ |
| 179 | `jupitermed.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | https://www.jupitermed.com/ |
| 180 | `k-d-h.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | http://www.k-d-h.com/ |
| 181 | `kchs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NE | http://www.kchs.org/ |
| 182 | `kdmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | https://www.kdmc.org/ |
| 183 | `kdmcohio.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | http://www.kdmcohio.com/ |
| 184 | `kearnycountyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.kearnycountyhospital.com/ |
| 185 | `kirbyhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.kirbyhealth.org/ |
| 186 | `lakeside-wh.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://lakeside-wh.com/ |
| 187 | `lcmh.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.lcmh.com/ |
| 188 | `ljmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.ljmh.org/ |
| 189 | `lmhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.lmhospital.org/ |
| 190 | `lorettohospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.lorettohospital.org/ |
| 191 | `magnoliahospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AR | http://www.magnoliahospital.org/ |
| 192 | `magruderhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.magruderhospital.com/ |
| 193 | `majorhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | https://www.majorhospital.org/ |
| 194 | `mammothhospital.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.mammothhospital.com/ |
| 195 | `manchestermemorial.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KY | http://www.manchestermemorial.org/ |
| 196 | `maringeneral.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.maringeneral.org/ |
| 197 | `marshallmedical.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.marshallmedical.org/ |
| 198 | `marthajefferson.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VA | http://www.marthajefferson.org/ |
| 199 | `matherhospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NY | https://www.matherhospital.org/ |
| 200 | `mchodessa.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.mchodessa.com/locations/medical-center-hospital/ |
| 201 | `mchospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | http://www.mchospital.org/ |
| 202 | `mchswecare.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.mchswecare.com/ |
| 203 | `mckenziehealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MI | https://www.mckenziehealth.org/ |
| 204 | `mcmh.us` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | https://mcmh.us/ |
| 205 | `mdh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.mdh.org/ |
| 206 | `meadehospital.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.meadehospital.com/ |
| 207 | `meememorial.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.meememorial.com/ |
| 208 | `mercy-chicago.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | http://www.mercy-chicago.org/ |
| 209 | `mercycare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | https://www.mercycare.org/ |
| 210 | `methodisthospital.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KY | https://www.methodisthospital.net/ |
| 211 | `methodisthospitals.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | https://www.methodisthospitals.org/ |
| 212 | `mgh.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | https://www.mgh.net/ |
| 213 | `mgmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | https://www.mgmc.org/ |
| 214 | `mhhcc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | https://www.mhhcc.org/ |
| 215 | `midwayclinic.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WY | http://www.midwayclinic.com/ |
| 216 | `mmhok.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | OK | https://www.mmhok.net/ |
| 217 | `mobileinfirmary.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AL | https://www.mobileinfirmary.org/ |
| 218 | `moffitt.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | https://www.moffitt.org/ |
| 219 | `montefioreslc.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NY | https://www.montefioreslc.org/ |
| 220 | `morehead.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.morehead.org/ |
| 221 | `morrishospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.morrishospital.org/ |
| 222 | `mplex.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | http://www.mplex.org/about-us/rollins-brook |
| 223 | `mrcohosp.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.mrcohosp.com/ |
| 224 | `mrmcfb.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.mrmcfb.org/ |
| 225 | `ms.us` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MS | http://www.msh.state.ms.us/tour/WMSH.htm |
| 226 | `murraymedical.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | http://www.murraymedical.org/ |
| 227 | `mvhospital-clinic.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.mvhospital-clinic.com/ |
| 228 | `mvmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.mvmc.org/ |
| 229 | `mwmc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MA | https://www.mwmc.com/ |
| 230 | `mybreckhealth.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KY | https://www.mybreckhealth.org/ |
| 231 | `mymountpleasanthospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SC | https://www.mymountpleasanthospital.com/ |
| 232 | `myomc.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | WI | https://www.myomc.org/ |
| 233 | `myrgh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NM | https://www.myrgh.org/ |
| 234 | `myrtuemedical.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | https://www.myrtuemedical.org/ |
| 235 | `myskylinehealth.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | https://myskylinehealth.org/ |
| 236 | `nanticoke.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | DE | https://www.nanticoke.org/ |
| 237 | `nasonhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PA | http://www.nasonhospital.org/ |
| 238 | `ndhc.net` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | https://www.ndhc.net/ |
| 239 | `nemhs.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.nemhs.net/index.php/facilities/critical-access-hospital/96-poplar-hospital |
| 240 | `newbridgehealth.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NJ | https://www.newbridgehealth.org/ |
| 241 | `nhcs.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.nhcs.org/ |
| 242 | `nih.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.nih.org/ |
| 243 | `noehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.noehospital.org/main/intro.php |
| 244 | `normanregional.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://www.normanregional.com/en/locations.html?location_list=9 |
| 245 | `northernhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | http://www.northernhospital.com/ |
| 246 | `northoaks.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.northoaks.org/ |
| 247 | `norwalkhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | http://www.norwalkhospital.org/ |
| 248 | `nyackhospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NY | http://www.nyackhospital.org/ |
| 249 | `okmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.okmh.org/ |
| 250 | `olmmed.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | https://www.olmmed.org/ |
| 251 | `opelousasgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.opelousasgeneral.com/ |
| 252 | `oumedicine.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OK | https://www.oumedicine.com/oumedicalcenter |
| 253 | `ovsurgical.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.ovsurgical.com/ |
| 254 | `ozarksmedicalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MO | https://www.ozarksmedicalcenter.com/ |
| 255 | `pardeehospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.pardeehospital.org/ |
| 256 | `pariscommunityhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.pariscommunityhospital.com/ |
| 257 | `parkridgehealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | http://www.parkridgehealth.org/ |
| 258 | `parrishhealthcare.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | FL | https://www.parrishhealthcare.com/locations/parrish-medical-center/ |
| 259 | `pattersonhc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://pattersonhc.org/ |
| 260 | `pchospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | https://www.pchospital.org/ |
| 261 | `pcmchealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | http://www.pcmchealth.org/ |
| 262 | `phcavera.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SD | http://www.phcavera.org/ |
| 263 | `pmhmedicalcenter.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | https://pmhmedicalcenter.com/ |
| 264 | `porterhospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CO | http://www.porterhospital.org/ |
| 265 | `prairieridge.health` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | https://prairieridge.health/location/prairie-ridge-health-hospital/ |
| 266 | `presbypr.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PR | https://www.presbypr.com/ |
| 267 | `pvhmc.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.pvhmc.org/ |
| 268 | `redlandshospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.redlandshospital.org/ |
| 269 | `rexhealth.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.rexhealth.com/ |
| 270 | `rlshospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VI | https://www.rlshospital.org/Home.aspx |
| 271 | `rmchospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.rmchospital.com/ |
| 272 | `rmhmt.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | https://www.rmhmt.org/ |
| 273 | `rrh.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.rrh.org/ |
| 274 | `rrmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VT | https://www.rrmc.org/ |
| 275 | `rsfh.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SC | https://www.rsfh.com/berkeley-hospital/ |
| 276 | `rushmemorial.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IN | http://www.rushmemorial.com/ |
| 277 | `satantahospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | http://www.satantahospital.org/ |
| 278 | `saukprairiehealthcare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.saukprairiehealthcare.org/Clinic-Details/location/Sauk-Prairie-Hospital |
| 279 | `scbh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MN | http://www.scbh.org/ |
| 280 | `scrmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WI | http://www.scrmc.org/ |
| 281 | `scvh.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://scvmc.scvh.org/home |
| 282 | `shawneemission.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | http://www.shawneemission.org/ |
| 283 | `sibley.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | DC | http://www.sibley.org/ |
| 284 | `sierra-view.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.sierra-view.com/ |
| 285 | `skagitregionalhealth.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | https://www.skagitregionalhealth.org/location-details/cascade-valley-hospital |
| 286 | `skagitvalleyhospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | http://www.skagitvalleyhospital.org/ |
| 287 | `somc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.somc.org/ |
| 288 | `srmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.srmc.org/main/ |
| 289 | `staffordcountyhospital.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | KS | https://www.staffordcountyhospital.com/ |
| 290 | `stamfordhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.stamfordhealth.org/ |
| 291 | `stanleyhealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | ND | https://www.stanleyhealth.org/ |
| 292 | `stclair.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PA | https://www.stclair.org/ |
| 293 | `sthph.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | LA | https://www.sthph.com/ |
| 294 | `stjameshhc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.stjameshhc.org/ |
| 295 | `svmh.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.svmh.com/ |
| 296 | `swgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.swgeneral.com/ |
| 297 | `tcmh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MO | https://www.tcmh.org/ |
| 298 | `tetonhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WY | https://www.tetonhospital.org/ |
| 299 | `tetonmedicalcenter.net` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MT | http://www.tetonmedicalcenter.net/ |
| 300 | `tgmc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.tgmc.com/ |
| 301 | `thibodaux.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.thibodaux.com/ |
| 302 | `thomashospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | AL | http://www.thomashospital.com/ |
| 303 | `threerivershealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MI | http://www.threerivershealth.org/ |
| 304 | `tiogahealth.org` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | ND | https://www.tiogahealth.org/ |
| 305 | `torrancememorial.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.torrancememorial.org/ |
| 306 | `touro.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.touro.com/ |
| 307 | `tristatehospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | https://www.tristatehospital.org/ |
| 308 | `umcno.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.umcno.org/ |
| 309 | `umhtx.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://www.umhtx.org/ |
| 310 | `unchealthcare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.unchealthcare.org/ |
| 311 | `unclenoir.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.unclenoir.org/ |
| 312 | `unitedregional.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://unitedregional.org/ |
| 313 | `unitymedicalmanchester.com` (1) | 1 | 1 | `polite_retry_429` | rate_limit_429 (1) | TN | http://www.unitymedicalmanchester.com/ |
| 314 | `upstate.edu` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NY | https://www.upstate.edu/hospital/ |
| 315 | `utmedicalcenter.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TN | http://www.utmedicalcenter.org/ |
| 316 | `valleypres.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.valleypres.org/ |
| 317 | `virginiahospitalcenter.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | VA | https://www.virginiahospitalcenter.com/ |
| 318 | `vvh.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CO | https://www.vvh.org/ |
| 319 | `vvmc.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CO | http://www.vvmc.com/ |
| 320 | `wabashgeneral.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.wabashgeneral.com/ |
| 321 | `wallacethomson.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | SC | https://www.wallacethomson.com/ |
| 322 | `warmemorialhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | MI | https://www.warmemorialhospital.org/ |
| 323 | `warmspringsmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | GA | https://www.warmspringsmc.org/ |
| 324 | `warrenhospital.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | NJ | https://www.warrenhospital.org/ |
| 325 | `washingtoncountyhospital.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | KS | https://www.washingtoncountyhospital.com/ |
| 326 | `waynehealth.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | NC | https://www.waynehealth.org/ |
| 327 | `waynehealthcare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | OH | https://www.waynehealthcare.org/ |
| 328 | `wcch.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.wcch.com/ |
| 329 | `westerlyhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | RI | https://www.westerlyhospital.org/ |
| 330 | `westparkhospital.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | WY | https://www.westparkhospital.org/ |
| 331 | `westsuburbanmc.com` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IL | https://www.westsuburbanmc.com/Home.aspx |
| 332 | `wfph.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.wfph.org/ |
| 333 | `whhs.com` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.whhs.com/ |
| 334 | `windbercare.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | PA | https://www.windbercare.org/ |
| 335 | `winnmed.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | IA | https://winnmed.org/ |
| 336 | `wjmc.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | LA | https://www.wjmc.org/ |
| 337 | `yakimamemorial.org` (1) | 1 | 1 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | WA | https://www.yakimamemorial.org/ |
| 338 | `ych.us` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | TX | https://ych.us/ |
| 339 | `ynhh.org` (1) | 1 | 1 | `manual_single_ingest` | waf_403 (1) | CT | https://www.ynhh.org/ |
| 340 | `adcare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MA | https://adcare.com/ |
| 341 | `alexandriaer.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | LA | https://www.alexandriaer.com/ |
| 342 | `arizonaspecialtyhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | AZ | https://arizonaspecialtyhospital.com/ |
| 343 | `azspineandjoint.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | AZ | http://www.azspineandjoint.com/ |
| 344 | `baptisthealthsystem.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.baptisthealthsystem.com/ |
| 345 | `blueridgehealth.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | NC | https://www.blueridgehealth.org/morganton.html |
| 346 | `carterethealth.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | NC | https://www.carterethealth.org/ |
| 347 | `communityhospitalokc.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | OK | https://communityhospitalokc.com/ |
| 348 | `delraymedicalctr.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | FL | https://www.delraymedicalctr.com/ |
| 349 | `desertcarenetwork.com` (1) | 1 | 0 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.desertcarenetwork.com/locations/detail/desert-regional-medical-center |
| 350 | `dmc-modesto.com` (1) | 1 | 0 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.dmc-modesto.com/ |
| 351 | `dmc.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MI | https://www.dmc.org/ |
| 352 | `dunessurgicalhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | SD | https://dunessurgicalhospital.com/ |
| 353 | `emanuelmedicalcenter.org` (1) | 1 | 0 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.emanuelmedicalcenter.org/ |
| 354 | `fairviewparkhospital.com` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | GA | http://www.fairviewparkhospital.com/ |
| 355 | `freseniuskidneycare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PR | https://www.freseniuskidneycare.com/ |
| 356 | `fresnosurgicalhospital.com` (1) | 1 | 0 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://fresnosurgicalhospital.com/ |
| 357 | `fshsanantonio.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://fshsanantonio.com/ |
| 358 | `goodsamaritanmc.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | FL | https://www.goodsamaritanmc.com/ |
| 359 | `harperhospital.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MI | http://www.harperhospital.org/ |
| 360 | `hendersoncchospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TN | http://www.hendersoncchospital.com/ |
| 361 | `houstonphysicianshospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://houstonphysicianshospital.com/ |
| 362 | `hrmc.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | KY | http://www.hrmc.org/ |
| 363 | `hvsh.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MI | https://www.hvsh.org/ |
| 364 | `jfkmemorialhosp.com` (1) | 1 | 0 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.jfkmemorialhosp.com/ |
| 365 | `kapiolani.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | HI | http://www.kapiolani.org/ |
| 366 | `livingstonhealthcare.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MT | https://www.livingstonhealthcare.org/ |
| 367 | `llanoregional.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://llanoregional.org/ |
| 368 | `mangoldmemorial.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.mangoldmemorial.org/ |
| 369 | `mayhillhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.mayhillhospital.com/ |
| 370 | `memorialhermannkingwood.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://memorialhermannkingwood.com/ |
| 371 | `milebluff.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | WI | http://www.milebluff.com/ |
| 372 | `nmcorovalley.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | AZ | http://www.nmcorovalley.com/ |
| 373 | `northcentral-sc.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://northcentral-sc.com/ |
| 374 | `ocomhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | OK | https://ocomhospital.com/ |
| 375 | `odessaregionalmedicalcenter.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | http://www.odessaregionalmedicalcenter.com/ |
| 376 | `ohow.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | WI | http://www.ohow.org/ |
| 377 | `palmbayhospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | FL | http://palmbayhospital.com/hospitals_services/pbch/index.cfm |
| 378 | `panolamed.com` (1) | 1 | 0 | `polite_retry_429` | rate_limit_429 (1) | MS | https://www.panolamed.com/ |
| 379 | `paradisevalleyhospital.org` (1) | 1 | 0 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | http://www.paradisevalleyhospital.org/ |
| 380 | `pbgmc.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | FL | https://www.pbgmc.com/ |
| 381 | `physicianshouma.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | LA | https://www.physicianshouma.com/ |
| 382 | `piedmontmedicalcenter.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | SC | https://www.piedmontmedicalcenter.com/ |
| 383 | `pmcindiana.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | IN | https://www.pmcindiana.com/ |
| 384 | `redmondregional.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | GA | http://www.redmondregional.com/ |
| 385 | `resolutehealth.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.resolutehealth.com/ |
| 386 | `ricelandhealthcare.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.ricelandhealthcare.com/locations/ |
| 387 | `saintfrancisbartlett.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TN | http://www.saintfrancisbartlett.com/en-US/Pages/default.aspx |
| 388 | `saintfrancishosp.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TN | http://www.saintfrancishosp.com/en-US/Pages/default.aspx |
| 389 | `sanramonmedctr.com` (1) | 1 | 0 | `state_registry` (+`manual_single_ingest`) | waf_403 (1) | CA | https://www.sanramonmedctr.com/ |
| 390 | `sharonregional.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PA | https://www.sharonregional.com/ |
| 391 | `sinaigrace.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MI | https://www.sinaigrace.org/ |
| 392 | `sireading.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | PA | https://sireading.com/ |
| 393 | `sphn.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.sphn.com/ |
| 394 | `stmarysmc.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | FL | https://www.stmarysmc.com/ |
| 395 | `straubhealth.org` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | HI | http://www.straubhealth.org/ |
| 396 | `stvincenthospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | MA | https://www.stvincenthospital.com/ |
| 397 | `surgeryatsouthwoods.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | OH | https://surgeryatsouthwoods.com/ |
| 398 | `tops-hospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.tops-hospital.com/ |
| 399 | `valleybaptist.net` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | TX | https://www.valleybaptist.net/brownsville/index.htm |
| 400 | `weisshospital.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | IL | https://www.weisshospital.com/ |
| 401 | `westbocamedctr.com` (1) | 1 | 0 | `manual_single_ingest` | waf_403 (1) | FL | https://www.westbocamedctr.com/ |
