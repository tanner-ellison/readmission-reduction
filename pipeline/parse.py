"""
Parse the three CMS source file types into tidy pandas DataFrames.

Each function returns a DataFrame with standardized column names.
Column detection for Excel files is regex-based to handle CMS's inconsistent
naming across fiscal years.
"""

import re
import warnings
from pathlib import Path

import pandas as pd

from .config import MEASURE_TO_CONDITION

warnings.filterwarnings("ignore", category=UserWarning, module="openpyxl")


# ── HRRP hospital results (long-format CSV from data.cms.gov API) ────────────

def parse_hrrp_results(path: Path, fy: int) -> pd.DataFrame:
    """
    Returns one row per (hospital, condition) with columns:
    fiscal_year, ccn, hospital_name, state, condition_code, measure_name,
    discharges, err, predicted_rate, expected_rate, readmissions, start_date, end_date
    """
    df = pd.read_csv(path, dtype=str)
    df.columns = [c.strip().lower().replace(" ", "_") for c in df.columns]

    df = df.rename(columns={
        "facility_id":               "ccn",
        "facility_name":             "hospital_name",
        "excess_readmission_ratio":  "err",
        "predicted_readmission_rate": "predicted_rate",
        "expected_readmission_rate":  "expected_rate",
        "number_of_readmissions":     "readmissions",
        "number_of_discharges":       "discharges",
    })

    df["condition_code"] = df["measure_name"].map(MEASURE_TO_CONDITION)
    df = df.dropna(subset=["condition_code"]).copy()
    df["fiscal_year"] = fy
    df["ccn"] = df["ccn"].astype(str).str.zfill(6)

    for col in ["err", "predicted_rate", "expected_rate"]:
        df[col] = pd.to_numeric(df[col], errors="coerce")
    df["discharges"] = pd.to_numeric(df["discharges"], errors="coerce")

    keep = ["fiscal_year", "ccn", "hospital_name", "state", "condition_code",
            "measure_name", "discharges", "err", "predicted_rate",
            "expected_rate", "readmissions", "start_date", "end_date"]
    return df[[c for c in keep if c in df.columns]].reset_index(drop=True)


# ── Shared Excel utilities ───────────────────────────────────────────────────

def _find_header_row(df_raw: pd.DataFrame, min_filled: int = 5) -> int:
    """Return index of first row that has at least min_filled non-null values."""
    for i, row in df_raw.iterrows():
        if row.notna().sum() >= min_filled:
            return int(i)
    return 0


def _load_excel_with_header(path: Path, sheet: str | int = 0,
                             min_filled: int = 5) -> pd.DataFrame:
    raw = pd.read_excel(path, sheet_name=sheet, header=None, dtype=str)
    hdr = _find_header_row(raw, min_filled)
    raw.columns = raw.iloc[hdr].astype(str).str.strip()
    df = raw.iloc[hdr + 1:].reset_index(drop=True)
    return df.dropna(how="all")


def _best_sheet(xl: pd.ExcelFile, keywords: list[str]) -> str:
    for name in xl.sheet_names:
        if any(kw.lower() in name.lower() for kw in keywords):
            return name
    # Fall back to the sheet with the most columns (skip narrow descriptor sheets)
    widest = max(xl.sheet_names, key=lambda s: pd.read_excel(xl, sheet_name=s, header=None, nrows=3).shape[1])
    return widest


def _find_col(df: pd.DataFrame, *patterns: str) -> str | None:
    """Return first column whose name matches any regex pattern."""
    for pat in patterns:
        rx = re.compile(pat, re.I)
        for col in df.columns:
            if rx.search(str(col)):
                return col
    return None


# ── HRRP supplemental (wide-format Excel) ───────────────────────────────────

# Regex patterns to identify condition and metric in a column name.
_COND_RX = {
    "ami":  re.compile(r"\bami\b|acute.myocardial|heart.attack", re.I),
    "hf":   re.compile(r"\bhf\b|heart.failure|congestive", re.I),
    "copd": re.compile(r"\bcopd\b|chronic.obstructive", re.I),
    "pn":   re.compile(r"\bpn\b|pneumonia", re.I),
    "cabg": re.compile(r"\bcabg\b|coronary.artery.bypass|bypass.graft", re.I),
    "tka":  re.compile(r"\b(?:tka|tha)\b|hip.knee|arthroplasty|knee.replac", re.I),
}
_METRIC_RX = {
    # peer_median_err must come before err — "Peer group median ERR" contains \berr\b
    "peer_median_err":   re.compile(r"peer.+median|median.+peer", re.I),
    "err":               re.compile(r"excess.readmission|excess.ratio|\berr\b", re.I),
    "drg_ratio":         re.compile(r"drg.+(?:ratio|weight|payment)|base.drg", re.I),
    "discharges":        re.compile(r"discharges?|number.of.dis", re.I),
    "penalty_indicator": re.compile(r"penalty.+(?:indicator|flag)|readmission.+indicator", re.I),
}


