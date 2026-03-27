#!/usr/bin/env python3
import argparse
import json
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path

import requests

PROJECT_ROOT = Path(__file__).parent.parent
sys.path.append(str(PROJECT_ROOT))

# Import downloader from existing script
from scripts.download_nse_data import (
    NSEDataDownloader,
    build_database,
    download_stock,
    setup_directories,
)

ETF_LIST_FILE = PROJECT_ROOT / "data" / "stock_lists" / "all_nse_etfs.json"
INFO_DIR = PROJECT_ROOT / "data" / "stock_info"
PRICE_DIR = PROJECT_ROOT / "data" / "prices"

FALLBACK_ETFS = [
    {"symbol": "NIFTYBEES", "name": "Nippon India ETF Nifty 50", "category": "Index ETF"},
    {"symbol": "BANKBEES", "name": "Nippon India ETF Bank BeES", "category": "Banking ETF"},
    {"symbol": "GOLDBEES", "name": "Nippon India ETF Gold BeES", "category": "Commodity ETF"},
    {"symbol": "LIQUIDBEES", "name": "Nippon India ETF Liquid BeES", "category": "Debt ETF"},
    {"symbol": "ITBEES", "name": "Nippon India ETF Nifty IT", "category": "Sector ETF"},
    {"symbol": "CPSEETF", "name": "CPSE ETF", "category": "PSU ETF"},
    {"symbol": "JUNIORBEES", "name": "Nippon India ETF Junior BeES", "category": "Index ETF"},
    {"symbol": "MON100", "name": "Motilal Oswal Nasdaq 100 ETF", "category": "International ETF"},
    {"symbol": "NETFIT", "name": "Nippon India ETF Nifty IT", "category": "Sector ETF"},
    {"symbol": "PHARMABEES", "name": "Nippon India ETF Nifty Pharma", "category": "Sector ETF"},
    {"symbol": "PSUBNKBEES", "name": "Nippon India ETF PSU Bank BeES", "category": "Banking ETF"},
]


def normalize_etf_record(raw: dict) -> dict | None:
    symbol = (raw.get("symbol") or "").strip().upper()
    meta = raw.get("meta") or {}
    if not symbol:
        return None

    name = (
        raw.get("name")
        or raw.get("schemeName")
        or raw.get("companyName")
        or meta.get("companyName")
        or raw.get("underlying")
        or symbol
    )
    category = raw.get("category") or raw.get("assetClass") or raw.get("asset_class") or "ETF"
    if (not category or category == "ETF") and meta.get("industry"):
        category = meta.get("industry")
    issuer = raw.get("issuerName") or raw.get("amc") or raw.get("issuer") or "Unknown"

    rec = {
        "symbol": symbol,
        "name": str(name).strip(),
        "category": str(category).strip(),
        "issuer": str(issuer).strip(),
        "instrument_type": "ETF",
    }

    # Keep optional NSE metadata when present
    for key in ("isin", "series", "underlying", "aum", "expenseRatio", "lotSize"):
        if raw.get(key) is not None:
            rec[key] = raw.get(key)
    if meta.get("isin") and "isin" not in rec:
        rec["isin"] = meta.get("isin")
    if meta.get("listingDate"):
        rec["listingDate"] = meta.get("listingDate")
    if raw.get("nav") is not None:
        rec["nav"] = raw.get("nav")
    return rec


