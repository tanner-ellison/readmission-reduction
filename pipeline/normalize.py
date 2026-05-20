"""
Build normalized tables from parsed DataFrames, write CSVs and SQLite.

Schema
------
hospitals              — master facility list (ccn, name, state)
conditions             — reference: condition codes, labels, measure IDs
peer_groups            — reference: quintile definitions
hrrp_results           — long-format readmission data from data.cms.gov API
hrrp_penalties         — hospital-level penalty data from supplemental file
hrrp_condition_detail  — per-condition ERR/peer-median/DRG from supplemental
ipps_financials        — CASETA / DRG payment estimates from impact file
"""

import sqlite3
from pathlib import Path

import pandas as pd

from .config import CONDITIONS, PEER_GROUPS, DATA_PROCESSED, DB_PATH


# ── reference tables (static, derived from config) ───────────────────────────

def build_reference_tables() -> dict[str, pd.DataFrame]:
    return {
        "conditions": pd.DataFrame(CONDITIONS),
        "peer_groups": pd.DataFrame(PEER_GROUPS),
    }


# ── merge helpers ─────────────────────────────────────────────────────────────

def build_hospitals(
    hrrp_results: pd.DataFrame | None,
    penalties: pd.DataFrame | None,
) -> pd.DataFrame:
    """Combine all hospital name/state info and deduplicate by CCN."""
    frames = []
    for df, name_col, state_col in [
        (hrrp_results, "hospital_name", "state"),
        (penalties,    "hospital_name", "state"),
    ]:
        if df is not None and not df.empty:
            sub = df[["ccn", name_col, state_col]].copy()
            sub = sub.rename(columns={name_col: "hospital_name", state_col: "state"})
            frames.append(sub)

    if not frames:
        return pd.DataFrame(columns=["ccn", "hospital_name", "state"])

    combined = pd.concat(frames, ignore_index=True)
    # Prefer rows with more complete data
    combined = combined.sort_values(
        ["hospital_name", "state"],
        key=lambda s: s.notna().astype(int),
        ascending=False,
    )
    return combined.drop_duplicates(subset="ccn", keep="first").reset_index(drop=True)


# ── write outputs ─────────────────────────────────────────────────────────────

def write_csvs(tables: dict[str, pd.DataFrame], out_dir: Path = DATA_PROCESSED) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, df in tables.items():
        if df is None or df.empty:
            print(f"  [skip] {name} (empty)")
            continue
        path = out_dir / f"{name}.csv"
        df.to_csv(path, index=False)
        print(f"  → {path.name}  ({len(df):,} rows)")


_CREATE_STATEMENTS = {
    "hospitals": """
        CREATE TABLE IF NOT EXISTS hospitals (
            ccn            TEXT PRIMARY KEY,
            hospital_name  TEXT,
            state          TEXT
        )""",
    "conditions": """
        CREATE TABLE IF NOT EXISTS conditions (
            code     TEXT PRIMARY KEY,
            label    TEXT,
            full     TEXT,
            measure  TEXT
        )""",
    "peer_groups": """
        CREATE TABLE IF NOT EXISTS peer_groups (
            "group"   INTEGER PRIMARY KEY,
            label     TEXT,
            dual_min  REAL,
            dual_max  REAL
        )""",
    "hrrp_results": """
        CREATE TABLE IF NOT EXISTS hrrp_results (
            fiscal_year    INTEGER,
            ccn            TEXT,
            condition_code TEXT,
            measure_name   TEXT,
            discharges     REAL,
            err            REAL,
            predicted_rate REAL,
            expected_rate  REAL,
            readmissions   TEXT,
            start_date     TEXT,
            end_date       TEXT,
            PRIMARY KEY (fiscal_year, ccn, condition_code)
        )""",
    "hrrp_penalties": """
        CREATE TABLE IF NOT EXISTS hrrp_penalties (
            fiscal_year          INTEGER,
            ccn                  TEXT,
            dual_proportion      REAL,
            peer_group           INTEGER,
            neutrality_modifier  REAL,
            paf                  REAL,
            penalty_pct          REAL,
            PRIMARY KEY (fiscal_year, ccn)
        )""",
    "hrrp_condition_detail": """
        CREATE TABLE IF NOT EXISTS hrrp_condition_detail (
            fiscal_year       INTEGER,
            ccn               TEXT,
            condition_code    TEXT,
            discharges        REAL,
            err               REAL,
            peer_median_err   REAL,
            drg_ratio         REAL,
            penalty_indicator TEXT,
            PRIMARY KEY (fiscal_year, ccn, condition_code)
        )""",
    "ipps_financials": """
        CREATE TABLE IF NOT EXISTS ipps_financials (
            fiscal_year      INTEGER,
            ccn              TEXT,
            caseta           REAL,
            est_total_drg    REAL,
            medicare_percent REAL,
            PRIMARY KEY (fiscal_year, ccn)
        )""",
}

