---
name: java-backend-migration
description: Guide for migrating the Stock Analysis app backend from Python to Java (Spring Boot)
---

# Java Backend Migration Skill

Use this skill when you need to create or work on the Java Spring Boot backend for the Stock Analysis application.

## 1. Project Setup
Initialize a new Spring Boot application in `backend/`:

```bash
# Recommended stack
- Java: 21 (LTS)
- Build Tool: Gradle (Kotlin DSL)
- Framework: Spring Boot 3.3+
- Dependencies:
  - spring-boot-starter-web (REST API)
  - spring-boot-starter-data-jpa (Persistence if needed)
  - tablesaw-core (DataFrames for analysis logic porting)
  - djl-api (Deep Java Library for potential ML integration)
  - lombok (Boilerplate reduction)
```

## 2. API Design & Controller Mapping
Map the existing Python analysis flow to REST Controllers:

### `AnalysisController` (`/api/analysis`)
- `POST /analyze`: Accepts symbol, risk profile. Returns comprehensive analysis (indicators, scores).
  - *Source Logic*: `app.run_analysis()` -> `src/analysis/technical.py`

### `MarketDataController` (`/api/market-data`)
- `GET /search`: Symbol search/autocomplete.
  - *Source Logic*: `src/data/loader.py`
- `GET /history`: Fetch OHLCV data.
  - *Source Logic*: `yfinance` / `nsepython` calls in `src/data/`

### `UserProfileController` (`/api/user`)
- `POST /profile`: Save/update user risk profile (if persistence added).
- *Source Logic*: `render_user_profile()` in `components.py` (currently session-state based).

## 3. Porting Logic (Python → Java-Equivalent)

### Data Fetching (`src/data/*.py`)
- **Yahoo Finance**: Use `YahooFinanceAPI` wrapper or manual HTTP client to query Yahoo endpoints.
- **NSE**: Use direct HTTP client to fetch from NSE India APIs (mimic `nsepython` headers).

### Technical Analysis (`src/analysis/*.py`)
- **Pandas Replacement**: Use **Tablesaw** or **Smile** libraries for DataFrame-like operations.
- **Indicators**: Port logic from `ta` library to Java.
  - *Example*: moving averages, RSI, MACD calculation on `Table` columns.

### ML Models (`src/ml_models/`)
- **Strategy A (Recommended)**: Keep Python for ML (`fastapi` sidecar).
  - Java backend calls Python service for predictions.
- **Strategy B (Native)**: Load ONNX models using DJL (Deep Java Library) if models can be exported to ONNX.

## 4. Functionality Preservation Checklist
- [ ] **Sidebar Inputs**: Ensure API accepts Risk, CAGR, Horizon parameters.
- [ ] **Charts**: specific API response format for Candlestick/Line charts (JSON for Recharts/Highcharts).
- [ ] **Metrics**: Calculate Score, Confidence, and Signal (Buy/Sell/Hold) identically to Python logic.

## 5. Development Workflow
1. Create `backend/` directory.
2. Initialize Spring Boot project.
3. Create Domain Models (`Stock`, `AnalysisResult`, `Indicator`).
4. Implement Services (`MarketDataService`, `TechnicalAnalysisService`).
5. Create Controllers.
6. Verify against existing Python output.