def get_etf_universe(downloader: NSEDataDownloader) -> list[dict]:
    print("Fetching ETF universe from NSE...")
    try:
        session = requests.Session()
        session.headers.update({
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "application/json, text/plain, */*",
            "Referer": "https://www.nseindia.com/market-data/exchange-traded-funds-etf",
            "X-Requested-With": "XMLHttpRequest",
        })
        request_headers = {
            "Accept": "application/json, text/plain, */*",
            "Referer": "https://www.nseindia.com/market-data/exchange-traded-funds-etf",
            "X-Requested-With": "XMLHttpRequest",
        }
        response = session.get(
            "https://www.nseindia.com/api/etf",
            timeout=20,
            headers=request_headers,
        )
        if response.status_code == 200:
            payload = response.json()
            data = payload.get("data", [])
            etfs: list[dict] = []
            for item in data:
                rec = normalize_etf_record(item or {})
                if rec:
                    etfs.append(rec)

            # De-duplicate by symbol while preserving first occurrence.
            seen = set()
            deduped = []
            for rec in etfs:
                sym = rec["symbol"]
                if sym in seen:
                    continue
                seen.add(sym)
                deduped.append(rec)

            print(f"Found {len(deduped)} ETFs from NSE.")
            return deduped
        print(f"Failed to fetch ETF list. HTTP {response.status_code}")
    except Exception as exc:
        print(f"Error fetching ETF list: {exc}")

    print("Falling back to built-in ETF list.")
    return FALLBACK_ETFS.copy()


def save_etf_list(etfs: list[dict]) -> None:
    ETF_LIST_FILE.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "fetched_at": datetime.now().isoformat(),
        "count": len(etfs),
        "etfs": etfs,
    }
    with open(ETF_LIST_FILE, "w") as f:
        json.dump(payload, f, indent=2)
    print(f"Saved ETF list to: {ETF_LIST_FILE}")


def enrich_info_file(symbol: str, etf_meta: dict) -> None:
    info_path = INFO_DIR / f"{symbol}.json"
    merged = {}
    if info_path.exists():
        try:
            merged = json.loads(info_path.read_text())
        except Exception:
            merged = {}

    merged.setdefault("symbol", symbol)
    merged["name"] = etf_meta.get("name") or merged.get("name") or symbol
    merged["sector"] = merged.get("sector") if merged.get("sector") not in (None, "", "Unknown") else "ETF"
    merged["industry"] = etf_meta.get("category") or merged.get("industry") or "ETF"
    merged["instrument_type"] = "ETF"
    merged["etf_category"] = etf_meta.get("category", "ETF")
    merged["issuer"] = etf_meta.get("issuer", merged.get("issuer", "Unknown"))
    merged["etf_list_synced_at"] = datetime.now().isoformat()
    merged["source"] = merged.get("source", "nse_india")

    if etf_meta.get("isin"):
        merged["isin"] = etf_meta["isin"]

    info_path.write_text(json.dumps(merged, indent=2))


