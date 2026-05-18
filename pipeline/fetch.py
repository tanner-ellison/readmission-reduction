"""Download raw source files from CMS and save to data/raw/{fy}/."""

import zipfile
from pathlib import Path

import requests

from .config import DATA_RAW, FISCAL_YEARS

_HEADERS = {"User-Agent": "hrrp-pipeline/1.0 (github.com/hrrp-calculator)"}


def _get(url: str, label: str, timeout: int = 120) -> requests.Response:
    print(f"  ↓ {label}")
    r = requests.get(url, headers=_HEADERS, timeout=timeout, stream=True)
    r.raise_for_status()
    return r


def _download_file(url: str, dest: Path, label: str) -> Path:
    if dest.exists():
        print(f"  [cached] {dest.name}")
        return dest
    r = _get(url, label)
    dest.write_bytes(r.content)
    print(f"  → saved {dest.stat().st_size / 1024:.0f} KB → {dest.name}")
    return dest


def _extract_zip(zip_path: Path, out_dir: Path) -> list[Path]:
    extracted = []
    with zipfile.ZipFile(zip_path) as z:
        for name in z.namelist():
            if name.endswith("/"):
                continue
            dest = out_dir / Path(name).name  # flatten — no nested dirs
            if not dest.exists():
                dest.write_bytes(z.read(name))
            extracted.append(dest)
    return extracted


def download_hrrp_results(fy: int, raw_dir: Path) -> Path | None:
    """Paginate the data.cms.gov API and write all records to a CSV."""
    import pandas as pd

    urls = FISCAL_YEARS.get(fy, {})
    api_base = urls.get("hrrp_results_api")
    if not api_base:
        print(f"  [skip] No HRRP results API URL configured for FY{fy}")
        return None

    out = raw_dir / f"hrrp_results_fy{fy}.csv"
    if out.exists():
        print(f"  [cached] {out.name}")
        return out

    limit, offset, rows = 1000, 0, []
    while True:
        print(f"  ↓ HRRP results FY{fy} (offset {offset})")
        r = requests.post(
            api_base,
            json={"limit": limit, "offset": offset},
            headers=_HEADERS,
            timeout=120,
        )
        r.raise_for_status()
        data = r.json()
        batch = data.get("results", data.get("data", []))
        rows.extend(batch)
        total = int(data.get("count", data.get("total", len(rows))))
        offset += limit
        if not batch or offset >= total:
            break

    df = pd.DataFrame(rows)
    df.to_csv(out, index=False)
    print(f"  → {len(df):,} rows → {out.name}")
    return out


def download_zip_source(url: str, label: str, raw_dir: Path) -> list[Path]:
    """Download a ZIP and extract contents, returning list of extracted paths."""
    zip_path = raw_dir / f"{label}.zip"
    _download_file(url, zip_path, label)
    extracted = _extract_zip(zip_path, raw_dir)
    print(f"  → extracted: {[p.name for p in extracted]}")
    return extracted


def fetch_all(fy: int, raw_dir: Path | None = None) -> dict:
    """Download all available source files for the given fiscal year."""
    raw_dir = raw_dir or (DATA_RAW / str(fy))
    raw_dir.mkdir(parents=True, exist_ok=True)

    urls = FISCAL_YEARS.get(fy, {})
    if not urls:
        raise ValueError(f"No URLs configured for FY{fy}. Add an entry to pipeline/config.py.")

    paths: dict[str, list[Path] | Path | None] = {}
    print(f"\n── FY{fy}: fetching source files ─────────────────────────────")

    if "hrrp_results_api" in urls:
        paths["hrrp_results_csv"] = download_hrrp_results(fy, raw_dir)

    if "impact_zip" in urls:
        paths["impact_files"] = download_zip_source(
            urls["impact_zip"], f"impact_fy{fy}", raw_dir
        )

    if "supplemental_zip" in urls:
        paths["supplemental_files"] = download_zip_source(
            urls["supplemental_zip"], f"supplemental_fy{fy}", raw_dir
        )

    return paths
