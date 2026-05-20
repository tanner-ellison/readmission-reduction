from pathlib import Path

ROOT          = Path(__file__).parent.parent
DATA_RAW      = ROOT / "data" / "raw"
DATA_PROCESSED = ROOT / "data" / "processed"
DB_PATH       = ROOT / "data" / "hrrp.db"

# Confirmed-live URLs. Add new fiscal years here as CMS publishes them.
# Missing entries: FY2025 impact (CMS never posted), FY2025 supplemental (different slug TBD),
# HRRP hospital CSVs before FY2026 (API is current-year only; archive paths 404).
FISCAL_YEARS = {
    2026: {
        "hrrp_results_api":  "https://data.cms.gov/provider-data/api/1/datastore/query/9n3s-kdb3/0",
        "impact_zip":        "https://www.cms.gov/files/zip/fy2026-ipps-fr-impact-file.zip",
        "supplemental_zip":  "https://www.cms.gov/files/zip/fy2026-hospital-readmissions-reduction-program-supplemental-data-file.zip",
    },
    2025: {
        "impact_zip":       "https://www.cms.gov/files/zip/fy-2025-ipps-fr-impact-file.zip",
        "supplemental_zip": "https://www.cms.gov/files/zip/fy-2025-hospital-readmissions-reduction-program-supplemental-data-file.zip",
    },
    2024: {
        "impact_zip":       "https://www.cms.gov/files/zip/fy2024-ipps-fr-impact-file.zip",
        "supplemental_zip": "https://www.cms.gov/files/zip/fy24-ipps-fr-hospital-readmissions-reduction-program-supplemental-data-file.zip",
    },
    2023: {
        "impact_zip": "https://www.cms.gov/files/zip/fy2023-ipps-fr-impact-file.zip",
    },
}

# data.cms.gov measure codes → internal condition codes
MEASURE_TO_CONDITION = {
    "READM-30-AMI-HRRP":      "ami",
    "READM-30-HF-HRRP":       "hf",
    "READM-30-PN-HRRP":       "pn",
    "READM-30-COPD-HRRP":     "copd",
    "READM-30-CABG-HRRP":     "cabg",
    "READM-30-HIP-KNEE-HRRP": "tka",
}

CONDITIONS = [
    {"code": "ami",  "label": "AMI",     "full": "Acute Myocardial Infarction",             "measure": "READM-30-AMI-HRRP"},
    {"code": "hf",   "label": "HF",      "full": "Heart Failure",                            "measure": "READM-30-HF-HRRP"},
    {"code": "pn",   "label": "PN",      "full": "Pneumonia",                                "measure": "READM-30-PN-HRRP"},
    {"code": "copd", "label": "COPD",    "full": "Chronic Obstructive Pulmonary Disease",    "measure": "READM-30-COPD-HRRP"},
    {"code": "cabg", "label": "CABG",    "full": "Coronary Artery Bypass Graft",             "measure": "READM-30-CABG-HRRP"},
    {"code": "tka",  "label": "THA/TKA", "full": "Total Hip / Total Knee Arthroplasty",      "measure": "READM-30-HIP-KNEE-HRRP"},
]

PEER_GROUPS = [
    {"group": 1, "label": "Quintile 1 (Lowest Dual %)",  "dual_min": 0.0,    "dual_max": 0.0631},
    {"group": 2, "label": "Quintile 2",                   "dual_min": 0.0631, "dual_max": 0.1217},
    {"group": 3, "label": "Quintile 3",                   "dual_min": 0.1217, "dual_max": 0.1945},
    {"group": 4, "label": "Quintile 4",                   "dual_min": 0.1945, "dual_max": 0.3128},
    {"group": 5, "label": "Quintile 5 (Highest Dual %)", "dual_min": 0.3128, "dual_max": 1.0},
]

# Used to estimate total base DRG payments from CASETA42 when actual data unavailable
AVG_DRG_RATE = 8_500