def _map_condition_columns(columns: list[str]) -> dict[tuple[str, str], str]:
    """
    Return {(condition_code, metric): column_name} for all recognizable
    condition-level columns in the supplemental file.
    """
    mapping: dict[tuple[str, str], str] = {}
    for col in columns:
        cond = next((c for c, rx in _COND_RX.items() if rx.search(col)), None)
        metric = next((m for m, rx in _METRIC_RX.items() if rx.search(col)), None)
        if cond and metric:
            key = (cond, metric)
            if key not in mapping:  # first match wins
                mapping[key] = col
    return mapping


def parse_supplemental(path: Path, fy: int, debug: bool = False) -> tuple[pd.DataFrame, pd.DataFrame]:
    """
    Parse the HRRP supplemental Excel file.

    Returns two DataFrames:
      penalties   — one row per hospital: fiscal_year, ccn, dual_proportion,
                    peer_group, neutrality_modifier, paf, penalty_pct
      conditions  — one row per (hospital, condition): fiscal_year, ccn,
                    condition_code, discharges, err, peer_median_err,
                    drg_ratio, penalty_indicator
    """
    xl = pd.ExcelFile(path)
    sheet = _best_sheet(xl, ["hrrp", "supplemental", "data", "table", "hospital", "fr fy", "final rule"])
    df = _load_excel_with_header(path, sheet=sheet, min_filled=6)

    if debug:
        print(f"\n  [debug] Sheet '{sheet}' columns ({len(df.columns)}):")
        for c in df.columns:
            print(f"    {c!r}")

    ccn_col  = _find_col(df, r"provider.?number", r"\bccn\b", r"facility.?id", r"provider.?id")
    name_col = _find_col(df, r"hospital.?name", r"facility.?name", r"provider.?name")
    state_col = _find_col(df, r"\bstate\b")
    dual_col = _find_col(df, r"dual.+proportion", r"dual.+eligible", r"proportion.+dual")
    pg_col   = _find_col(df, r"peer.?group")
    nm_col   = _find_col(df, r"neutrality.?modifier", r"\bneutrality\b")
    paf_col  = _find_col(df, r"payment.adjustment.factor", r"\bpaf\b")
    pen_col  = _find_col(df, r"penalty.+(?:reduction|percent|pct|%)", r"penalty.+rate",
                         r"payment.+(?:reduction|percent|pct)")

    cond_map = _map_condition_columns(list(df.columns))

    if debug:
        print(f"\n  [debug] Identified hospital-level columns:")
        for label, col in [("ccn", ccn_col), ("name", name_col), ("state", state_col),
                            ("dual", dual_col), ("peer_group", pg_col), ("neutrality", nm_col),
                            ("paf", paf_col), ("penalty_pct", pen_col)]:
            print(f"    {label:15s} → {col!r}")
        print(f"\n  [debug] Condition columns mapped ({len(cond_map)}):")
        for (cond, metric), col in sorted(cond_map.items()):
            print(f"    ({cond:4s}, {metric:20s}) → {col!r}")

    pen_rows, cond_rows = [], []
    for _, row in df.iterrows():
        raw_ccn = str(row.get(ccn_col, "")).strip().replace(".0", "")
        ccn = raw_ccn.zfill(6) if raw_ccn and raw_ccn != "nan" else None
        if not ccn or len(ccn) < 6:
            continue

        pen_rows.append({
            "fiscal_year":         fy,
            "ccn":                 ccn,
            "hospital_name":       _str(row.get(name_col)),
            "state":               _str(row.get(state_col)),
            "dual_proportion":     _num(row.get(dual_col)),
            "peer_group":          _int(row.get(pg_col)),
            "neutrality_modifier": _num(row.get(nm_col)),
            "paf":                 _num(row.get(paf_col)),
            "penalty_pct":         _num(row.get(pen_col)),
        })

        for (cond, metric), col in cond_map.items():
            val = row.get(col)
            cond_rows.append({
                "fiscal_year":    fy,
                "ccn":            ccn,
                "condition_code": cond,
                "metric":         metric,
                "value":          val,
            })

    penalties_df = pd.DataFrame(pen_rows)

    # Some CMS supplemental files express penalty_pct as a whole-percent (e.g. 1.2 = 1.2%)
    # rather than a decimal (0.012). Detect and normalize: HRRP max is 3%, so any median
    # above 0.05 indicates the column is in percent-scale.
    if not penalties_df.empty and "penalty_pct" in penalties_df.columns:
        median_pct = penalties_df["penalty_pct"].median()
        if median_pct is not None and median_pct > 0.05:
            penalties_df["penalty_pct"] = penalties_df["penalty_pct"] / 100
            penalties_df["paf"] = 1 - penalties_df["penalty_pct"]
            if debug:
                print(f"  [debug] penalty_pct was percent-scale (median={median_pct:.3f}); divided by 100")

    # Pivot condition rows → one row per (fy, ccn, condition_code)
    if cond_rows:
        cond_long = pd.DataFrame(cond_rows)
        cond_wide = (
            cond_long.pivot_table(
                index=["fiscal_year", "ccn", "condition_code"],
                columns="metric",
                values="value",
                aggfunc="first",
            )
            .reset_index()
        )
        cond_wide.columns.name = None
        for col in ["err", "peer_median_err", "drg_ratio"]:
            if col in cond_wide.columns:
                cond_wide[col] = pd.to_numeric(cond_wide[col], errors="coerce")
        if "discharges" in cond_wide.columns:
            cond_wide["discharges"] = pd.to_numeric(cond_wide["discharges"], errors="coerce")
        if "penalty_indicator" in cond_wide.columns:
            cond_wide["penalty_indicator"] = (
                cond_wide["penalty_indicator"].astype(str).str.strip().str.upper().str[:1]
                .replace({"N": "N", "Y": "Y"})
            )
            cond_wide.loc[~cond_wide["penalty_indicator"].isin(["Y", "N"]),
                          "penalty_indicator"] = None
        conditions_df = cond_wide
    else:
        conditions_df = pd.DataFrame()

    return penalties_df, conditions_df


