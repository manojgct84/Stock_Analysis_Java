---
name: react-material-frontend
description: Guide for building and evolving the Stock Analysis frontend with React + Material UI
---

# React Material Frontend Skill

Use this skill when you need to create or work on the React frontend for the Stock Analysis application.

## 1. Project Setup
Initialize a new React application in `frontend/`:

```bash
# Recommended stack
- Framework: Vite + React + TypeScript
- UI Library: Material UI (MUI) v6
- Icons: Lucide React (for modern, clean icons) or MUI Icons
- Charts: Recharts (for performance and customization)
- State: Zustand (lightweight) or React Query (for API data)
```

## 2. Branding & Theme (MUI)
Customize the MUI Theme to match "Share X" branding:
- **Primary Color**: Indigo (`#6366F1`) to Purple (`#7C3AED`) gradients.
- **Secondary Color**: Orange (`#F59E0B`).
- **Typography**: Inter or Roboto (Google Fonts).
- **Dark/Light Mode**: Support both, default to Light with soft grays (`#F3F4F6`).

## 3. Component Architecture
Map existing legacy UI elements to React components:

### Layout
- `MainLayout.tsx`: Drawer (Sidebar) + AppBar (Header) + Content Area.

### Sidebar Components (`src/components/Sidebar/`)
- `UserProfile.tsx`: Sliders for Risk, CAGR, Horizon.
  - *Ref*: `render_user_profile` in `components.py`.
- `DiscoveryFilters.tsx`: Selects/Inputs for Market Cap, Price Range.
- `UnderTheHood.tsx`: Accordion for AI/ML settings.
  - *Ref*: legacy sidebar behavior.

### Dashboard Components (`src/components/Dashboard/`)
- `StockSearch.tsx`: Autocomplete input for stock symbols.
- `HeroSection.tsx`: Stock price, change, and "Analyze" button.
- `MetricsGrid.tsx`: Cards for Score, Confidence, Signal (Buy/Sell).
  - *Ref*: `render_metric_card` in `charts.py` (logic moved to backend).
- `ChartsContainer.tsx`: Tabs for Price, Technicals, Fundamentals.
  - *Ref*: Plotly charts in `src/ui/charts.py` -> Recharts implementation.

## 4. API Integration
- Create `src/api/client.ts` using Axios.
- Endpoints:
  - `POST /api/analysis`: Triggers analysis.
  - `GET /api/market-data/search`: For search bar.

## 5. Functionality Preservation Checklist
- [ ] **Interactive Sliders**: Real-time state updates in sidebar.
- [ ] **Data Visualization**: Candlestick charts with zooming (use `recharts` or `lightweight-charts`).
- [ ] **ML Insights**: Display "Chronos/Qwen" badges and prediction outputs.
- [ ] **Responsiveness**: Ensure sidebar is collapsible on mobile.

## 6. Development Workflow
1. Create `frontend/` directory.
2. Initialize Vite project.
3. Install MUI and dependencies.
4. Setup `ThemeProvider`.
5. Build Layout and Sidebar.
6. Build Dashboard components.
7. Connect to Java Backend.
