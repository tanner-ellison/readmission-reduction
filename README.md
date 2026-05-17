# HRRP Penalty Calculator — FY2026

An interactive calculator for estimating hospital penalties under the CMS **Hospital Readmissions Reduction Program (HRRP)** for fiscal year 2026.

## What it does

- Search any of the ~3,000 Medicare-participating hospitals by name
- Auto-populates CMS-published data: ERRs, peer medians, DRG ratios, dual proportion, peer group, and PAF
- Lets you override total base DRG payments and other inputs to model different scenarios
- Shows a step-by-step penalty calculation walkthrough (42 CFR §§ 412.152 & 412.154)
- Includes the regulatory formulas panel with data source citations

## Conditions tracked

| Code | Condition |
|------|-----------|
| AMI | Acute Myocardial Infarction |
| COPD | Chronic Obstructive Pulmonary Disease |
| HF | Heart Failure |
| PN | Pneumonia |
| CABG | Coronary Artery Bypass Graft |
| TKA | Total Knee Arthroplasty |

## Data sources

| Badge | Source |
|-------|--------|
| CMS | ERR, Peer Median ERR, DRG Ratio, Neutrality Modifier, Dual Proportion, Peer Group, PAF — *FY2026_HRRP_Supplemental_File.xlsx* |
| CMS | Facility names, states — *FY_2026_Hospital_Readmissions_Reduction_Program_Hospital.csv* |
| EST | Total Base DRG Payments — estimated from IPPS Impact File (CASETA42 × $8,500 avg national rate) |

**Performance period:** July 1, 2021 – June 30, 2024  
**Application year:** October 1, 2025 – September 30, 2026

## Getting started

```bash
npm install
npm run dev
```

Then open [http://localhost:5173](http://localhost:5173).

## Build

```bash
npm run build
```

Output goes to `dist/` and can be deployed to any static host (Vercel, Netlify, GitHub Pages, etc.).

## Disclaimer

Penalty estimates are calculated from CMS-published data and should be used for planning purposes only. Always verify against official CMS determinations.