# ── IPPS Final Rule impact file (wide-format Excel) ─────────────────────────

def parse_impact(path: Path, fy: int, debug: bool = False) -> pd.DataFrame:
    """
    Parse the IPPS Final Rule Impact File.

    Returns one row per hospital:
    fiscal_year, ccn, caseta, est_total_drg, medicare_percent
    """
    from .config import AVG_DRG_RATE

    xl = pd.ExcelFile(path)
    sheet = _best_sheet(xl, ["impact", "table", "fr", "ipps", "final"])
    df = _load_excel_with_header(path, sheet=sheet, min_filled=10)

    if debug:
        print(f"\n  [debug] Impact sheet '{sheet}' columns ({len(df.columns)}):")
        for c in list(df.columns)[:40]:
            print(f"    {c!r}")

    ccn_col    = _find_col(df, r"provider.?number", r"\bccn\b", r"prvdr.?num", r"prov.?num")
    caseta_col = _find_col(df, r"\bcaseta4\d?\b", r"case.mix.adj.*total", r"estimated.amount")
    medpct_col = _find_col(df, r"medicare.?percent", r"medicare.?pct", r"%.*medicare", r"medicare.*share")

    if not ccn_col:
        cols_sample = list(df.columns)[:30]
        raise ValueError(
            f"Could not find CCN column in FY{fy} impact file. "
            f"First 30 columns: {cols_sample}"
        )
    if not caseta_col:
        print(f"  [warn] CASETA column not found in FY{fy} impact file — est_total_drg will be null")

    if debug:
        print(f"\n  [debug] Impact column mapping: ccn={ccn_col!r}, caseta={caseta_col!r}, medpct={medpct_col!r}")

    records = []
    for _, row in df.iterrows():
        raw = str(row.get(ccn_col, "")).strip().replace(".0", "")
        ccn = raw.zfill(6) if raw and raw != "nan" and raw != "0" else None
        if not ccn or len(ccn) < 6:
            continue
        caseta = _num(row.get(caseta_col)) if caseta_col else None
        records.append({
            "fiscal_year":     fy,
            "ccn":             ccn,
            "caseta":          caseta,
            "est_total_drg":   round(caseta * AVG_DRG_RATE) if caseta is not None else None,
            "medicare_percent": _num(row.get(medpct_col)) if medpct_col else None,
        })

    return pd.DataFrame(records)


# ── helpers ──────────────────────────────────────────────────────────────────

def _num(v) -> float | None:
    if v is None:
        return None
    try:
        s = str(v).replace(",", "").replace("%", "").strip()
        return float(s) if s not in ("", "nan", "N/A", "-") else None
    except (ValueError, TypeError):
        return None


def _int(v) -> int | None:
    n = _num(v)
    return int(n) if n is not None else None


def _str(v) -> str | None:
    if v is None:
        return None
    s = str(v).strip()
    return s if s not in ("", "nan", "None") else None
