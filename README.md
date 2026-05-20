# HRRP Penalty Calculator

An interactive calculator for estimating hospital penalties under the CMS **Hospital Readmissions Reduction Program (HRRP)**, covering fiscal years 2024–2026.

## Features

- **Map facility selector** — choropleth of all 50 states by average penalty rate; click a state to browse its hospitals with penalty badges
- **Facility search** — search ~3,000 Medicare-participating hospitals by name, CCN, or state abbreviation
- **Multi-year toggle** — switch between FY2024, FY2025, and FY2026 CMS data to prepopulate inputs
- **Live penalty calculator** — edit any input and see PAF and penalty dollars update instantly
- **3-year performance history** — penalty trend chart, condition ERR matrix with trend arrows, and predicted 30-day readmission rates (FY2026) per condition
- **Step-by-step walkthrough** — annotated per-condition breakdown of the PAF formula with excess/no-penalty labels
- **What-if interventions** — model CDI documentation improvements and post-discharge care programs; compare penalty reduction vs. program cost
- **Evidence tab** — literature-backed estimates for each intervention with citations
- **Penalty histogram** — distribution of all 2,946 penalized hospitals nationwide

## Conditions tracked

| Code | Condition |
|------|-----------|
| AMI | Acute Myocardial Infarction |
| COPD | Chronic Obstructive Pulmonary Disease |
| HF | Heart Failure |
| PN | Pneumonia |
| CABG | Coronary Artery Bypass Graft |
| THA/TKA | Total Hip / Total Knee Arthroplasty |

## Data sources

| Badge | Source |
|-------|--------|
| CMS | ERR, Peer Median ERR, DRG Ratio, Neutrality Modifier, Dual Proportion, Peer Group, PAF — HRRP Supplemental Files (FY2024–FY2026) |
| CMS | Predicted / expected 30-day readmission rates — data.cms.gov HRRP results API (FY2026) |
| EST | Total Base DRG Payments — estimated from IPPS Impact File (CASETA × $8,500 avg national rate) |

**FY2026 performance period:** July 1, 2021 – June 30, 2024 · **Application year:** Oct 1, 2025 – Sep 30, 2026

## Getting started

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

## Data pipeline

The `pipeline/` directory fetches, parses, and normalizes CMS source files into `data/processed/` and a local SQLite database.

```bash
pip install -r requirements.txt

python run_pipeline.py              # FY2026: fetch + process + export
python run_pipeline.py --all        # all configured fiscal years (FY2024–FY2026)
python run_pipeline.py --skip-fetch # reuse cached raw files
python run_pipeline.py --export-only # regenerate app JSON from existing DB
python run_pipeline.py --debug      # verbose column-detection output
```

Source files are downloaded to `data/raw/{fy}/` (gitignored). Normalized CSVs and app-ready JSON land in `data/processed/`.

## Build

```bash
npm run build
```

Output goes to `dist/` — deploy to any static host (Vercel, Netlify, GitHub Pages, etc.).

## Disclaimer

Penalty estimates are calculated from CMS-published data and should be used for planning purposes only. Always verify against official CMS determinations.
