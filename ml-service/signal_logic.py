
from typing import Dict, Any, Tuple, List

class SignalGenerator:
    def __init__(self):
        self.weights = {
            'governance': 0.30,
            'financial': 0.30,
            'valuation': 0.20,
            'market': 0.20
        }
        self.buy_threshold = 65
        self.hold_threshold = 45
        self.avoid_threshold = 30

    def generate_signal(self, scores: Dict[str, float], profile: Dict[str, Any] = None) -> Dict[str, Any]:
        """
        Generate Buy/Sell/Hold signal based on scores.
        """
        gov = scores.get('governance', 0)
        fin = scores.get('financial', 0)
        val = scores.get('valuation', 0)
        mkt = scores.get('market', 0)
        
        # Calculate Weighted Score
        score = (gov * self.weights['governance'] +
                 fin * self.weights['financial'] +
                 val * self.weights['valuation'] +
                 mkt * self.weights['market'])

        # Quality Check (Governance & Financials are critical)
        is_quality = gov > 60 and fin > 60
        is_cheap = val > 70 # Higher valuation score means "Cheaper/Better Value" usually
        
        signal = "HOLD"
        confidence = 50.0
        reasons = []
        spread = max(gov, fin, val, mkt) - min(gov, fin, val, mkt)
        buy_buffer = max(0.0, score - self.buy_threshold)
        hold_buffer = max(0.0, score - self.hold_threshold)
        quality_gap = max(0.0, min(gov, fin) - 60.0)

        # Decision Logic
        if score >= self.buy_threshold:
            if is_quality:
                signal = "BUY"
                confidence = 70.0 + min(22.0, (buy_buffer * 0.9) + (quality_gap * 0.25))
                reasons.append("Strong fundamentals and governance.")
            else:
                signal = "HOLD"
                confidence = 55.0 + min(20.0, (buy_buffer * 0.5) + (max(0.0, val - 70.0) * 0.1))
                reasons.append("High overall score but lacks core quality consistency.")
        elif score >= self.hold_threshold:
            if is_quality and is_cheap:
                signal = "BUY"
                confidence = 62.0 + min(18.0, (hold_buffer * 0.6) + (max(0.0, val - 70.0) * 0.1))
                reasons.append("Quality stock at attractive valuation.")
            else:
                signal = "HOLD"
                confidence = 50.0 + min(16.0, hold_buffer * 0.6)
                reasons.append("Average performance, keep watching.")
        else: # Below hold threshold
             if gov < 40 or fin < 40:
                 signal = "SELL"
                 weakness = max(0.0, 40.0 - min(gov, fin))
                 confidence = 68.0 + min(24.0, ((self.hold_threshold - score) * 0.8) + (weakness * 0.4))
                 reasons.append("Critical weakness in governance or financials.")
             else:
                 signal = "AVOID"
                 confidence = 60.0 + min(20.0, (self.hold_threshold - score) * 0.7)
                 reasons.append("Weak overall metrics.")

        # Penalize confidence for inconsistent cross-dimension score spread.
        confidence -= min(12.0, spread * 0.15)
        confidence = round(max(45.0, min(95.0, confidence)), 1)

        return {
            "signal": signal,
            "confidence": confidence,
            "score": round(score, 1),
            "reasoning": reasons
        }
