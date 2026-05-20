#!/usr/bin/env python3
"""
HRRP data pipeline — fetch, parse, normalize, and export CMS source files.

Usage
-----
  python run_pipeline.py                  # FY2026: fetch + process + export app data
  python run_pipeline.py --fy 2024        # single year (impact file only)
  python run_pipeline.py --all            # all years with known URLs
  python run_pipeline.py --skip-fetch     # reuse cached raw files
  python run_pipeline.py --export-only    # regenerate app JSON/JS from existing DB
  python run_pipeline.py --debug          # verbose column-detection output
  python run_pipeline.py --fy 2026 --debug --skip-fetch

Outputs
-------
  data/raw/{fy}/          raw downloaded files (gitignored)
  data/processed/*.csv    normalized tables (committed)
  data/hrrp.db            SQLite database (gitignored)
  data/processed/cms_app_data.json   app-ready JSON
  src/cmsData.js          ES module for the React app
"""

import argparse
import sys
from pathlib import Path

from pipeline.config import FISCAL_YEARS, DATA_RAW, DATA_PROCESSED, DB_PATH
from pipeline.fetch import fetch_all
from pipeline.parse import parse_hrrp_results, parse_supplemental, parse_impact
from pipeline.normalize import build_and_write
from pipeline.export import export_app_data, export_history_data


def process_year(fy: int, raw_dir: Path, skip_fetch: bool, debug: bool) -> None:
    urls = FISCAL_YEARS.get(fy, {})
    if not urls:
        print(f"[skip] FY{fy} — no URLs configured")
        return

    # ── 1. Fetch ────────────────────────────────────────────────────────────
    if skip_fetch:
        print(f"\n── FY{fy}: using cached raw files in {raw_dir}")
    else:
        fetch_all(fy, raw_dir)

    # ── 2. Parse ─────────────────────────────────────────────────────────────
    print(f"\n── FY{fy}: parsing source files ────────────────────────────────")

    hrrp_results_df = None
    csv_path = raw_dir / f"hrrp_results_fy{fy}.csv"
    if csv_path.exists():
        print(f"  Parsing HRRP results CSV...")
        hrrp_results_df = parse_hrrp_results(csv_path, fy)
        print(f"  → {len(hrrp_results_df):,} rows")

    penalties_df, conditions_df = None, None
    supp_excel = next(
        (f for f in raw_dir.iterdir()
         if f.suffix.lower() in (".xlsx", ".xls") and "supplemental" in f.name.lower()),
        None,
    )
    if supp_excel:
        print(f"  Parsing supplemental: {supp_excel.name}")
        penalties_df, conditions_df = parse_supplemental(supp_excel, fy, debug=debug)
        print(f"  → {len(penalties_df):,} hospital penalty rows")
        print(f"  → {len(conditions_df):,} condition-detail rows")
    else:
        print(f"  [skip] No supplemental Excel found in {raw_dir}")

    impact_df = None
    impact_excel = next(
        (f for f in raw_dir.iterdir()
         if f.suffix.lower() in (".xlsx", ".xls") and "impact" in f.name.lower()),
        None,
    )
    if impact_excel:
        print(f"  Parsing impact file: {impact_excel.name}")
        impact_df = parse_impact(impact_excel, fy, debug=debug)
        print(f"  → {len(impact_df):,} hospital financial rows")
    else:
        print(f"  [skip] No impact Excel found in {raw_dir}")

    # ── 3. Normalize + write ─────────────────────────────────────────────────
    build_and_write(
        fy=fy,
        hrrp_results_df=hrrp_results_df,
        penalties_df=penalties_df,
        conditions_df=conditions_df,
        impact_df=impact_df,
        out_dir=DATA_PROCESSED,
        db_path=DB_PATH,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="HRRP data pipeline")
    parser.add_argument("--fy",          type=int, default=2026,
                        help="Fiscal year to process (default: 2026)")
    parser.add_argument("--all",         action="store_true",
                        help="Process all configured fiscal years")
    parser.add_argument("--skip-fetch",  action="store_true",
                        help="Skip downloading; use existing raw files")
    parser.add_argument("--export-only", action="store_true",
                        help="Only regenerate app JSON/JS from existing DB")
    parser.add_argument("--debug",       action="store_true",
                        help="Print column-detection details for Excel parsers")
    args = parser.parse_args()

    if args.export_only:
        print("\n── Exporting app data from existing DB ──────────────────────")
        export_app_data(DB_PATH)
        export_history_data(DB_PATH)
        return

    years = sorted(FISCAL_YEARS.keys(), reverse=True) if args.all else [args.fy]
    for fy in years:
        raw_dir = DATA_RAW / str(fy)
        process_year(fy, raw_dir, args.skip_fetch, args.debug)

    # Export app data after processing (uses latest FY with supplemental data)
    print("\n── Exporting app data ───────────────────────────────────────────")
    if DB_PATH.exists():
        export_app_data(DB_PATH)
        export_history_data(DB_PATH)
    else:
        print("  [skip] DB not found — run without --skip-fetch first")

    print("\n✓ Done")


if __name__ == "__main__":
    main()
