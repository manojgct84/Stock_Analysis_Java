import pandas as pd
import numpy as np
import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Dict, Any, Optional
import logging

logger = logging.getLogger(__name__)

class Backtester:
    """
    Performs walk-forward validation (backtesting) using the loaded forecaster.
    Adapted for Stocron ML Service.
    """
    
    def __init__(
        self,
        forecaster,
        learning_state_path: Optional[str] = None,
        learning_alpha: float = 0.20,
    ):
        self.forecaster = forecaster
        self.learning_alpha = float(np.clip(learning_alpha, 0.05, 0.8))
        self.learning_enabled = bool(learning_state_path)
        self._state_lock = threading.Lock()
        self._learning_state_path = Path(learning_state_path).expanduser() if learning_state_path else None
        self._learning_state: Dict[str, Any] = self._load_learning_state()

    def run(
        self,
        prices: List[float],
        symbol: Optional[str] = None,
        dates: List[str] = None,
        test_size: int = 90,
        min_train_size: int = 60,
        step_size: int = 15,
        horizon: int = 15,
        enable_baseline_fallback: bool = True,
    ) -> Dict[str, Any]:
        """
        Run walk-forward validation.
        
        Args:
            prices: List of historical closing prices
            dates: Optional list of date strings corresponding to prices
            test_size: Number of recent days to use for testing window
            min_train_size: Minimum history needed
            step_size: Step size for walk-forward
            horizon: Forecast horizon
            
        Returns:
            Dict containing metrics and prediction details
        """
        if len(prices) < min_train_size + horizon:
             return {"error": f"Insufficient history: {len(prices)} < {min_train_size} + {horizon}"}

        if step_size <= 0:
            step_size = 1

        predictions = []
        errors_abs = []
        errors_sq = []
        errors_pct = []
        directional_hits = 0
        directional_total = 0
        one_step_hits = 0
        one_step_total = 0
        window_directional = []
        latest_learning_payload: Optional[Dict[str, Any]] = None
        
        # Determine split points
        total_len = len(prices)
        max_start_idx = total_len - horizon
        start_idx = max(min_train_size, total_len - test_size)
        if start_idx > max_start_idx:
            # Ensure we still evaluate at least one window when history is just enough.
            start_idx = min_train_size

        if start_idx > max_start_idx:
            return {"error": "No valid backtest windows could be created from the provided history."}

        window_indices = list(range(start_idx, max_start_idx + 1, step_size))
        if window_indices and window_indices[-1] != max_start_idx:
            # Always include the latest possible window.
            window_indices.append(max_start_idx)

        fallback_windows = 0
        skipped_windows = 0
        
        # Walk forward
        for i in window_indices:
            # Training data: everything up to i
            train_history = prices[:i]
            
            # Actual future: data from i to i+horizon
            actual_future = prices[i : i + horizon]
            
            if len(actual_future) < horizon:
                break
            
            # Current date (last date of training data)
            current_date = dates[i-1] if dates and i > 0 else f"Day {i}"

            # Generate forecast across both legacy and ensemble forecaster interfaces.
            # Prefer pandas Series first because src.ml_models forecasters expect it.
            try:
                raw_result = self.forecaster.forecast(pd.Series(train_history, dtype=float), horizon=horizon)
            except Exception:
                # Legacy forecaster may expect list input.
                raw_result = self.forecaster.forecast(train_history, horizon)

            result = self._extract_forecast(raw_result, horizon)
            pred_values = result.get("forecast", [])
            lower_bound = result.get("lower_bound", [])
            upper_bound = result.get("upper_bound", [])
            model_used = result.get("model_used", "primary")
            raw_pred_values = list(pred_values) if pred_values else []

            # Some implementations return non-fatal note strings (e.g., mock mode)
            # in `error` while still providing usable forecast arrays.
            if result.get("error") and not pred_values:
                logger.warning(f"Forecast failed at {current_date}: {result['error']}")
            
            if not pred_values or len(pred_values) != len(actual_future):
                if enable_baseline_fallback:
                    baseline = self._baseline_forecast(train_history, horizon)
                    pred_values = baseline["forecast"]
                    lower_bound = baseline["lower_bound"]
                    upper_bound = baseline["upper_bound"]
                    model_used = baseline["model_used"]
                    fallback_windows += 1
                    raw_pred_values = list(pred_values)
                else:
                    skipped_windows += 1
                    continue

            # Adaptive learning calibration:
            # Apply symbol-specific, daily-updated correction before scoring/output.
            last_observed = float(train_history[-1])
            calibrated = self._apply_learning_adjustment(
                symbol=symbol,
                last_observed=last_observed,
                forecast_values=pred_values,
                lower_bound=lower_bound,
                upper_bound=upper_bound,
            )
            pred_values = calibrated["forecast"]
            lower_bound = calibrated["lower_bound"]
            upper_bound = calibrated["upper_bound"]

            latest_learning_payload = {
                "current_date": current_date,
                "last_observed": last_observed,
                "actual": list(actual_future),
                "predicted_raw": list(raw_pred_values),
                "predicted_adjusted": list(pred_values),
            }
                
            # Convert to numpy for calc
            pred_arr = np.array(pred_values)
            actual_arr = np.array(actual_future)
            # Metrics
            ae = np.abs(pred_arr - actual_arr)
            errors_abs.extend(ae)
            
            se = (pred_arr - actual_arr) ** 2
            errors_sq.extend(se)
            
            # Avoid division by zero
            safe_actual = np.where(actual_arr == 0, 1e-9, actual_arr)
            pe = np.abs((pred_arr - actual_arr) / safe_actual)
            errors_pct.extend(pe)

            # Directional hit metrics (industry-practical for trading systems)
            pred_moves = np.diff(np.concatenate(([last_observed], pred_arr)))
            actual_moves = np.diff(np.concatenate(([last_observed], actual_arr)))
            eps = max(1e-9, abs(last_observed) * 1e-4)  # 1 bps neutral band
            pred_sign = self._direction_sign(pred_moves, eps)
            actual_sign = self._direction_sign(actual_moves, eps)
            step_hits = pred_sign == actual_sign
            step_hit_count = int(np.sum(step_hits))
            step_total = int(len(step_hits))
            first_step_correct = bool(step_hits[0]) if step_total > 0 else False

            directional_hits += step_hit_count
            directional_total += step_total
            if step_total > 0:
                one_step_total += 1
                if first_step_correct:
                    one_step_hits += 1

            annualized_vol = self._window_volatility(train_history)
            window_directional.append({
                "volatility": annualized_vol,
                "hits": step_hit_count,
                "total": step_total,
                "one_step_correct": first_step_correct,
            })
            
            predictions.append({
                "date": current_date,
                "actual": actual_future,
                "predicted": pred_values,
                "lower_bound": lower_bound,
                "upper_bound": upper_bound,
                "horizon": horizon,
                "model_used": model_used,
                "directional_hit_rate_pct": round((step_hit_count / step_total) * 100.0, 2) if step_total else 0.0,
                "one_step_correct": first_step_correct,
                "volatility_annualized": round(annualized_vol, 6),
                "learning_applied": calibrated["applied"],
                "learning_strength": calibrated["strength"],
            })

        directional = self._summarize_directional(directional_hits, directional_total, one_step_hits, one_step_total)
        regime_hit_rate = self._summarize_regime_hit_rate(window_directional)
        learning_status = self._update_learning_state(
            symbol=symbol,
            dates=dates,
            latest_payload=latest_learning_payload,
        )

        if not errors_abs:
            return {
                "metrics": {"mae": 0, "rmse": 0, "mape": 0},
                "predictions": [],
                "total_samples": 0,
                "total_windows": 0,
                "total_points": 0,
                "attempted_windows": len(window_indices),
                "fallback_windows": fallback_windows,
                "skipped_windows": skipped_windows,
                "directional": directional,
                "regime_hit_rate": regime_hit_rate,
                "learning": learning_status,
            }

        # Aggregate metrics
        mae = float(np.mean(errors_abs))
        rmse = float(np.sqrt(np.mean(errors_sq)))
        mape = float(np.mean(errors_pct)) * 100
        
        return {
            "metrics": {
                "mae": round(mae, 2),
                "rmse": round(rmse, 2),
                "mape": round(mape, 2)
            },
            "predictions": predictions, 
            # For UI, total_samples means number of rolling windows.
            "total_samples": len(predictions),
            "total_windows": len(predictions),
            "total_points": len(errors_abs),
            "attempted_windows": len(window_indices),
            "fallback_windows": fallback_windows,
            "skipped_windows": skipped_windows,
            "directional": directional,
            "regime_hit_rate": regime_hit_rate,
            "learning": learning_status,
        }

    def _load_learning_state(self) -> Dict[str, Any]:
        """Load persisted adaptive learning state from disk."""
        if not self.learning_enabled or self._learning_state_path is None:
            return {}
        try:
            if not self._learning_state_path.exists():
                return {}
            with self._learning_state_path.open("r", encoding="utf-8") as f:
                data = json.load(f)
            return data if isinstance(data, dict) else {}
        except Exception as e:
            logger.warning(f"Failed to load backtest learning state: {e}")
            return {}

    def _save_learning_state(self) -> None:
        """Persist adaptive learning state atomically."""
        if not self.learning_enabled or self._learning_state_path is None:
            return
        try:
            self._learning_state_path.parent.mkdir(parents=True, exist_ok=True)
            tmp_path = self._learning_state_path.with_suffix(self._learning_state_path.suffix + ".tmp")
            with tmp_path.open("w", encoding="utf-8") as f:
                json.dump(self._learning_state, f, separators=(",", ":"), ensure_ascii=True)
            tmp_path.replace(self._learning_state_path)
        except Exception as e:
            logger.warning(f"Failed to persist backtest learning state: {e}")

    def _learning_day_key(self, dates: Optional[List[str]]) -> str:
        """Resolve day key used for once-per-day online updates."""
        if dates:
            for raw in reversed(dates):
                if not raw:
                    continue
                try:
                    return pd.to_datetime(raw).strftime("%Y-%m-%d")
                except Exception:
                    continue
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")

    def _symbol_learning_state(self, symbol: Optional[str]) -> Optional[Dict[str, Any]]:
        if not self.learning_enabled or not symbol:
            return None
        with self._state_lock:
            symbols = self._learning_state.setdefault("symbols", {})
            state = symbols.get(symbol)
            if not isinstance(state, dict):
                state = {
                    "samples": 0,
                    "bias_ema": 0.0,
                    "move_scale_ema": 1.0,
                    "last_learn_date": None,
                    "updated_at": None,
                }
                symbols[symbol] = state
            return state

    def _blend_learning_adjustment(
        self,
        values: List[float],
        last_observed: float,
        strength: float,
        bias_ema: float,
        move_scale_ema: float,
    ) -> List[float]:
        adjusted = []
        bias = float(np.clip(bias_ema, -0.25, 0.25))
        move_scale = float(np.clip(move_scale_ema, 0.60, 1.70))
        for v in values:
            base = float(v)
            calibrated = last_observed + ((base - last_observed) * move_scale)
            calibrated = calibrated * (1.0 + bias)
            blended = base + (strength * (calibrated - base))
            adjusted.append(max(1e-9, float(blended)))
        return adjusted

    def _apply_learning_adjustment(
        self,
        symbol: Optional[str],
        last_observed: float,
        forecast_values: List[float],
        lower_bound: List[float],
        upper_bound: List[float],
    ) -> Dict[str, Any]:
        """Apply learned bias + movement calibration before scoring."""
        state = self._symbol_learning_state(symbol)
        if not state or not forecast_values:
            return {
                "forecast": list(forecast_values),
                "lower_bound": list(lower_bound),
                "upper_bound": list(upper_bound),
                "applied": False,
                "strength": 0.0,
            }

        samples = int(state.get("samples", 0))
        if samples <= 0:
            return {
                "forecast": list(forecast_values),
                "lower_bound": list(lower_bound),
                "upper_bound": list(upper_bound),
                "applied": False,
                "strength": 0.0,
            }

        # Gradually increase adaptation strength with evidence.
        strength = float(np.clip((samples / 30.0) * 0.45, 0.05, 0.45))
        bias_ema = float(state.get("bias_ema", 0.0))
        move_scale_ema = float(state.get("move_scale_ema", 1.0))

        adjusted_forecast = self._blend_learning_adjustment(
            values=list(forecast_values),
            last_observed=last_observed,
            strength=strength,
            bias_ema=bias_ema,
            move_scale_ema=move_scale_ema,
        )

        adjusted_lower = (
            self._blend_learning_adjustment(
                values=list(lower_bound),
                last_observed=last_observed,
                strength=strength,
                bias_ema=bias_ema,
                move_scale_ema=move_scale_ema,
            ) if lower_bound else []
        )
        adjusted_upper = (
            self._blend_learning_adjustment(
                values=list(upper_bound),
                last_observed=last_observed,
                strength=strength,
                bias_ema=bias_ema,
                move_scale_ema=move_scale_ema,
            ) if upper_bound else []
        )

        return {
            "forecast": adjusted_forecast,
            "lower_bound": adjusted_lower,
            "upper_bound": adjusted_upper,
            "applied": True,
            "strength": round(strength, 4),
        }

    def _update_learning_state(
        self,
        symbol: Optional[str],
        dates: Optional[List[str]],
        latest_payload: Optional[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """Update symbol calibration once per day from latest realized backtest window."""
        state = self._symbol_learning_state(symbol)
        if not state:
            return {"enabled": False}

        day_key = self._learning_day_key(dates)
        prior_samples = int(state.get("samples", 0))
        if state.get("last_learn_date") == day_key:
            return {
                "enabled": True,
                "symbol": symbol,
                "samples": prior_samples,
                "last_learn_date": state.get("last_learn_date"),
                "bias_pct": round(float(state.get("bias_ema", 0.0)) * 100.0, 2),
                "move_scale": round(float(state.get("move_scale_ema", 1.0)), 4),
                "daily_update_applied": False,
            }

        if not latest_payload:
            return {
                "enabled": True,
                "symbol": symbol,
                "samples": prior_samples,
                "last_learn_date": state.get("last_learn_date"),
                "bias_pct": round(float(state.get("bias_ema", 0.0)) * 100.0, 2),
                "move_scale": round(float(state.get("move_scale_ema", 1.0)), 4),
                "daily_update_applied": False,
            }

        actual = np.array(latest_payload.get("actual", []), dtype=float)
        predicted_raw = np.array(latest_payload.get("predicted_raw", []), dtype=float)
        last_observed = float(latest_payload.get("last_observed", 0.0))

        if actual.size == 0 or predicted_raw.size == 0:
            return {
                "enabled": True,
                "symbol": symbol,
                "samples": prior_samples,
                "last_learn_date": state.get("last_learn_date"),
                "bias_pct": round(float(state.get("bias_ema", 0.0)) * 100.0, 2),
                "move_scale": round(float(state.get("move_scale_ema", 1.0)), 4),
                "daily_update_applied": False,
            }

        n = min(actual.size, predicted_raw.size)
        actual = actual[:n]
        predicted_raw = predicted_raw[:n]

        safe_actual = np.where(np.abs(actual) < 1e-9, 1e-9, actual)
        mean_pct_error = float(np.mean((actual - predicted_raw) / safe_actual))

        pred_terminal_move = float(abs(predicted_raw[-1] - last_observed))
        actual_terminal_move = float(abs(actual[-1] - last_observed))
        if pred_terminal_move < 1e-9:
            move_scale = 1.0
        else:
            move_scale = float(np.clip(actual_terminal_move / pred_terminal_move, 0.50, 1.80))

        prev_bias = float(state.get("bias_ema", 0.0))
        prev_scale = float(state.get("move_scale_ema", 1.0))
        alpha = self.learning_alpha
        new_bias = ((1.0 - alpha) * prev_bias) + (alpha * mean_pct_error)
        new_scale = ((1.0 - alpha) * prev_scale) + (alpha * move_scale)

        with self._state_lock:
            state["samples"] = int(state.get("samples", 0)) + 1
            state["bias_ema"] = float(np.clip(new_bias, -0.35, 0.35))
            state["move_scale_ema"] = float(np.clip(new_scale, 0.50, 1.80))
            state["last_learn_date"] = day_key
            state["updated_at"] = datetime.now(timezone.utc).isoformat()
            self._save_learning_state()

        return {
            "enabled": True,
            "symbol": symbol,
            "samples": int(state.get("samples", 0)),
            "last_learn_date": state.get("last_learn_date"),
            "bias_pct": round(float(state.get("bias_ema", 0.0)) * 100.0, 2),
            "move_scale": round(float(state.get("move_scale_ema", 1.0)), 4),
            "daily_update_applied": True,
        }

    def _extract_forecast(self, result, horizon: int) -> Dict[str, Any]:
        """
        Normalize multiple forecaster return types into a dict shape.

        Supports:
        - legacy dict return from ml-service forecaster
        - ForecastOutput object from src/ml_models.forecaster
        """
        if isinstance(result, dict):
            return {
                "error": result.get("error"),
                "forecast": result.get("forecast", []),
                "lower_bound": result.get("lower_bound", result.get("lowerBound", [])),
                "upper_bound": result.get("upper_bound", result.get("upperBound", [])),
                "model_used": result.get("model_used", result.get("modelUsed", "legacy")),
            }

        success = getattr(result, "success", True)
        if success is False:
            return {"error": getattr(result, "error", "Forecast failed"), "forecast": []}

        predictions = getattr(result, "predictions", None)
        intervals = getattr(result, "prediction_intervals", {}) or {}

        forecast_values = []
        if predictions is not None:
            if hasattr(predictions, "tolist"):
                forecast_values = predictions.tolist()
            else:
                forecast_values = list(predictions)

        lower = []
        for key in ("lower_50", "lower_25", "lower_10"):
            value = intervals.get(key)
            if value is not None:
                lower = value.tolist() if hasattr(value, "tolist") else list(value)
                break

        upper = []
        for key in ("upper_50", "upper_75", "upper_90"):
            value = intervals.get(key)
            if value is not None:
                upper = value.tolist() if hasattr(value, "tolist") else list(value)
                break

        # Ensure predictable lengths for downstream walk-forward slicing.
        forecast_values = forecast_values[:horizon]
        lower = lower[:horizon] if lower else []
        upper = upper[:horizon] if upper else []

        return {
            "error": getattr(result, "error", None),
            "forecast": forecast_values,
            "lower_bound": lower,
            "upper_bound": upper,
            "model_used": getattr(result, "model_used", "primary"),
        }

    def _direction_sign(self, deltas: np.ndarray, epsilon: float) -> np.ndarray:
        """Map price deltas to {-1,0,1} with a neutral dead-band."""
        return np.where(deltas > epsilon, 1, np.where(deltas < -epsilon, -1, 0))

    def _window_volatility(self, history: List[float], lookback: int = 60) -> float:
        """Annualized volatility from trailing log returns in training history."""
        arr = np.array(history, dtype=float)
        arr = np.clip(arr, 1e-9, None)
        if arr.size < 3:
            return 0.0
        returns = np.diff(np.log(arr))
        returns = returns[-min(lookback, returns.size):]
        if returns.size < 2:
            return 0.0
        return float(np.std(returns) * np.sqrt(252.0))

    def _summarize_directional(
        self,
        directional_hits: int,
        directional_total: int,
        one_step_hits: int,
        one_step_total: int,
    ) -> Dict[str, Any]:
        overall_hit_rate = (directional_hits / directional_total * 100.0) if directional_total else 0.0
        one_step_hit_rate = (one_step_hits / one_step_total * 100.0) if one_step_total else 0.0
        return {
            "overall_hit_rate_pct": round(overall_hit_rate, 2),
            "overall_hits": directional_hits,
            "overall_total": directional_total,
            "one_step_hit_rate_pct": round(one_step_hit_rate, 2),
            "one_step_hits": one_step_hits,
            "one_step_total": one_step_total,
        }

    def _summarize_regime_hit_rate(self, windows: List[Dict[str, Any]]) -> Dict[str, Any]:
        if not windows:
            return {
                "thresholds_annualized_vol": {"low_max": 0.0, "high_min": 0.0},
                "low_vol": {"hit_rate_pct": 0.0, "hits": 0, "total": 0, "windows": 0},
                "medium_vol": {"hit_rate_pct": 0.0, "hits": 0, "total": 0, "windows": 0},
                "high_vol": {"hit_rate_pct": 0.0, "hits": 0, "total": 0, "windows": 0},
            }

        vols = np.array([float(w.get("volatility", 0.0)) for w in windows], dtype=float)
        low_thr = float(np.percentile(vols, 33))
        high_thr = float(np.percentile(vols, 66))

        buckets = {
            "low_vol": {"hits": 0, "total": 0, "windows": 0},
            "medium_vol": {"hits": 0, "total": 0, "windows": 0},
            "high_vol": {"hits": 0, "total": 0, "windows": 0},
        }

        for w in windows:
            vol = float(w.get("volatility", 0.0))
            if vol <= low_thr:
                key = "low_vol"
            elif vol >= high_thr:
                key = "high_vol"
            else:
                key = "medium_vol"

            buckets[key]["hits"] += int(w.get("hits", 0))
            buckets[key]["total"] += int(w.get("total", 0))
            buckets[key]["windows"] += 1

        for key in ("low_vol", "medium_vol", "high_vol"):
            total = buckets[key]["total"]
            hits = buckets[key]["hits"]
            hit_rate = (hits / total * 100.0) if total else 0.0
            buckets[key]["hit_rate_pct"] = round(hit_rate, 2)

        return {
            "thresholds_annualized_vol": {
                "low_max": round(low_thr, 6),
                "high_min": round(high_thr, 6),
            },
            **buckets,
        }

    def _baseline_forecast(self, history: List[float], horizon: int) -> Dict[str, Any]:
        """
        Robust deterministic baseline:
        EWMA level + blended drift + volatility-based interval.
        """
        arr = np.array(history, dtype=float)
        if arr.size == 0:
            return {
                "forecast": [0.0] * horizon,
                "lower_bound": [0.0] * horizon,
                "upper_bound": [0.0] * horizon,
                "model_used": "baseline-ewma-drift",
            }

        # Prevent log/ratio issues.
        arr = np.clip(arr, 1e-6, None)

        if arr.size == 1:
            base = float(arr[-1])
            forecast = [base for _ in range(horizon)]
            return {
                "forecast": forecast,
                "lower_bound": forecast,
                "upper_bound": forecast,
                "model_used": "baseline-ewma-drift",
            }

        returns = np.diff(np.log(arr))
        recent = returns[-min(20, returns.size):]
        long = returns[-min(120, returns.size):]
        drift = float(0.7 * np.mean(recent) + 0.3 * np.mean(long))
        drift = float(np.clip(drift, -0.03, 0.03))

        vol = float(np.std(recent)) if recent.size > 1 else 0.0
        vol = max(vol, 1e-4)

        # EWMA smoothed anchor price.
        alpha = 0.25
        ewma = float(arr[0])
        for v in arr[1:]:
            ewma = alpha * float(v) + (1.0 - alpha) * ewma

        forecast = []
        lower = []
        upper = []
        for step in range(1, horizon + 1):
            level = max(1e-6, ewma * float(np.exp(drift * step)))
            band = float(np.exp(1.28 * vol * np.sqrt(step)))  # ~80% interval proxy
            forecast.append(level)
            lower.append(level / band)
            upper.append(level * band)

        return {
            "forecast": forecast,
            "lower_bound": lower,
            "upper_bound": upper,
            "model_used": "baseline-ewma-drift",
        }