_INDEXES = [
    "CREATE INDEX IF NOT EXISTS idx_hrrp_results_ccn    ON hrrp_results (ccn)",
    "CREATE INDEX IF NOT EXISTS idx_hrrp_results_fy     ON hrrp_results (fiscal_year)",
    "CREATE INDEX IF NOT EXISTS idx_penalties_ccn       ON hrrp_penalties (ccn)",
    "CREATE INDEX IF NOT EXISTS idx_cond_detail_ccn     ON hrrp_condition_detail (ccn)",
    "CREATE INDEX IF NOT EXISTS idx_ipps_ccn            ON ipps_financials (ccn)",
]


_FY_KEYED_TABLES = {"hrrp_results", "hrrp_penalties", "hrrp_condition_detail", "ipps_financials"}


def write_sqlite(
    tables: dict[str, pd.DataFrame],
    fy: int | None = None,
    db_path: Path = DB_PATH,
) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(db_path)
    try:
        for table_name, create_sql in _CREATE_STATEMENTS.items():
            con.execute(create_sql)
        for idx_sql in _INDEXES:
            con.execute(idx_sql)

        for name, df in tables.items():
            if df is None or df.empty:
                continue
            if name not in _CREATE_STATEMENTS:
                continue
            # Filter to only columns defined in the schema (extra DataFrame columns are dropped)
            schema_cols = [
                row[1] for row in con.execute(f"PRAGMA table_info({name})").fetchall()
            ]
            df_filtered = df[[c for c in schema_cols if c in df.columns]]

            if name in ("conditions", "peer_groups"):
                # Static reference tables — clear before re-inserting to avoid PK conflicts
                con.execute(f"DELETE FROM {name}")
            elif name == "hospitals":
                # Master facility list — only insert CCNs not already present
                existing = {row[0] for row in con.execute("SELECT ccn FROM hospitals")}
                df_filtered = df_filtered[~df_filtered["ccn"].isin(existing)]
                if df_filtered.empty:
                    print(f"  → SQLite {name}  (0 new rows)")
                    continue
            elif name in _FY_KEYED_TABLES and fy is not None:
                # Year-keyed data — remove existing rows for this FY before re-inserting
                con.execute(f"DELETE FROM {name} WHERE fiscal_year = ?", (fy,))

            df_filtered.to_sql(name, con, if_exists="append", index=False,
                               method="multi", chunksize=500)
            print(f"  → SQLite {name}  ({len(df_filtered):,} rows)")

        con.commit()
    finally:
        con.close()


def build_and_write(
    fy: int,
    hrrp_results_df: pd.DataFrame | None = None,
    penalties_df: pd.DataFrame | None = None,
    conditions_df: pd.DataFrame | None = None,
    impact_df: pd.DataFrame | None = None,
    out_dir: Path = DATA_PROCESSED,
    db_path: Path = DB_PATH,
) -> dict[str, pd.DataFrame]:
    """Assemble all normalized tables and write CSVs + SQLite."""
    ref = build_reference_tables()
    hospitals = build_hospitals(hrrp_results_df, penalties_df)

    tables = {
        **ref,
        "hospitals":             hospitals,
        "hrrp_results":          hrrp_results_df,
        "hrrp_penalties":        penalties_df,
        "hrrp_condition_detail": conditions_df,
        "ipps_financials":       impact_df,
    }

    print(f"\n── FY{fy}: writing processed outputs ──────────────────────────")
    print("  CSVs:")
    write_csvs(tables, out_dir)
    print("  SQLite:")
    write_sqlite(tables, fy=fy, db_path=db_path)

    return tables