def download_etf_history_yfinance(symbol: str, years: int = 5) -> dict:
    """
    ETF fallback downloader using Yahoo Finance.
    Tries NSE/BSE suffixes and stores normalized parquet in data/prices.
    """
    result = {
        "success": False,
        "price_records": 0,
        "source": None,
        "error": None,
    }

    try:
        import pandas as pd
        import yfinance as yf
    except Exception as exc:
        result["error"] = f"yfinance dependencies unavailable: {exc}"
        return result

    end_date = datetime.now() + timedelta(days=1)
    start_date = datetime.now() - timedelta(days=365 * years + 14)
    candidates = [f"{symbol}.NS", symbol, f"{symbol}.BO"]
    last_error = None

    for ticker in candidates:
        try:
            df = yf.download(
                ticker,
                start=start_date.strftime("%Y-%m-%d"),
                end=end_date.strftime("%Y-%m-%d"),
                interval="1d",
                auto_adjust=False,
                progress=False,
                threads=False,
            )
        except Exception as exc:
            last_error = str(exc)
            continue

        if df is None or df.empty:
            continue

        # yfinance may return MultiIndex columns depending on version/options.
        if hasattr(df.columns, "nlevels") and df.columns.nlevels > 1:
            df.columns = [str(col[0]) for col in df.columns]

        colmap = {str(c).lower(): c for c in df.columns}
        required = {"open", "high", "low", "close", "volume"}
        if not required.issubset(colmap.keys()):
            last_error = "missing OHLCV columns in yfinance payload"
            continue

        frame = pd.DataFrame({
            "date": pd.to_datetime(df.index),
            "open": pd.to_numeric(df[colmap["open"]], errors="coerce"),
            "high": pd.to_numeric(df[colmap["high"]], errors="coerce"),
            "low": pd.to_numeric(df[colmap["low"]], errors="coerce"),
            "close": pd.to_numeric(df[colmap["close"]], errors="coerce"),
            "volume": pd.to_numeric(df[colmap["volume"]], errors="coerce").fillna(0),
        })

        frame = frame.dropna(subset=["date", "open", "high", "low", "close"])
        if frame.empty:
            continue

        frame["date"] = frame["date"].dt.tz_localize(None)
        frame["volume"] = frame["volume"].astype("int64", errors="ignore")
        frame["symbol"] = symbol
        frame["source"] = f"yfinance:{ticker}"
        frame = frame.sort_values("date").drop_duplicates(subset=["date"], keep="last")

        price_file = PRICE_DIR / f"{symbol}.parquet"
        frame[["date", "open", "high", "low", "close", "volume", "symbol", "source"]].to_parquet(
            price_file,
            index=False,
        )

        result["success"] = True
        result["price_records"] = int(len(frame))
        result["source"] = f"yfinance:{ticker}"
        return result

    result["error"] = last_error or "No data found in yfinance"
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="Download NSE ETF data and build ETF listing")
    parser.add_argument("--years", type=int, default=5, help="Years of history per ETF")
    parser.add_argument("--metadata-only", action="store_true", help="Only refresh ETF list file")
    parser.add_argument("--limit", type=int, default=0, help="Limit number of ETFs (for testing)")
    parser.add_argument("--skip-db", action="store_true", help="Skip database rebuild")
    parser.add_argument("--skip-existing", action="store_true", help="Skip ETF symbols that already have price file")
    args = parser.parse_args()

    setup_directories()
    downloader = NSEDataDownloader()

    etfs = get_etf_universe(downloader)
    if args.limit and args.limit > 0:
        etfs = etfs[: args.limit]
        print(f"Using limited ETF set: {len(etfs)}")

    if not etfs:
        print("No ETFs found.")
        return

    save_etf_list(etfs)

    if args.metadata_only:
        print("Metadata-only mode enabled; skipping price/history downloads.")
        return

    print(f"Starting ETF data download for {len(etfs)} symbols ({args.years} years)...")
    start_time = time.time()
    completed = 0
    failed = 0
    symbols_with_records = 0

    for idx, etf in enumerate(etfs, start=1):
        symbol = etf["symbol"]
        print(f"[{idx}/{len(etfs)}] {symbol} ...")

        if args.skip_existing and (PRICE_DIR / f"{symbol}.parquet").exists():
            enrich_info_file(symbol, etf)
            completed += 1
            symbols_with_records += 1
            print(f"  ↷ {symbol}: existing price file, skipped")
            continue

        result = download_stock(symbol, downloader, years=args.years)
        if not result.get("success") or int(result.get("price_records", 0)) <= 0:
            yf_result = download_etf_history_yfinance(symbol, years=args.years)
            if yf_result.get("success"):
                result = {
                    "success": True,
                    "price_records": yf_result.get("price_records", 0),
                    "source": yf_result.get("source", "yfinance"),
                    "error": None,
                }
            else:
                result["error"] = result.get("error") or yf_result.get("error")
        enrich_info_file(symbol, etf)

        if result.get("success"):
            completed += 1
            if int(result.get("price_records", 0)) > 0:
                symbols_with_records += 1
            print(f"  ✓ {symbol}: {result.get('price_records', 0)} records ({result.get('source', 'unknown')})")
        else:
            failed += 1
            print(f"  ✗ {symbol}: {result.get('error', 'Unknown error')}")

        # Conservative delay to respect NSE rate limits.
        time.sleep(0.35)

    elapsed = time.time() - start_time
    print("\nETF download complete")
    print(f"  Success: {completed}")
    print(f"  Failed: {failed}")
    print(f"  With price records: {symbols_with_records}")
    print(f"  Time: {elapsed/60:.1f} min")

    if not args.skip_db:
        print("Rebuilding local DB...")
        build_database()
        print("DB rebuild complete.")


if __name__ == "__main__":
    main()
