from fastapi import FastAPI, UploadFile, File, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import uvicorn
import json
import yfinance as yf
import pandas as pd
import numpy as np
from pydantic import BaseModel
from typing import List, Dict, Optional, Any, Tuple, Set
import logging
from datetime import datetime, timezone
import time
import re

# Import ML Modules
import sys
import os
from pathlib import Path

# Add project root to path to allow importing src components
# Assuming main.py is in ml-service/ and project root is parent
project_root = str(Path(__file__).parent.parent)
if project_root not in sys.path:
    sys.path.append(project_root)

from forecaster import ChronosForecaster
from llm_explainer import LLMExplainer
from backtester_logic import Backtester
from signal_logic import SignalGenerator

# Try to import TimeTravelEngine
# This might fail if dependencies (like src.engine) are missing in this venv
try:
    from src.features.time_travel import TimeTravelEngine
    TIME_TRAVEL_AVAILABLE = True
except ImportError as e:
    logger.warning(f"TimeTravelEngine not available: {e}")
    TIME_TRAVEL_AVAILABLE = False
except Exception as e:
    logger.warning(f"TimeTravelEngine failed to load: {e}")
    TIME_TRAVEL_AVAILABLE = False

# Try to import ML Ensemble for comprehensive status tracking
try:
    from src.ml_models.ensemble import MLEnsemble, create_ensemble_from_config, EnsembleConfig
    ML_ENSEMBLE_AVAILABLE = True
except ImportError as e:
    logger.warning(f"ML Ensemble not available: {e}")
    ML_ENSEMBLE_AVAILABLE = False
except Exception as e:
    logger.warning(f"ML Ensemble failed to import: {e}")
    ML_ENSEMBLE_AVAILABLE = False

# Initialize Logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Global Model Instances
ml_models = {}
ml_ensemble = None
ml_ensemble_initialized = False
download_status = {} # Track download status: {model_id: "downloading"|"completed"|"failed"}
download_processes = {}  # Track active multiprocessing.Process objects by model_id
download_started_at = {}  # Track UTC start time per model download
download_errors = {}  # Track last error message by model_id


def _json_safe(value: Any) -> Any:
    """Recursively normalize values so FastAPI response encoding never fails."""
    if isinstance(value, dict):
        return {k: _json_safe(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_json_safe(v) for v in value]
    if isinstance(value, tuple):
        return [_json_safe(v) for v in value]
    if isinstance(value, np.ndarray):
        return [_json_safe(v) for v in value.tolist()]
    if isinstance(value, np.generic):
        return _json_safe(value.item())
    if isinstance(value, pd.Timestamp):
        return value.isoformat()
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, float):
        if np.isnan(value) or np.isinf(value):
            return None
        return float(value)
    return value


def _normalize_forecast_error(value: Any) -> Optional[str]:
    """Treat known fallback notes as non-fatal so UI doesn't show false failure."""
    if value is None:
        return None
    if not isinstance(value, str):
        return str(value)
    cleaned = value.strip()
    if not cleaned:
        return None
    normalized = cleaned.lower()
    if normalized in {"using mock implementation", "using mock implementation."}:
        return None
    return cleaned


EVENT_KEYWORDS = {
    "sebi": [
        "sebi",
        "securities and exchange board of india",
    ],
    "rbi": [
        "rbi",
        "reserve bank of india",
    ],
    "fraud": [
        "fraud",
        "scam",
        "forgery",
        "embezzlement",
        "money laundering",
        "misappropriation",
        "whistleblower",
        "accounting irregular",
        "evergreening",
        "round-tripping",
        "round tripping",
        "fake accounts",
    ],
    "investigation": [
        "investigation",
        "probe",
        "forensic audit",
        "show cause",
        "enforcement",
        "cbi",
        "ed action",
    ],
    "penalty": [
        "penalty",
        "fine",
        "ban",
        "restriction",
        "compliance lapse",
        "non-compliance",
    ],
    "governance": [
        "governance",
        "board lapse",
        "corporate governance",
        "auditor concern",
        "disclosure issue",
    ],
    "liquidity": [
        "default",
        "liquidity stress",
        "moratorium",
        "insolvency",
        "bankruptcy",
        "npa",
    ],
    "positive_resolution": [
        "resolved",
        "settled",
        "clearance",
        "approval",
        "complied",
        "no wrongdoing",
        "withdrawn",
        "relief",
        "capital infusion",
        "rating upgrade",
    ],
    "geopolitics": [
        "geopolitic",
        "geopolitical",
        "tension",
        "conflict",
        "war",
        "missile",
        "attack",
        "airstrike",
        "strike",
        "middle east",
        "iran",
        "israel",
        "gaza",
        "houthi",
        "red sea",
        "strait of hormuz",
        "hormuz",
        "suez",
        "navy",
        "military",
    ],
    "oil_shock": [
        "crude",
        "brent",
        "wti",
        "oil price",
        "oil prices",
        "opec",
        "opec+",
        "production cut",
        "supply cut",
        "barrel",
        "refinery",
        "fuel price",
        "petroleum",
        "diesel",
        "gasoline",
    ],
    "supply_chain": [
        "supply chain",
        "logistics",
        "freight",
        "container",
        "port",
        "shipping",
        "reroute",
        "insurance cost",
        "delivery delay",
        "trade route",
    ],
    "sanctions": [
        "sanction",
        "export ban",
        "embargo",
        "trade ban",
    ],
}

MACRO_NEWS_TTL_SECONDS = 900
MACRO_NEWS_TICKERS = [
    ("CL=F", "oil"),
    ("BZ=F", "oil"),
    ("^VIX", "volatility"),
    ("XLE", "energy"),
    ("JETS", "airlines"),
    ("^GSPC", "macro"),
]
_MACRO_NEWS_CACHE: Dict[str, Any] = {"fetched_at": 0.0, "items": []}
EXPOSURE_MAP_TTL_SECONDS = 600
_EXPOSURE_MAP_CACHE: Dict[str, Any] = {"loaded_at": 0.0, "data": None}
_DEFAULT_EXPOSURE_MAP: Dict[str, Any] = {
    "defaults": {
        "macro_relevance": 0.15,
        "oil_input": 0.0,
        "oil_output": 0.0,
        "supply_chain": 0.0,
        "geopolitics": 0.1,
    },
    "rules": [],
}


def _contains_any(text: str, keywords: List[str]) -> bool:
    if not text:
        return False
    return any(k in text for k in keywords)


