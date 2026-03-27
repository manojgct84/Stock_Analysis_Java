import json
from pathlib import Path
import sys
import os

# Add the current directory to sys.path so that we can import from src
PROJECT_ROOT = Path(__file__).parent
sys.path.append(str(PROJECT_ROOT))

# Load the target module
from importlib.machinery import SourceFileLoader
dal_path = str(PROJECT_ROOT / "2-download_all_stocks.py")
dal = SourceFileLoader("dal", dal_path).load_module()

missing_file = PROJECT_ROOT / "data/stock_lists/missing_live_symbols.json"
with open(missing_file) as f:
    data = json.load(f)

items = data.get("items", [])
symbols = [{'symbol': s} for s in items]

print(f"Loaded {len(symbols)} symbols. Starting parallel download...")
# Set workers high enough for speed but low enough to avoid aggressive rate limiting
dal.download_all(symbols, workers=5, resume=True, include_financials=False)

print("Rebuilding database...")
dal.build_database()
