---
name: stocron-ops
description: Manages the Stocron stock analysis application. Use when you need to start/stop the app, download market data, check logs, or train ML models for the Stocron project.
---

# Stocron Operations Skill

This skill provides operational commands for managing the Stocron application (a containerized stock analysis stack running on Podman).

## When to use this skill

- To start, stop, or restart the application container.
- To view application logs.
- To download stock market data (live or delisted).
- To train machine learning models (classifier).
- To troubleshoot container issues.

## How to use it

### 1. Application Lifecycle

The project includes a helper script `podman-setup.sh` that simplifies container management.

- **Start App**:
  ```bash
  ./podman-setup.sh start
  ```
  Frontend will be available at: http://localhost:5173

- **Stop App**:
  ```bash
  ./podman-setup.sh stop
  ```

- **Restart App**:
  ```bash
  ./podman-setup.sh restart
  ```
  (Equivalent to stop + start)

- **View Logs**:
  ```bash
  ./podman-setup.sh logs
  ```
  Or directly via podman: `podman logs -f stocron-by-rtr`

### 2. Data Management

Data operations are performed inside the running container using `podman exec`.

- **Download Live Stock Data** (with financial statements):
  ```bash
  podman exec stocron-by-rtr python 2-download_all_stocks.py --with-financials
  ```
  *Note: Takes 30-60 mins depending on network speed.*

- **Download Delisted Stocks** (for survivorship bias):
  (Run these strictly in order)
  ```bash
  # 1. Export summary
  podman exec stocron-by-rtr python scripts/download_delisted_stocks.py --export
  # 2. Download historical prices
  podman exec stocron-by-rtr python scripts/download_delisted_stocks.py --download --years 30
  ```

- **Rebuild Database**:
  (Must be run after downloading new data to update DuckDB)
  ```bash
  podman exec stocron-by-rtr python 2-download_all_stocks.py --build-db-only
  ```

### 3. Machine Learning (ML)

- **Download Models**:
  ```bash
  podman exec stocron-by-rtr python 3-download_models.py
  ```
  *Note: Select option 3 (LITE) for systems with <8GB RAM.*

- **Train Classifier**:
  (Must be run after downloading data)
  ```bash
  podman exec stocron-by-rtr python 4-train_classifier.py
  ```

### 4. Troubleshooting

- **"ssh: handshake failed: EOF"**:
  This indicates the Podman machine/VM has crashed (usually OOM).
  **Fix**: Restart the machine.
  ```bash
  podman machine stop
  podman machine start
  ```

- **Update Code without Rebuild**:
  The `podman-setup.sh` script mounts local project source directories into the container.
  - Edit files locally.
  - Refresh the browser (frontend hot-reloads).
  - No container rebuild required.