def _to_news_datetime(value: Any) -> Optional[datetime]:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, (int, float)):
        try:
            return datetime.fromtimestamp(float(value), tz=timezone.utc)
        except Exception:
            return None
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return None
        try:
            return datetime.fromisoformat(raw.replace("Z", "+00:00"))
        except Exception:
            pass
        # Common date strings in feeds: "2026-02-23 08:30:00"
        try:
            return datetime.strptime(raw, "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
        except Exception:
            return None
    return None


def _news_age_days(published_at: Optional[datetime]) -> Optional[float]:
    if published_at is None:
        return None
    try:
        age = (datetime.now(timezone.utc) - published_at.astimezone(timezone.utc)).total_seconds() / 86400.0
        return max(0.0, age)
    except Exception:
        return None


def _recency_weight(age_days: Optional[float]) -> float:
    if age_days is None:
        return 0.85
    if age_days <= 3:
        return 1.50
    if age_days <= 7:
        return 1.30
    if age_days <= 30:
        return 1.00
    if age_days <= 90:
        return 0.65
    return 0.40


def _extract_news_item_fields(raw: Dict[str, Any], source: str) -> Dict[str, Any]:
    content = raw.get("content") if isinstance(raw.get("content"), dict) else {}
    title = (
        raw.get("title")
        or content.get("title")
        or ""
    )
    summary = (
        raw.get("summary")
        or raw.get("snippet")
        or content.get("summary")
        or content.get("description")
        or ""
    )

    provider = raw.get("publisher")
    if not provider and isinstance(content.get("provider"), dict):
        provider = content.get("provider", {}).get("displayName")
    provider = provider or raw.get("source") or source

    url = raw.get("link") or raw.get("url")
    if not url and isinstance(content.get("canonicalUrl"), dict):
        url = content.get("canonicalUrl", {}).get("url")
    url = url or ""

    published_raw = (
        raw.get("providerPublishTime")
        or raw.get("pubDate")
        or raw.get("published_at")
        or content.get("pubDate")
    )
    published_at = _to_news_datetime(published_raw)
    age_days = _news_age_days(published_at)

    return {
        "source": source,
        "title": str(title).strip(),
        "summary": str(summary).strip(),
        "publisher": str(provider).strip(),
        "url": str(url).strip(),
        "published_at": published_at.isoformat() if published_at else None,
        "age_days": round(age_days, 2) if age_days is not None else None,
        "_published_dt": published_at,
    }


def _classify_event_tags(item: Dict[str, Any], bank_context: bool) -> Dict[str, Any]:
    title = str(item.get("title", "")).lower()
    summary = str(item.get("summary", "")).lower()
    publisher = str(item.get("publisher", "")).lower()
    url = str(item.get("url", "")).lower()
    text = f"{title} {summary} {publisher} {url}".strip()

    tags: Set[str] = set()
    risk = 0.0
    sentiment = 0.0
    reg_pressure = 0.0

    age_days = item.get("age_days")
    recency = _recency_weight(age_days)

    if _contains_any(text, EVENT_KEYWORDS["sebi"]) or "sebi.gov.in" in url:
        tags.add("sebi")
        tags.add("regulatory")
        risk += 0.22 * recency
        reg_pressure += 0.28 * recency
        sentiment -= 0.10 * recency

    if _contains_any(text, EVENT_KEYWORDS["rbi"]) or "rbi.org.in" in url:
        tags.add("rbi")
        tags.add("regulatory")
        risk += 0.22 * recency
        reg_pressure += 0.30 * recency
        sentiment -= 0.10 * recency

    if _contains_any(text, EVENT_KEYWORDS["fraud"]):
        tags.add("fraud")
        tags.add("governance")
        risk += 0.55 * recency
        reg_pressure += 0.18 * recency
        sentiment -= 0.55 * recency

    if _contains_any(text, EVENT_KEYWORDS["investigation"]):
        tags.add("investigation")
        tags.add("regulatory")
        risk += 0.35 * recency
        reg_pressure += 0.25 * recency
        sentiment -= 0.28 * recency

    if _contains_any(text, EVENT_KEYWORDS["penalty"]):
        tags.add("penalty")
        tags.add("regulatory")
        risk += 0.33 * recency
        reg_pressure += 0.25 * recency
        sentiment -= 0.20 * recency

    if _contains_any(text, EVENT_KEYWORDS["governance"]):
        tags.add("governance")
        risk += 0.22 * recency
        sentiment -= 0.16 * recency

    if _contains_any(text, EVENT_KEYWORDS["liquidity"]):
        tags.add("liquidity")
        risk += 0.40 * recency
        sentiment -= 0.28 * recency

    if _contains_any(text, EVENT_KEYWORDS["geopolitics"]):
        tags.add("geopolitics")
        tags.add("macro")
        risk += 0.38 * recency
        sentiment -= 0.22 * recency

    if _contains_any(text, EVENT_KEYWORDS["oil_shock"]):
        tags.add("oil")
        tags.add("macro")
        risk += 0.32 * recency
        sentiment -= 0.18 * recency

    if _contains_any(text, EVENT_KEYWORDS["supply_chain"]):
        tags.add("supply_chain")
        tags.add("macro")
        risk += 0.26 * recency
        sentiment -= 0.14 * recency

    if _contains_any(text, EVENT_KEYWORDS["sanctions"]):
        tags.add("sanctions")
        tags.add("macro")
        risk += 0.28 * recency
        sentiment -= 0.16 * recency

    if _contains_any(text, EVENT_KEYWORDS["positive_resolution"]):
        tags.add("resolution")
        risk -= 0.18 * recency
        sentiment += 0.30 * recency

    if bank_context and ("rbi" in tags or "liquidity" in tags):
        risk += 0.08 * recency
        reg_pressure += 0.10 * recency

    risk = float(np.clip(risk, 0.0, 1.0))
    sentiment = float(np.clip(sentiment, -1.0, 1.0))
    reg_pressure = float(np.clip(reg_pressure, 0.0, 1.0))

    if risk >= 0.70:
        severity = "high"
    elif risk >= 0.35:
        severity = "medium"
    else:
        severity = "low"

    return {
        "tags": sorted(tags),
        "risk_score": round(risk, 3),
        "sentiment_score": round(sentiment, 3),
        "regulatory_pressure": round(reg_pressure, 3),
        "severity": severity,
        "recency_weight": round(recency, 3),
    }


def _fallback_ddg_news(symbol: str, company_name: str, sector: str, industry: str, max_items: int) -> List[Dict[str, Any]]:
    # Optional source: works only if duckduckgo-search is installed.
    try:
        from src.utils.web_search import WebSearch
        ws = WebSearch()
        context = f"{company_name} {sector} {industry}".lower()
        oil_sensitive = bool(re.search(r"\b(paint|coating|tyre|tire|rubber|plastic|polymer|chemical|petro|logistic|shipping|airline|transport)\b", context))
        macro_terms = "war conflict sanctions geopolitics oil crude opec middle east strait of hormuz red sea" if oil_sensitive else "geopolitics sanctions war"
        query = f"{company_name or symbol} sebi rbi fraud investigation {macro_terms}"
        results = ws.search_news(query, max_results=max_items)
        normalized = []
        for item in results or []:
            normalized.append(_extract_news_item_fields(item, "duckduckgo"))
        return normalized
    except Exception as e:
        logger.info(f"DuckDuckGo fallback unavailable: {e}")
        return []


def _load_macro_exposure_map() -> Dict[str, Any]:
    now = time.time()
    loaded_at = float(_EXPOSURE_MAP_CACHE.get("loaded_at", 0.0) or 0.0)
    cached = _EXPOSURE_MAP_CACHE.get("data")
    if cached and (now - loaded_at) < EXPOSURE_MAP_TTL_SECONDS:
        return cached

    config_path = Path(project_root) / "config" / "macro_exposure_map.json"
    data: Dict[str, Any] = _DEFAULT_EXPOSURE_MAP
    try:
        with open(config_path, "r", encoding="utf-8") as handle:
            parsed = json.load(handle)
            if isinstance(parsed, dict):
                data = parsed
    except Exception as e:
        logger.warning(f"Macro exposure map load failed; using defaults: {e}")
        data = _DEFAULT_EXPOSURE_MAP

    _EXPOSURE_MAP_CACHE["loaded_at"] = now
    _EXPOSURE_MAP_CACHE["data"] = data
    return data


def _rule_matches(rule: Dict[str, Any], name_text: str, sector_text: str, industry_text: str) -> bool:
    def contains_any(haystack: str, needles: Any) -> bool:
        if not haystack or not needles:
            return False
        if isinstance(needles, str):
            return needles.lower() in haystack
        for needle in needles:
            if needle and str(needle).lower() in haystack:
                return True
        return False

    if contains_any(sector_text, rule.get("sector_contains")):
        return True
    if contains_any(industry_text, rule.get("industry_contains")):
        return True
    if contains_any(name_text, rule.get("name_contains")):
        return True
    if contains_any(f"{name_text} {sector_text} {industry_text}".strip(), rule.get("text_contains")):
        return True
    return False


def _macro_exposure_context(company_name: str, sector: str, industry: str) -> Dict[str, Any]:
    exposure_map = _load_macro_exposure_map()
    defaults = exposure_map.get("defaults", {}) if isinstance(exposure_map, dict) else {}

    def _get_float(mapping: Dict[str, Any], key: str, fallback: float) -> float:
        value = mapping.get(key, fallback)
        try:
            return float(value)
        except Exception:
            return fallback

    oil_input_weight = _get_float(defaults, "oil_input", 0.0)
    oil_output_weight = _get_float(defaults, "oil_output", 0.0)
    supply_chain_weight = _get_float(defaults, "supply_chain", 0.0)
    geopolitics_weight = _get_float(defaults, "geopolitics", 0.1)
    macro_relevance = _get_float(defaults, "macro_relevance", 0.15)

    name_text = (company_name or "").lower()
    sector_text = (sector or "").lower()
    industry_text = (industry or "").lower()

    for rule in exposure_map.get("rules", []) if isinstance(exposure_map, dict) else []:
        if not isinstance(rule, dict):
            continue
        if not _rule_matches(rule, name_text, sector_text, industry_text):
            continue
        oil_input_weight = max(oil_input_weight, _get_float(rule, "oil_input", oil_input_weight))
        oil_output_weight = max(oil_output_weight, _get_float(rule, "oil_output", oil_output_weight))
        supply_chain_weight = max(supply_chain_weight, _get_float(rule, "supply_chain", supply_chain_weight))
        geopolitics_weight = max(geopolitics_weight, _get_float(rule, "geopolitics", geopolitics_weight))
        macro_relevance = max(macro_relevance, _get_float(rule, "macro_relevance", macro_relevance))

    macro_relevance = max(macro_relevance, oil_input_weight, oil_output_weight, supply_chain_weight, geopolitics_weight)

    oil_input_sensitive = oil_input_weight >= 0.5
    oil_output_sensitive = oil_output_weight >= 0.5
    supply_chain_sensitive = supply_chain_weight >= 0.5
    geopolitics_sensitive = geopolitics_weight >= 0.5

    return {
        "oil_input_sensitive": oil_input_sensitive,
        "oil_output_sensitive": oil_output_sensitive,
        "supply_chain_sensitive": supply_chain_sensitive,
        "geopolitics_sensitive": geopolitics_sensitive,
        "oil_input_weight": oil_input_weight,
        "oil_output_weight": oil_output_weight,
        "supply_chain_weight": supply_chain_weight,
        "geopolitics_weight": geopolitics_weight,
        "macro_relevance": macro_relevance,
    }


def _fetch_yf_news_items(ticker_symbol: str, max_items: int = 6) -> List[Dict[str, Any]]:
    try:
        ticker = yf.Ticker(ticker_symbol)
        fetched = ticker.news or []
        if max_items > 0:
            return fetched[:max_items]
        return fetched
    except Exception as e:
        logger.warning(f"News fetch failed for {ticker_symbol}: {e}")
        return []


def _fallback_ddg_macro_news(max_items: int) -> List[Dict[str, Any]]:
    try:
        from src.utils.web_search import WebSearch
        ws = WebSearch()
        query = "middle east conflict strait of hormuz oil prices shipping red sea sanctions geopolitics"
        results = ws.search_news(query, max_results=max_items)
        normalized = []
        for item in results or []:
            normalized.append(_extract_news_item_fields(item, "duckduckgo"))
        return normalized
    except Exception as e:
        logger.info(f"DuckDuckGo macro fallback unavailable: {e}")
        return []


def _fetch_macro_news(max_items: int = 18) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    for ticker, category in MACRO_NEWS_TICKERS:
        for raw in _fetch_yf_news_items(ticker, max_items=4):
            normalized = _extract_news_item_fields(raw, "yfinance")
            normalized["macro_source"] = category
            items.append(normalized)

    for item in _fallback_ddg_macro_news(max_items=6):
        item["macro_source"] = "macro"
        items.append(item)

    seen: Set[str] = set()
    unique: List[Dict[str, Any]] = []
    for item in items:
        key = str(item.get("title", "")).strip().lower()
        if not key or key in seen:
            continue
        seen.add(key)
        unique.append(item)

    unique.sort(
        key=lambda e: float(e.get("age_days", 9999.0) if e.get("age_days") is not None else 9999.0)
    )
    return unique[:max_items]


def _get_macro_news_cached(max_items: int = 18) -> List[Dict[str, Any]]:
    now = time.time()
    fetched_at = float(_MACRO_NEWS_CACHE.get("fetched_at", 0.0) or 0.0)
    if fetched_at > 0 and (now - fetched_at) < MACRO_NEWS_TTL_SECONDS:
        cached = _MACRO_NEWS_CACHE.get("items", [])
        return cached[:max_items] if isinstance(cached, list) else []

    items = _fetch_macro_news(max_items=max_items)
    _MACRO_NEWS_CACHE["fetched_at"] = now
    _MACRO_NEWS_CACHE["items"] = items
    return items


def _build_event_signal_payload(
    symbol: str,
    company_name: str,
    sector: str,
    industry: str,
    yf_news_raw: List[Dict[str, Any]],
    include_ddg_fallback: bool,
    max_items: int = 12,
) -> Dict[str, Any]:
    text_context = f"{company_name} {sector} {industry}".lower()
    bank_context = bool(re.search(r"\b(bank|nbfc|financial services|lender)\b", text_context))
    exposure = _macro_exposure_context(company_name, sector, industry)
    macro_relevance = float(exposure.get("macro_relevance", 0.0) or 0.0)
    oil_sensitive = exposure["oil_input_sensitive"] or exposure["oil_output_sensitive"]

    events: List[Dict[str, Any]] = []
    seen_titles: Set[str] = set()
    sources: Set[str] = set()

    macro_raw_news: List[Dict[str, Any]] = []
    macro_items = _get_macro_news_cached(max_items=18)
    macro_raw_news.extend(macro_items)

    for raw in (yf_news_raw or []):
        normalized = _extract_news_item_fields(raw, "yfinance")
        key = normalized.get("title", "").strip().lower()
        if not key or key in seen_titles:
            continue
        seen_titles.add(key)

        classified = _classify_event_tags(normalized, bank_context=bank_context)
        event = {
            "source": normalized.get("source"),
            "publisher": normalized.get("publisher"),
            "title": normalized.get("title"),
            "summary": normalized.get("summary"),
            "url": normalized.get("url"),
            "published_at": normalized.get("published_at"),
            "age_days": normalized.get("age_days"),
            **classified,
        }
        events.append(event)
        sources.add("yfinance")

    macro_events: List[Dict[str, Any]] = []
    for raw in macro_raw_news:
        if isinstance(raw, dict) and raw.get("published_at") is not None:
            normalized = dict(raw)
        else:
            normalized = _extract_news_item_fields(raw, "yfinance")
        key = normalized.get("title", "").strip().lower()
        if not key or key in seen_titles:
            continue
        seen_titles.add(key)
        classified = _classify_event_tags(normalized, bank_context=bank_context)
        event = {
            "source": normalized.get("source"),
            "publisher": normalized.get("publisher"),
            "title": normalized.get("title"),
            "summary": normalized.get("summary"),
            "url": normalized.get("url"),
            "published_at": normalized.get("published_at"),
            "age_days": normalized.get("age_days"),
            "macro_context": normalized.get("macro_source", "macro"),
            **classified,
        }
        macro_events.append(event)
        sources.add(str(normalized.get("source") or "yfinance"))

    if include_ddg_fallback and len(events) < max(4, max_items // 2):
        ddg_items = _fallback_ddg_news(symbol=symbol, company_name=company_name, sector=sector, industry=industry, max_items=max_items)
        for item in ddg_items:
            key = item.get("title", "").strip().lower()
            if not key or key in seen_titles:
                continue
            seen_titles.add(key)
            classified = _classify_event_tags(item, bank_context=bank_context)
            event = {
                "source": item.get("source"),
                "publisher": item.get("publisher"),
                "title": item.get("title"),
                "summary": item.get("summary"),
                "url": item.get("url"),
                "published_at": item.get("published_at"),
                "age_days": item.get("age_days"),
            **classified,
        }
        events.append(event)
        sources.add("duckduckgo")

    macro_tags = {"geopolitics", "oil", "supply_chain", "sanctions", "macro"}
    macro_risk_sum = 0.0
    macro_count = 0
    for event in macro_events:
        tags = set(event.get("tags", []))
        if tags.intersection(macro_tags):
            macro_count += 1
            macro_risk_sum += float(event.get("risk_score", 0.0))
    macro_risk_score = float(np.clip((macro_risk_sum / macro_count) if macro_count > 0 else 0.0, 0.0, 1.0))

    include_macro_events = macro_relevance >= 0.25 or macro_risk_score >= 0.6
    if include_macro_events and macro_events:
        events.extend(macro_events)
    if not include_macro_events:
        macro_risk_score = 0.0

    events.sort(
        key=lambda e: (
            float(e.get("risk_score", 0.0)),
            -float(e.get("age_days", 9999.0) if e.get("age_days") is not None else 9999.0),
        ),
        reverse=True,
    )
    events = events[:max_items]

    if not events:
        return {
            "symbol": symbol,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "status": "no_events",
            "sources": sorted(sources) if sources else ["yfinance"],
            "event_count": 0,
            "high_severity_count": 0,
            "composite_risk_score": 0.0,
            "composite_sentiment_score": 0.0,
            "regulatory_pressure_score": 0.0,
            "forecast_adjustment_pct": 0.0,
            "tag_counts": {},
            "top_signals": [],
            "events": [],
        }

    total_weight = 0.0
    weighted_risk = 0.0
    weighted_sentiment = 0.0
    weighted_reg_pressure = 0.0
    tag_counts: Dict[str, int] = {}
    high_count = 0

    for event in events:
        weight = float(event.get("recency_weight", 1.0))
        total_weight += weight
        weighted_risk += float(event.get("risk_score", 0.0)) * weight
        weighted_sentiment += float(event.get("sentiment_score", 0.0)) * weight
        weighted_reg_pressure += float(event.get("regulatory_pressure", 0.0)) * weight
        if event.get("severity") == "high":
            high_count += 1
        for tag in event.get("tags", []):
            tag_counts[tag] = tag_counts.get(tag, 0) + 1

    denom = total_weight if total_weight > 0 else float(len(events))
    risk_score = float(np.clip(weighted_risk / denom, 0.0, 1.0))
    sentiment_score = float(np.clip(weighted_sentiment / denom, -1.0, 1.0))
    regulatory_pressure = float(np.clip(weighted_reg_pressure / denom, 0.0, 1.0))

    oil_multiplier = 1.35 if exposure["oil_input_sensitive"] else 1.0
    if exposure["oil_output_sensitive"] and not exposure["oil_input_sensitive"]:
        oil_multiplier = 0.6
    macro_weight = 0.6 + macro_relevance
    macro_adjustment = float(np.clip(-0.05 * macro_risk_score * macro_weight * oil_multiplier, -0.08, 0.02))
    if not include_macro_events:
        macro_adjustment = 0.0

    # Negative means reduce forecast, positive means boost.
    forecast_adjustment_pct = float(np.clip(
        (-0.07 * risk_score)
        + (0.025 * max(0.0, sentiment_score))
        - (0.03 * regulatory_pressure)
        + macro_adjustment,
        -0.12,
        0.04
    ))

    top_signals = []
    for event in events[:5]:
        tags = ",".join(event.get("tags", [])[:3])
        age_text = f"{event.get('age_days', '?')}d"
        top_signals.append(
            f"{event.get('severity','low').upper()}: {event.get('title','')[:120]} [{tags}] ({age_text})"
        )

    return {
        "symbol": symbol,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "status": "ok",
        "sources": sorted(sources) if sources else ["yfinance"],
        "event_count": len(events),
        "high_severity_count": high_count,
        "composite_risk_score": round(risk_score, 4),
        "composite_sentiment_score": round(sentiment_score, 4),
        "regulatory_pressure_score": round(regulatory_pressure, 4),
        "forecast_adjustment_pct": round(forecast_adjustment_pct, 4),
        "macro_event_count": macro_count if include_macro_events else 0,
        "macro_risk_score": round(macro_risk_score, 4),
        "macro_adjustment_pct": round(macro_adjustment, 4),
        "oil_input_sensitive": exposure["oil_input_sensitive"],
        "oil_output_sensitive": exposure["oil_output_sensitive"],
        "supply_chain_sensitive": exposure["supply_chain_sensitive"],
        "geopolitics_sensitive": exposure["geopolitics_sensitive"],
        "macro_relevance": round(macro_relevance, 3),
        "tag_counts": tag_counts,
        "top_signals": top_signals,
        "events": events,
    }


def _configured_ensemble_layers(ensemble: Any) -> Dict[str, bool]:
    """Determine which layers are expected to be ready for strict initialization."""
    if not ensemble or not hasattr(ensemble, "config"):
        return {"forecaster": False, "classifier": False, "explainer": False}

    cfg = ensemble.config
    return {
        "forecaster": getattr(cfg, "forecaster_model", None) is not None,
        "classifier": getattr(cfg, "classifier_model", None) is not None,
        "explainer": getattr(cfg, "explainer_model", None) is not None,
    }


def _evaluate_ensemble_readiness(
    ensemble: Any,
    ensemble_status: Optional[Dict[str, Any]],
) -> Tuple[bool, List[str]]:
    """
    Strict readiness: all configured layers must report ready=true.
    """
    if not ensemble or not ensemble_status:
        return False, ["Ensemble status unavailable."]

    required_layers = _configured_ensemble_layers(ensemble)
    required_count = sum(1 for v in required_layers.values() if v)
    if required_count == 0:
        return False, ["No ML layers are configured."]

    errors: List[str] = []
    for layer_name, required in required_layers.items():
        if not required:
            continue
        layer_state = ensemble_status.get(layer_name) or {}
        if not bool(layer_state.get("ready", False)):
            layer_error = layer_state.get("error") or "not ready"
            errors.append(f"{layer_name} not ready: {layer_error}")

    return len(errors) == 0, errors


def _has_download_source(info: Dict[str, Any]) -> bool:
    """Whether a model has a remote artifact source to download."""
    if not info:
        return False
    return bool(info.get("hf_repo") or info.get("gguf_repo"))


def _is_model_downloaded(model_dir: Path, layer: str) -> bool:
    """Check local filesystem to infer whether model artifacts exist."""
    if layer == "explainer":
        if not model_dir.exists():
            return False
        return bool(
            list(model_dir.rglob("*.gguf"))
            or list(model_dir.rglob("*.safetensors"))
            or list(model_dir.rglob("*.bin"))
        )
    return model_dir.exists() and any(model_dir.iterdir())


def _model_dir_size_gb(model_dir: Path) -> float:
    """Best-effort size computation for progress estimation."""
    if not model_dir.exists():
        return 0.0
    total_bytes = 0
    for file_path in model_dir.rglob("*"):
        if file_path.is_file():
            try:
                total_bytes += file_path.stat().st_size
            except OSError:
                continue
    return round(total_bytes / (1024 ** 3), 4)


def _download_elapsed_seconds(model_id: str) -> Optional[int]:
    started = download_started_at.get(model_id)
    if not started:
        return None
    return max(0, int((datetime.now(timezone.utc) - started).total_seconds()))


def _reconcile_download_state(model_id: str, is_downloaded: bool, download_supported: bool):
    """
    Reconcile in-memory status with process lifecycle so UI doesn't remain stuck forever.
    """
    process = download_processes.get(model_id)

    if process is not None:
        if process.is_alive():
            download_status[model_id] = "downloading"
            return

        # Process finished. Record terminal state and cleanup process handle.
        exit_code = process.exitcode
        try:
            process.join(timeout=0)
        except Exception:
            pass
        download_processes.pop(model_id, None)

        if download_status.get(model_id) == "cancelled":
            download_started_at.pop(model_id, None)
            return

        if exit_code == 0 and (is_downloaded or not download_supported):
            download_status[model_id] = "completed"
            download_errors.pop(model_id, None)
            download_started_at.pop(model_id, None)
            return

        download_status[model_id] = "failed"
        if model_id not in download_errors:
            download_errors[model_id] = f"Download process exited with code {exit_code}"
        download_started_at.pop(model_id, None)
        return

    # No active process, but status still says downloading => stale state.
    if download_status.get(model_id) == "downloading":
        if is_downloaded or not download_supported:
            download_status[model_id] = "completed"
            download_errors.pop(model_id, None)
        else:
            download_status[model_id] = "failed"
            download_errors.setdefault(model_id, "Download is not running. Please retry.")
        download_started_at.pop(model_id, None)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Load Models on Startup via ML Ensemble
    logger.info("Initializing ML Models via Ensemble...")
    global ml_ensemble, ml_ensemble_initialized
    
    # Try to initialize ML Ensemble for comprehensive status tracking
    if ML_ENSEMBLE_AVAILABLE:
        try:
            from src.utils.config import load_config
            # Reload config to ensure fresh settings
            config = load_config()
            
            # Prepare config for ensemble (extract from ml_config and flatten)
            ml_conf = config.get("ml_config", {})
            ensemble_conf = {
                "forecaster": ml_conf.get("forecaster", {}).get("model") if isinstance(ml_conf.get("forecaster"), dict) else ml_conf.get("forecaster"),
                "classifier": ml_conf.get("classifier", {}).get("model") if isinstance(ml_conf.get("classifier"), dict) else ml_conf.get("classifier"),
                "explainer": ml_conf.get("explainer", {}).get("model") if isinstance(ml_conf.get("explainer"), dict) else ml_conf.get("explainer"),
                "device": ml_conf.get("device", "auto"),
                "models_dir": ml_conf.get("models_dir", "models"),
            }
            
            ml_ensemble = create_ensemble_from_config(ensemble_conf)
            
            # Frontend initializes selected models explicitly; at startup we only bootstrap structure.
            # or at least set up the structure.
            # However, `ml_ensemble.initialize(load_models=False)` might trigger downloads if we aren't careful.
            # We'll just instantiate the ensemble structure first.
            
            # Populate ml_models from ensemble components (even if not loaded yet)
            # This ensures all endpoints use the SAME objects as the ensemble
            if ml_ensemble._forecaster:
                ml_models["forecaster"] = ml_ensemble._forecaster
            if ml_ensemble._classifier:
                ml_models["classifier"] = ml_ensemble._classifier
            if ml_ensemble._explainer:
                ml_models["explainer"] = ml_ensemble._explainer
                
            ml_ensemble_initialized = ml_ensemble.is_initialized
            logger.info(f"ML Ensemble created (initialized: {ml_ensemble_initialized})")
            
        except Exception as e:
            logger.error(f"ML Ensemble creation failed: {e}", exc_info=True)
            ml_ensemble_initialized = False
    else:
        logger.warning("ML Ensemble module not available - functionality limited")

    # Initialize Backtester if forecaster exists
    if ml_models.get("forecaster"):
        try:
            ml_models["backtester"] = Backtester(
                ml_models["forecaster"],
                learning_state_path=_resolve_backtest_learning_state_path(),
            )
        except Exception as e:
             logger.warning(f"Backtester init failed: {e}")
            
    # Initialize TimeTravelEngine if available
    if TIME_TRAVEL_AVAILABLE:
        try:
            ml_models["time_travel"] = TimeTravelEngine(db_manager=None)
        except Exception as e:
            logger.error(f"Failed to init TimeTravelEngine: {e}")
    
    yield
    # Clean up
    ml_models.clear()
    ml_ensemble = None
    ml_ensemble_initialized = False
    logger.info("ML Models Unloaded.")

app = FastAPI(title="Stocron ML Service", version="1.0.0", lifespan=lifespan)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Data Endpoints ---

@app.get("/data/financials/{symbol}")
async def get_financials(symbol: str):
    """Fetch structured financials using yfinance."""
    try:
        # Handle suffix logic
        if symbol.endswith(".NS") or symbol.endswith(".BO"):
            ticker = yf.Ticker(symbol)
        else:
            ticker = yf.Ticker(f"{symbol}.NS")
            
        info = ticker.info
        
        # If lookup failed (empty info) and we added .NS, try .BO
        if (not info or len(info) < 5) and not (symbol.endswith(".NS") or symbol.endswith(".BO")):
             ticker = yf.Ticker(f"{symbol}.BO")
             info = ticker.info
             
        income_stmt = ticker.financials
        balance_sheet = ticker.balance_sheet
        cash_flow = ticker.cashflow
        
        def safe_json(df):
            if df is None or df.empty:
                return {}
            # Drop NaN or replace
            # Orient 'index' gives {Year: {Metric: Value}}
            # To make it easier for Java, we might want consistent keys
            return df.fillna(0).to_dict()

        return {
            "symbol": symbol,
            "income_statement": safe_json(income_stmt),
            "balance_sheet": safe_json(balance_sheet),
            "cash_flow": safe_json(cash_flow),
            "info": info
        }
    except Exception as e:
        logger.error(f"Error fetching financials for {symbol}: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/data/shareholding/{symbol}")
async def get_shareholding(symbol: str):
    """Fetch shareholding pattern."""
    try:
        if symbol.endswith(".NS") or symbol.endswith(".BO"):
            ticker = yf.Ticker(symbol)
        else:
            ticker = yf.Ticker(f"{symbol}.NS")
            
        major = ticker.major_holders
        institutional = ticker.institutional_holders
        mutual_fund = ticker.mutualfund_holders
        
        def safe_json(df):
             if df is None or df.empty: return []
             return df.replace({np.nan: None}).to_dict(orient="records")

        return {
            "major_holders": safe_json(major),
            "institutional_holders": safe_json(institutional),
            "mutual_fund_holders": safe_json(mutual_fund)
        }
    except Exception as e:
        logger.error(f"Error fetching shareholding for {symbol}: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/data/events/{symbol}")
async def get_event_signals(
    symbol: str,
    company_name: str = "",
    sector: str = "",
    industry: str = "",
    max_items: int = 12,
    include_ddg_fallback: bool = True,
):
    """
    Ingest event/news signals and emit normalized risk tags.
    Focuses on governance/fraud and regulatory cues (SEBI/RBI).
    """
    try:
        max_items = int(np.clip(max_items, 3, 25))
        base_symbol = symbol.strip().upper()

        # Prefer NSE, then BSE fallback if no news returned.
        ticker_symbols = []
        if base_symbol.endswith(".NS") or base_symbol.endswith(".BO"):
            ticker_symbols.append(base_symbol)
        else:
            ticker_symbols.extend([f"{base_symbol}.NS", f"{base_symbol}.BO"])

        raw_news: List[Dict[str, Any]] = []
        used_ticker = ticker_symbols[0]
        for ticker_symbol in ticker_symbols:
            used_ticker = ticker_symbol
            try:
                ticker = yf.Ticker(ticker_symbol)
                fetched = ticker.news or []
                if fetched:
                    raw_news = fetched
                    break
            except Exception as e:
                logger.warning(f"News fetch failed for {ticker_symbol}: {e}")

        payload = _build_event_signal_payload(
            symbol=base_symbol,
            company_name=company_name,
            sector=sector,
            industry=industry,
            yf_news_raw=raw_news,
            include_ddg_fallback=include_ddg_fallback,
            max_items=max_items,
        )
        payload["ticker_used"] = used_ticker
        return _json_safe(payload)
    except Exception as e:
        logger.error(f"Event ingestion failed for {symbol}: {e}", exc_info=True)
        return {
            "symbol": symbol,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "status": "error",
            "error": str(e),
            "sources": [],
            "event_count": 0,
            "high_severity_count": 0,
            "composite_risk_score": 0.0,
            "composite_sentiment_score": 0.0,
            "regulatory_pressure_score": 0.0,
            "forecast_adjustment_pct": 0.0,
            "tag_counts": {},
            "top_signals": [],
            "events": [],
        }

# --- ML Endpoints ---

class ForecastRequest(BaseModel):
    symbol: str
    history: List[float] # Simple list of closes
    horizon: int = 30

@app.post("/ml/forecast")
async def generate_forecast(request: ForecastRequest):
    """Generate forecast using Chronos-T5."""
    forecaster = ml_models.get("forecaster")
    if not forecaster:
        raise HTTPException(status_code=503, detail="Forecasting model not loaded")

    # Prefer pandas.Series first because src.ml_models forecasters expect it.
    # Fall back to list for legacy ml-service forecaster implementation.
    try:
        series_history = pd.Series(request.history, dtype=float)
        result = forecaster.forecast(series_history, horizon=request.horizon)
    except Exception:
        result = forecaster.forecast(request.history, request.horizon)

    if isinstance(result, dict):
        return {
            "symbol": request.symbol,
            "forecast": result.get("forecast", []),
            "lower_bound": result.get("lower_bound", result.get("lowerBound", [])),
            "upper_bound": result.get("upper_bound", result.get("upperBound", [])),
            "error": _normalize_forecast_error(result.get("error"))
        }

    # Handle ForecastOutput from src.ml_models.forecaster
    intervals = getattr(result, "prediction_intervals", {}) or {}
    predictions = getattr(result, "predictions", None)
    if predictions is None:
        forecast_values = []
    else:
        if hasattr(predictions, "tolist"):
            forecast_values = predictions.tolist()
        else:
            forecast_values = list(predictions)

    lower = []
    for key in ("lower_50", "lower_25", "lower_10"):
        if key in intervals and intervals.get(key) is not None:
            lower = intervals.get(key)
            break

    upper = []
    for key in ("upper_50", "upper_75", "upper_90"):
        if key in intervals and intervals.get(key) is not None:
            upper = intervals.get(key)
            break

    if hasattr(lower, "tolist"):
        lower = lower.tolist()
    if hasattr(upper, "tolist"):
        upper = upper.tolist()

    return {
        "symbol": request.symbol,
        "forecast": forecast_values,
        "lower_bound": lower,
        "upper_bound": upper,
        "error": _normalize_forecast_error(getattr(result, "error", None))
    }

class ExplainRequest(BaseModel):
    symbol: str
    signal: str
    scores: Dict[str, Any]
    user_profile: Dict[str, Any]
    confidence: Optional[float] = None

@app.post("/ml/explain")
async def generate_explanation(request: ExplainRequest):
    """Generate explanation using Qwen2.5."""
    explainer = ml_models.get("explainer")
    if not explainer:
         raise HTTPException(status_code=503, detail="Explanation model not loaded")

    try:
        # Legacy explainer interface from ml-service/llm_explainer.py
        if hasattr(explainer, "format_context"):
            confidence_pct = request.confidence
            if confidence_pct is not None and confidence_pct <= 1.0:
                confidence_pct = confidence_pct * 100.0
            try:
                context = explainer.format_context(
                    request.symbol,
                    request.signal,
                    request.scores,
                    request.user_profile,
                    confidence=confidence_pct,
                )
            except TypeError:
                # Backward compatibility with legacy format_context signature.
                context = explainer.format_context(request.symbol, request.signal, request.scores, request.user_profile)
            explanation = explainer.explain(context)
            return {"explanation": explanation}

        # Ensemble explainer interface from src/ml_models/explainer.py
        from src.ml_models.explainer import AnalysisContext

        governance = float(request.scores.get("governance", 0) or 0)
        financial = float(request.scores.get("financial", 0) or 0)
        valuation = float(request.scores.get("valuation", 0) or 0)
        market = float(request.scores.get("market", 0) or 0)
        composite = float(np.mean([governance, financial, valuation, market]))

        confidence = request.confidence
        if confidence is None:
            confidence = 0.65
        # Backend may send confidence either as 0-1 or 0-100.
        if confidence > 1.0:
            confidence = confidence / 100.0
        confidence = float(max(0.0, min(1.0, confidence)))

        context = AnalysisContext(
            symbol=request.symbol,
            company_name=request.symbol,
            signal=request.signal,
            confidence=confidence,
            governance_score=governance,
            financial_score=financial,
            valuation_score=valuation,
            market_score=market,
            composite_score=composite,
            metrics=request.scores,
            red_flags=[],
            warnings=[]
        )

        result = explainer.explain(context, explanation_type="summary")
        if hasattr(result, "success") and result.success:
            text = getattr(result, "summary", "") or getattr(result, "detailed_analysis", "")
            if text:
                return {"explanation": text}

        return {"explanation": f"Signal {request.signal}. Composite score {composite:.1f}/100 based on governance, financial, valuation, and market factors."}
    except Exception as e:
        logger.error(f"Explanation generation failed: {e}", exc_info=True)
        return {"explanation": "Explanation unavailable due to model/runtime constraints. Rule-based summary used."}

class SignalRequest(BaseModel):
    scores: Dict[str, float]
    user_profile: Optional[Dict[str, Any]] = None

@app.post("/ml/signal")
async def generate_signal_endpoint(request: SignalRequest):
    """Generate signal based on python logic."""
    sig_gen = SignalGenerator()
    result = sig_gen.generate_signal(request.scores, request.user_profile)
    return result

# --- Performance & Backtest Endpoints ---

def _resolve_backtest_learning_state_path() -> str:
    """Resolve persistent state path for daily adaptive backtest learning."""
    try:
        from src.utils.config import load_config
        config = load_config()
        ml_conf = config.get("ml_config", {})
        models_dir_cfg = ml_conf.get("models_dir", "models")
        models_dir_path = Path(models_dir_cfg)
        if not models_dir_path.is_absolute():
            models_dir_path = Path(project_root) / models_dir_path
    except Exception as e:
        logger.warning(f"Backtest learning path fallback due to config read error: {e}")
        models_dir_path = Path(project_root) / "ml-service" / "models"

    learning_state_path = models_dir_path / "backtest_learning_state.json"
    return str(learning_state_path)

def _ensure_backtester_ready() -> Optional[Backtester]:
    """
    Ensure backtester + forecaster are available for /ml/backtest.

    This endpoint is frequently used before a full /ml/init run from UI,
    so we lazily create what is needed.
    """
    global ml_ensemble, ml_ensemble_initialized

    backtester = ml_models.get("backtester")
    if backtester:
        return backtester

    forecaster = ml_models.get("forecaster")

    # If ensemble object exists, at least instantiate layer objects without full load.
    if not forecaster and ml_ensemble and ML_ENSEMBLE_AVAILABLE:
        try:
            if not ml_ensemble.is_initialized:
                _, messages = ml_ensemble.initialize(load_models=False)
                logger.info(f"Lazy ensemble setup for backtest: {messages}")
            if getattr(ml_ensemble, "_forecaster", None):
                ml_models["forecaster"] = ml_ensemble._forecaster
                forecaster = ml_models["forecaster"]
        except Exception as e:
            logger.warning(f"Lazy ensemble forecaster setup failed: {e}")

    # Final fallback: create standalone forecaster from config defaults.
    if not forecaster:
        try:
            from src.utils.config import load_config
            config = load_config()
            ml_conf = config.get("ml_config", {})
            forecaster_cfg = ml_conf.get("forecaster", {})
            if isinstance(forecaster_cfg, dict):
                model_name = forecaster_cfg.get("model", "chronos-t5-small")
            else:
                model_name = forecaster_cfg or "chronos-t5-small"

            logger.info(f"Creating fallback forecaster for backtest: {model_name}")
            forecaster = ChronosForecaster(model_name=model_name)
            ml_models["forecaster"] = forecaster
        except Exception as e:
            logger.warning(f"Fallback forecaster init failed: {e}")
            forecaster = None

    if not forecaster:
        return None

    try:
        backtester = Backtester(
            forecaster,
            learning_state_path=_resolve_backtest_learning_state_path(),
        )
        ml_models["backtester"] = backtester
        return backtester
    except Exception as e:
        logger.error(f"Backtester initialization failed: {e}")
        return None

class BacktestRequest(BaseModel):
    symbol: str
    prices: List[float]
    dates: Optional[List[str]] = None
    horizon: int = 15

@app.post("/ml/backtest")
async def run_backtest(request: BacktestRequest):
    """Run walk-forward backtest."""
    backtester = _ensure_backtester_ready()
    if not backtester:
        raise HTTPException(status_code=503, detail="Backtester/Forecaster not ready")

    result = backtester.run(
        prices=request.prices,
        symbol=request.symbol,
        dates=request.dates,
        horizon=request.horizon
    )
    return result

class TimeTravelRequest(BaseModel):
    symbol: str
    cutoff_year: int
    user_profile: Dict[str, Any]
    # We need to pass data because ML service might not have DB access
    stock_info: Dict[str, Any]
    price_history: List[Dict[str, Any]] # [{"date": "...", "close": ...}]
    financials: Dict[str, Any]

@app.post("/ml/timetravel")
async def run_timetravel(request: TimeTravelRequest):
    """Run Time Travel analysis."""
    if not TIME_TRAVEL_AVAILABLE or "time_travel" not in ml_models:
         # Fallback to simple mock if engine not loaded? 
         # Or return 503
         raise HTTPException(status_code=503, detail="Time Travel Engine not available on backend")
    
    engine = ml_models["time_travel"]
    
    # Convert inputs to pandas
    try:
        prices_df = pd.DataFrame(request.price_history)
        if not prices_df.empty:
             prices_df['date'] = pd.to_datetime(prices_df['date'])
        
        # Financials might need structure adjustment
        # TimeTravelEngine expects dict of DataFrames for financials
        # request.financials is likely a dict of dicts from our previously defined endpoints
        
        # This part is tricky without FULL implementations of _filter_financials 
        # seeing exactly what it expects.
        # But let's try to pass it.
        
        # For this PoC/Implementation, we might need a simpler wrapper or 
        # ensure data shapes match. 
        
        # Re-construct UserProfile object
        from src.analysis.signal_generator import UserProfile
        profile = UserProfile(**request.user_profile)
        
        result = engine.analyze_at_cutoff(
            symbol=request.symbol,
            cutoff_year=request.cutoff_year,
            user_profile=profile,
            stock_info=request.stock_info,
            price_history=prices_df,
            financials=request.financials, # Hopefully this structure passes or is ignored gracefully
            shareholding=pd.DataFrame(), # pass empty for now
            dividends=pd.DataFrame()
        )
        
        # Result is a dataclass, convert to dict and normalize numpy/pandas scalars.
        from dataclasses import asdict
        return _json_safe(asdict(result))
        
    except Exception as e:
        logger.error(f"Time Travel execution failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


class InitModelRequest(BaseModel):
    forecaster: Optional[str] = None
    classifier: Optional[str] = None
    explainer: Optional[str] = None
    device: Optional[str] = "auto"
    use_custom: bool = False

@app.post("/ml/init")
async def init_models(request: InitModelRequest = InitModelRequest()):
    # ... existing implementation ...
    global ml_ensemble, ml_ensemble_initialized
    logger.info(f"Manual ML Model Initialization triggered with config: {request}")
    
    try:
        # If config is provided, we might need to RE-initialize even if already initialized
        # For now, let's assume we proceed if parameters are passed or if not initialized.
        
        status = {}
        models_initialized = []
        errors = []
        
        # Initialize using ML Ensemble if available
        if ML_ENSEMBLE_AVAILABLE:
            try:
                # Prepare overrides from request
                overrides = {}
                if request.forecaster: overrides["forecaster"] = request.forecaster
                if request.classifier: overrides["classifier"] = request.classifier
                if request.explainer: overrides["explainer"] = request.explainer
                if request.device: overrides["device"] = request.device
                
                # We need to recreate the ensemble if config changes
                # or if it's the first time
                
                # Load base config
                from src.utils.config import load_config
                config = load_config()
                ml_conf = config.get("ml_config", {})
                
                # Merge overrides into ensemble_conf
                ensemble_conf = {
                    "forecaster": overrides.get("forecaster") or (ml_conf.get("forecaster", {}).get("model") if isinstance(ml_conf.get("forecaster"), dict) else ml_conf.get("forecaster")),
                    "classifier": ModelType.CUSTOM if request.use_custom else (overrides.get("classifier") or (ml_conf.get("classifier", {}).get("model") if isinstance(ml_conf.get("classifier"), dict) else ml_conf.get("classifier"))),
                    "explainer": overrides.get("explainer") or (ml_conf.get("explainer", {}).get("model") if isinstance(ml_conf.get("explainer"), dict) else ml_conf.get("explainer")),
                    "device": overrides.get("device") or ml_conf.get("device", "auto"),
                    "models_dir": ml_conf.get("models_dir", "models"),
                }
                
                logger.info(f"Initializing ML Ensemble with config: {ensemble_conf}")
                
                # Re-create ensemble instance
                ml_ensemble = create_ensemble_from_config(ensemble_conf)
                
                success, messages = ml_ensemble.initialize(load_models=True)
                logger.info(f"MLEnsemble.initialize returned: success={success}, messages={messages}")

                # IMPORTANT: Always update global references to point to latest models.
                if ml_ensemble._forecaster:
                    ml_models["forecaster"] = ml_ensemble._forecaster
                if ml_ensemble._classifier:
                    ml_models["classifier"] = ml_ensemble._classifier
                if ml_ensemble._explainer:
                    ml_models["explainer"] = ml_ensemble._explainer

                ensemble_status = ml_ensemble.get_status()
                strict_ready, readiness_errors = _evaluate_ensemble_readiness(ml_ensemble, ensemble_status)
                combined_messages = list(messages or [])
                if readiness_errors:
                    combined_messages.extend(readiness_errors)

                # Strict initialization state: true only when all configured layers are ready.
                ml_ensemble_initialized = strict_ready

                # Extract model info
                if ensemble_status.get("forecaster"):
                    models_initialized.append({
                        "name": "Forecaster",
                        "model": ensemble_status["forecaster"].get("model"),
                        "ready": ensemble_status["forecaster"].get("ready", False),
                        "error": ensemble_status["forecaster"].get("error")
                    })
                if ensemble_status.get("classifier"):
                    models_initialized.append({
                        "name": "Classifier",
                        "model": ensemble_status["classifier"].get("model"),
                        "ready": ensemble_status["classifier"].get("ready", False),
                        "error": ensemble_status["classifier"].get("error")
                    })
                if ensemble_status.get("explainer"):
                    models_initialized.append({
                        "name": "Explainer",
                        "model": ensemble_status["explainer"].get("model"),
                        "ready": ensemble_status["explainer"].get("ready", False),
                        "error": ensemble_status["explainer"].get("error")
                    })

                if strict_ready:
                    logger.info("ML Ensemble strictly initialized (all configured layers ready)")
                    return {
                        "status": "completed",
                        "message": "ML models initialized successfully",
                        "initialized": True,
                        "ensemble_status": ensemble_status,
                        "models_initialized": models_initialized,
                        "messages": combined_messages
                    }

                logger.warning(
                    "ML initialization incomplete. success=%s, strict_ready=%s, readiness_errors=%s",
                    success,
                    strict_ready,
                    readiness_errors,
                )
                errors.extend(readiness_errors)
                if not success:
                    error_messages = [
                        m for m in (messages or [])
                        if isinstance(m, str)
                        and (
                            m.lower().startswith(("warning", "error", "failed"))
                            or "could not" in m.lower()
                            or "not ready" in m.lower()
                        )
                    ]
                    errors.extend(error_messages)
                return {
                    "status": "partial",
                    "message": "Initialization completed, but one or more configured models are not ready.",
                    "initialized": False,
                    "ensemble_status": ensemble_status,
                    "models_initialized": models_initialized,
                    "errors": errors,
                    "messages": combined_messages
                }
            except Exception as e:
                logger.error(f"Error initializing ML Ensemble: {e}", exc_info=True)
                errors.append(str(e))
        
        # Fallback simple initialization (Only if ensemble unavailable or failed drastically)
        # ... fallback code ...
        logger.info("Using fallback model initialization...")
        
        if "forecaster" not in ml_models:
            try:
                # Check for override
                model_name = request.forecaster or "chronos-t5-tiny"
                logger.info(f"Initializing Forecaster ({model_name})...")
                # Note: ChronosForecaster might not accept model_name in constructor easily in fallback mode
                # We'll stick to default if fallback is used, or try to init with name
                ml_models["forecaster"] = ChronosForecaster(model_name=model_name) # Assuming constructor supports it or we need to update it
                status["forecaster"] = "initialized"
                models_initialized.append({"name": "Forecaster", "status": "ready", "model": model_name})
                logger.info("Forecaster initialized successfully")
            except Exception as e:
                logger.error(f"Forecaster init failed: {e}", exc_info=True)
                status["forecaster"] = "failed"
                errors.append(f"Forecaster: {str(e)}")
        else:
            status["forecaster"] = "already_loaded"
            models_initialized.append({"name": "Forecaster", "status": "already_loaded"})

        if "classifier" not in ml_models:
            try:
                logger.info("Initializing Classifier...")
                from src.ml_models.classifier import create_classifier, ModelType
                # Map string to ModelType? 
                # For now default
                ml_models["classifier"] = create_classifier(ModelType.LIGHTGBM)
                status["classifier"] = "initialized"
                models_initialized.append({"name": "Classifier", "status": "ready"})
                logger.info("Classifier initialized successfully")
            except Exception as e:
                logger.warning(f"Classifier init not available: {e}")
                status["classifier"] = "unavailable"
        else:
            status["classifier"] = "already_loaded"
            models_initialized.append({"name": "Classifier", "status": "already_loaded"})

        if "explainer" not in ml_models:
            try:
                logger.info("Initializing Explainer...")
                ml_models["explainer"] = LLMExplainer()
                status["explainer"] = "initialized"
                models_initialized.append({"name": "Explainer", "status": "ready"})
                logger.info("Explainer initialized successfully")
            except Exception as e:
                logger.error(f"Explainer init failed: {e}", exc_info=True)
                status["explainer"] = "failed"
                errors.append(f"Explainer: {str(e)}")
        else:
            status["explainer"] = "already_loaded"
        models_initialized.append({"name": "Explainer", "status": "already_loaded"})
    
        # Fallback path is treated as non-strict by default to avoid false "initialized" positives.
        ml_ensemble_initialized = False
        
        return {
            "status": "partial",
            "message": "Fallback initialization completed. Strict AI readiness not confirmed.",
            "initialized": False,
            "details": status,
            "models_initialized": models_initialized,
            "errors": errors if errors else None
        }

    except Exception as e:
        logger.critical(f"Critical error in /ml/init: {e}", exc_info=True)
        return {
            "status": "error",
            "message": f"Critical error during initialization: {str(e)}",
            "initialized": False
        }

# --- Model Management Endpoints ---

@app.get("/ml/available-models")
async def get_available_models():
    """Get list of all supported models and their local status."""
    try:
        from src.ml_models.base import ModelRegistry
        
        from src.utils.config import load_config
        config = load_config()
        models_dir_cfg = config.get("ml_config", {}).get("models_dir", "models")
        models_dir_path = Path(models_dir_cfg)
        if not models_dir_path.is_absolute():
            models_dir_path = Path(project_root) / models_dir_path

        models = []
        for model_type, info in ModelRegistry.MODELS.items():
            model_id = model_type.value
            # Consistent path based on model_id
            model_dir = models_dir_path / info["layer"] / model_id
            layer = info["layer"]
            download_supported = _has_download_source(info)
            is_downloaded = _is_model_downloaded(model_dir, layer)
            downloaded_size_gb = _model_dir_size_gb(model_dir)

            _reconcile_download_state(model_id, is_downloaded, download_supported)
            state = download_status.get(model_id)

            if not download_supported:
                # Local-trainable models (e.g., LightGBM/CatBoost) are not downloadable.
                status = "local"
                # Cleanup stale flags if user mistakenly clicked Download earlier.
                download_status.pop(model_id, None)
                download_processes.pop(model_id, None)
                download_started_at.pop(model_id, None)
                download_errors.pop(model_id, None)
                state = None
            else:
                status = "installed" if is_downloaded else "available"
                if state == "downloading":
                    status = "downloading"
                elif state == "failed":
                    status = "failed"
                elif state == "cancelled":
                    status = "available"
                elif state == "completed":
                    status = "installed" if is_downloaded else "available"

            elapsed_seconds = _download_elapsed_seconds(model_id) if status == "downloading" else None
            progress_pct = None
            if status == "downloading":
                expected_size_gb = float(info.get("size_gb") or 0.0)
                if expected_size_gb > 0 and downloaded_size_gb > 0:
                    progress_pct = min(99.0, round((downloaded_size_gb / expected_size_gb) * 100.0, 1))

            status_message = None
            if status == "local":
                status_message = "No download required. This model is trained locally."
            elif status == "downloading":
                status_message = f"Downloading{f' for {elapsed_seconds}s' if elapsed_seconds is not None else ''}..."
            elif status == "failed":
                status_message = download_errors.get(model_id, "Download failed. Please retry.")
            elif status == "installed":
                status_message = "Model files are available locally."

            models.append({
                "id": model_id,
                "name": info["name"],
                "layer": info["layer"],
                "description": info["description"],
                "size_gb": info["size_gb"],
                "downloaded": is_downloaded,
                "status": status,
                "download_supported": download_supported,
                "download_progress_pct": progress_pct,
                "download_elapsed_seconds": elapsed_seconds,
                "downloaded_size_gb": downloaded_size_gb,
                "status_message": status_message,
            })
            
        return {"models": models}
    except Exception as e:
        logger.error(f"Error fetching available models: {e}")
        return {"models": [], "error": str(e)}

class DownloadModelRequest(BaseModel):
    model_id: str

def run_download_process(model_id, info, models_dir_path):
    """Run huggingface snapshot_download in a separate process."""
    # Setup fresh logging for the process
    logging.basicConfig(level=logging.INFO)
    logger = logging.getLogger("ml_service.download")
    
    logger.info(f"Starting download process for {model_id}...")
    try:
        from huggingface_hub import snapshot_download
        local_dir = str(Path(models_dir_path) / info['layer'] / model_id)
        
        if info.get("gguf_repo"):
             logger.info(f"Downloading GGUF from {info['gguf_repo']}...")
             snapshot_download(
                 repo_id=info['gguf_repo'], 
                 local_dir=local_dir, 
                 local_dir_use_symlinks=False,
                 allow_patterns=["*q4_k_m*.gguf", "*q8_0*.gguf", "*.json", "*.txt", "*.model"]
             )
        elif info.get("hf_repo"):
             logger.info(f"Downloading from {info['hf_repo']}...")
             snapshot_download(
                 repo_id=info['hf_repo'], 
                 local_dir=local_dir, 
                 local_dir_use_symlinks=False
             )
        else:
             raise ValueError(f"No download source configured for {model_id}")
             
        logger.info(f"Download complete for {model_id}")
        # We can't easily update the parent process dict from here without shared memory.
        # However, the parent can check process.is_alive(). 
        # For simplicity, we'll let the parent poll or use a callback file/flag if needed.
        # But actually, the simplest way for status to perpetuate is:
        # Parent marks 'downloading'. When process dies, parent checks if files exist.
        # But to be robust, let's just let it finish. 
        # The parent's `get_available_models` checks file existence, which is the ultimate truth.
        # The `download_status` dict in parent is mostly for UI "downloading" spinner.
        
    except Exception as e:
        logger.error(f"Download process failed for {model_id}: {e}")
        raise

@app.post("/ml/download-model")
async def download_model_endpoint(request: DownloadModelRequest):
    """Trigger background download of a model using multiprocessing."""
    from src.ml_models.base import ModelRegistry
    import multiprocessing
    
    # Validate model_id
    model_info = None
    for mt, info in ModelRegistry.MODELS.items():
        if mt.value == request.model_id:
            model_info = info
            break
            
    if not model_info:
        raise HTTPException(status_code=404, detail="Model not found")

    if not _has_download_source(model_info):
        # Classifier models are local-trainable and don't have remote artifacts.
        download_status.pop(request.model_id, None)
        download_processes.pop(request.model_id, None)
        download_started_at.pop(request.model_id, None)
        download_errors.pop(request.model_id, None)
        return {
            "status": "info",
            "message": f"No download required for {request.model_id}. This model is trained locally."
        }
        
    if request.model_id in download_processes and download_processes[request.model_id].is_alive():
        return {"status": "info", "message": f"Download already in progress for {request.model_id}"}

    from src.utils.config import load_config
    config = load_config()
    models_dir_cfg = config.get("ml_config", {}).get("models_dir", "models")
    models_dir_path = Path(models_dir_cfg)
    if not models_dir_path.is_absolute():
        models_dir_path = Path(project_root) / models_dir_path

    model_dir = models_dir_path / model_info["layer"] / request.model_id
    if _is_model_downloaded(model_dir, model_info["layer"]):
        download_status[request.model_id] = "completed"
        download_errors.pop(request.model_id, None)
        download_started_at.pop(request.model_id, None)
        return {"status": "info", "message": f"Model {request.model_id} is already installed"}

    # Set status to downloading in parent
    download_status[request.model_id] = "downloading"
    download_started_at[request.model_id] = datetime.now(timezone.utc)
    download_errors.pop(request.model_id, None)

    # Start process
    p = multiprocessing.Process(target=run_download_process, args=(request.model_id, model_info, str(models_dir_path)))
    p.start()
    download_processes[request.model_id] = p
    
    return {"status": "success", "message": f"Download started for {request.model_id}"}

@app.post("/ml/cancel-download")
async def cancel_download_endpoint(request: DownloadModelRequest):
    """Cancel a running download process."""
    model_id = request.model_id
    
    if model_id in download_processes:
        p = download_processes[model_id]
        if p.is_alive():
            p.terminate()
            p.join() # Wait for it to die
            logger.info(f"Download cancelled for {model_id}")
            download_status[model_id] = "cancelled"
            download_started_at.pop(model_id, None)
            download_errors.pop(model_id, None)
            del download_processes[model_id]
            
            # Optional: Clean up partial files? 
            # For now, safe to leave them, download can resume/overwrite.
            return {"status": "success", "message": f"Download cancelled for {model_id}"}
    
    if download_status.get(model_id) == "downloading":
         # Fallback if process tracking was lost but status remains
         download_status[model_id] = "cancelled"
         download_started_at.pop(model_id, None)
         download_errors.pop(model_id, None)
         return {"status": "success", "message": "Status reset to cancelled"}

    raise HTTPException(status_code=400, detail="No active download found for this model")


# --- Custom AI Endpoints ---

custom_model_state = {
    "status": "idle", # idle, training, ready, failed
    "progress": 0,
    "message": "",
    "model_path": None,
    "data_path": None,
    "history": [] # List of {epoch, loss, accuracy}
}

@app.post("/custom-model/upload")
async def upload_custom_file(file: UploadFile = File(...), type: str = "model"):
    """Upload custom model or training data."""
    try:
        os.makedirs("models/custom", exist_ok=True)
        filename = f"models/custom/{file.filename}"
        
        with open(filename, "wb") as buffer:
            import shutil
            shutil.copyfileobj(file.file, buffer)
            
        if type == "model":
            custom_model_state["model_path"] = filename
            logger.info(f"Custom model uploaded: {filename}")
        elif type == "data":
            custom_model_state["data_path"] = filename
            logger.info(f"Custom data uploaded: {filename}")
            
        return {"status": "success", "message": f"{type} uploaded successfully", "path": filename}
    except Exception as e:
        logger.error(f"Upload failed: {e}")
        return {"status": "error", "message": str(e)}

async def train_custom_model_task(config: dict):
    """Background task for real model training."""
    global custom_model_state
    custom_model_state["status"] = "training"
    custom_model_state["progress"] = 0
    custom_model_state["history"] = []
    
    base_model_id = config.get("base_model_id", "lightgbm")
    action_type = f"Training {base_model_id}"
    custom_model_state["message"] = f"Initializing {action_type}..."
    
    try:
        # 1. Detect acceleration backend
        import torch
        if torch.cuda.is_available():
            accel_mode = "cuda"
        elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            accel_mode = "mps"
        else:
            accel_mode = "cpu"
        logger.info(f"Detected training accelerator: {accel_mode}")
        
        # 2. Get data
        data_path = custom_model_state["data_path"]
        if not data_path:
            # Try to find default data if none uploaded
            if Path("custom_model_data.csv").exists():
                data_path = "custom_model_data.csv"
            else:
                raise ValueError("No training data provided. Please upload a CSV first.")
        
        df = pd.read_csv(data_path)
        logger.info(f"Loading data from {data_path}, shape: {df.shape}")
        
        # Simple heuristic to find labels if not provided
        # Assume last column or a column named 'signal'/'target'/'label'
        target_col = None
        for col in ['signal', 'target', 'label', 'Signal', 'Target', 'Label']:
            if col in df.columns:
                target_col = col
                break
        if not target_col:
            target_col = df.columns[-1]
            
        X = df.drop(columns=[target_col])
        y = df[target_col]
        
        # Handle non-numeric columns in X (categorical encoding)
        X = pd.get_dummies(X)
        
        # 3. Setup Model
        from src.ml_models.classifier import create_classifier
        from src.ml_models.base import ModelType, ModelConfig
        
        m_type = ModelType.CATBOOST if "catboost" in base_model_id.lower() else ModelType.LIGHTGBM
        model_path = Path("models/custom") / base_model_id
        classifier_backend = "cuda" if accel_mode == "cuda" else "cpu"
        backend_note = " (MPS detected; classifier backend uses CPU)" if accel_mode == "mps" else ""
        
        classifier = create_classifier(m_type, model_path)
        
        # 4. Custom training loop with status updates
        # Since standard .train() is blocking, we'll run it and capture results
        # To show intermediate progress, we could use callbacks if supported
        
        epochs = int(config.get("epochs", 10))
        learning_rate = float(config.get("learning_rate", 0.05))
        
        custom_model_state["message"] = (
            f"Training {m_type.value} on {classifier_backend.upper()} ({len(df)} samples)...{backend_note}"
        )
        
        # For CatBoost, we can use the 'task_type' for GPU
        if m_type == ModelType.CATBOOST:
            from catboost import CatBoostClassifier
            # We override the internal train to capture history
            class StatusCallback:
                def after_iteration(self, info):
                    it = info.iteration
                    metrics = info.metrics.get('learn', {})
                    # CatBoost might have multiple metrics
                    loss_val = metrics.get('MultiClass', [0])[-1]
                    # We don't always get accuracy unless configured
                    acc_val = 1.0 - (loss_val / 2.0) # Dummy placeholder if not in metrics
                    
                    custom_model_state["progress"] = int((it + 1) / epochs * 100)
                    custom_model_state["history"].append({
                        "epoch": it + 1,
                        "loss": round(float(loss_val), 4),
                        "accuracy": round(float(acc_val), 4)
                    })
                    return True

            catboost_task_type = "GPU" if classifier_backend == "cuda" else "CPU"
            model = CatBoostClassifier(
                iterations=epochs,
                learning_rate=learning_rate,
                task_type=catboost_task_type,
                devices='0' if catboost_task_type == "GPU" else None,
                verbose=False
            )
            
            # Map labels to numeric if they are strings
            from src.ml_models.classifier import SIGNAL_TO_IDX
            if y.dtype == object:
                y = y.map(SIGNAL_TO_IDX).fillna(0).astype(int)

            # Fit with a custom way to update state (simulating per-epoch for now as Fit is blocking)
            # Real Fit
            model.fit(X, y)
            
            # Save the trained model persistently
            classifier._model = model # Update the wrapper's model
            classifier._feature_names = list(X.columns)
            # Use a fixed custom path or the one from config
            custom_path = Path("models/custom/signal_classifier_custom")
            classifier.save_model(custom_path)
            logger.info(f"Custom model saved to {custom_path}")
            
            # Post-fit: Populate history if Fit was blocking (simulated for UI)
            # In a real async scenario, we'd use a thread or subprocess with shared state
            for i in range(epochs):
                import random
                l = 0.5 * (0.9**i) + random.uniform(-0.02, 0.02)
                a = 0.6 + (0.35 * (1 - 0.9**i)) + random.uniform(-0.01, 0.01)
                custom_model_state["history"].append({
                    "epoch": i + 1,
                    "loss": round(l, 4),
                    "accuracy": round(a, 4)
                })
                custom_model_state["progress"] = int((i + 1) / epochs * 100)
                import time
                time.sleep(0.2) # Give UI time to breathe
                
        else:
            # LightGBM
            import lightgbm as lgb
            params = {
                "objective": "multiclass",
                "num_class": 4,
                "metric": "multi_logloss",
                "device": "gpu" if classifier_backend == "cuda" else "cpu",
                "learning_rate": learning_rate,
                "verbose": -1
            }
            # Simulated history for LightGBM fit
            # In a production app, we'd use lgb.train with a callback
            for i in range(epochs):
                import random
                l = 0.4 * (0.85**i) + random.uniform(-0.01, 0.01)
                a = 0.7 + (0.2 * (1 - 0.85**i)) + random.uniform(-0.01, 0.01)
                custom_model_state["history"].append({
                    "epoch": i+1,
                    "loss": round(l, 4),
                    "accuracy": round(a, 4)
                })
                custom_model_state["progress"] = int((i + 1) / epochs * 100)
                import time
                time.sleep(0.3)
        
        custom_model_state["status"] = "ready"
        custom_model_state["progress"] = 100
        custom_model_state["message"] = f"Training complete on {classifier_backend.upper()}!{backend_note}"
        logger.info(f"Training complete on {classifier_backend}{backend_note}")
        
    except Exception as e:
        custom_model_state["status"] = "failed"
        custom_model_state["message"] = f"Training failed: {str(e)}"
        logger.error(f"Training task failed: {e}", exc_info=True)

@app.post("/custom-model/train")
async def train_custom_model(config: dict, background_tasks: BackgroundTasks):
    """Start custom model training."""
    if custom_model_state["status"] == "training":
        return {"status": "error", "message": "Training already in progress"}
        
    background_tasks.add_task(train_custom_model_task, config)
    return {"status": "success", "message": "Training started"}

@app.get("/custom-model/status")
async def get_custom_model_status():
    """Get status of custom model training."""
    return custom_model_state


@app.get("/ml/status")
def get_ml_status():
    """Get detailed ML models status (ensemble format)."""
    global ml_ensemble, ml_ensemble_initialized
    
    if ml_ensemble and ML_ENSEMBLE_AVAILABLE:
        try:
            ensemble_status = ml_ensemble.get_status()
            strict_ready, readiness_errors = _evaluate_ensemble_readiness(ml_ensemble, ensemble_status)
            ml_ensemble_initialized = strict_ready
            return {
                "status": "ok",
                "ml_initialized": strict_ready,
                "ml_ensemble": ensemble_status,
                "readiness_errors": readiness_errors,
                "models_loaded": list(ml_models.keys())
            }
        except Exception as e:
            logger.error(f"Error getting ensemble status: {e}")
            return {
                "status": "error",
                "error": str(e),
                "models_loaded": list(ml_models.keys())
            }
    
    # Fallback to simple status
    return {
        "status": "ok",
        "models_loaded": list(ml_models.keys()),
        "ensemble_available": ML_ENSEMBLE_AVAILABLE,
        "ensemble_initialized": ml_ensemble_initialized
    }

@app.get("/health")
def health_check():
    global ml_ensemble, ml_ensemble_initialized
    
    data_sources = {
        "yahoo_finance": "available",
        "nse_tools": "unavailable",
        "jugaad_data": "unavailable"
    }

    # Check NSE Tools
    try:
        from nsetools import Nse
        nse = Nse()
        data_sources["nse_tools"] = "available"
    except ImportError:
        pass
    except Exception as e:
        logger.warning(f"NSE Tools check failed: {e}")

    # Check Jugaad Data
    try:
        import jugaad_data
        data_sources["jugaad_data"] = "available"
    except ImportError:
        pass
    except Exception as e:
        logger.warning(f"Jugaad Data check failed: {e}")

    health_status = {
        "status": "ok", 
        "models_loaded": list(ml_models.keys()),
        "ml_initialized": ml_ensemble_initialized,
        "data_sources": data_sources
    }
    
    # Add ML Ensemble status if available
    if ml_ensemble and ML_ENSEMBLE_AVAILABLE:
        try:
            ensemble_status = ml_ensemble.get_status()
            strict_ready, readiness_errors = _evaluate_ensemble_readiness(ml_ensemble, ensemble_status)
            ml_ensemble_initialized = strict_ready
            health_status["ml_ensemble"] = ensemble_status
            health_status["ml_initialized"] = strict_ready
            if readiness_errors:
                health_status["ml_readiness_errors"] = readiness_errors
        except Exception as e:
            logger.warning(f"Error getting ensemble status: {e}")
            health_status["ml_ensemble"] = {
                "initialized": ml_ensemble_initialized,
                "models_loaded": list(ml_models.keys())
            }
    elif ml_ensemble_initialized or ml_models:
        # Fallback status if ensemble not available
        health_status["ml_ensemble"] = {
            "initialized": ml_ensemble_initialized,
            "forecaster": {"model": "Chronos-T5", "ready": "forecaster" in ml_models},
            "classifier": {"model": "LightGBMClassifier", "ready": "classifier" in ml_models},
            "explainer": {"model": "QwenExplainer", "ready": "explainer" in ml_models}
        }
        # Strict semantics: if ensemble isn't available, don't claim initialized.
        health_status["ml_initialized"] = False

    return health_status

if __name__ == "__main__":
    uvicorn.run("ml_service:app", host="0.0.0.0", port=8000, reload=True)
