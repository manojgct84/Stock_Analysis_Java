from typing import Dict, Any, Optional
import logging
import os

logger = logging.getLogger(__name__)

class LLMExplainer:
    def __init__(self, model_path: str = "models/qwen2.5-1.5b-instruct-q4_k_m.gguf"):
        self.llm = None
        self.model_path = model_path
        
        # Ensure models directory exists
        os.makedirs(os.path.dirname(model_path), exist_ok=True)
        
        try:
            from llama_cpp import Llama
            if os.path.exists(model_path):
                logger.info(f"Loading LLM from {model_path} with Metal (GPU) support...")
                # n_gpu_layers=-1 attempts to offload all layers to Metal
                self.llm = Llama(
                    model_path=model_path,
                    n_gpu_layers=-1, 
                    n_ctx=2048,
                    verbose=True
                )
                logger.info("LLM loaded successfully.")
            else:
                logger.warning(f"Model file not found at {model_path}. explanations will be unavailable.")
        except ImportError:
            logger.error("llama-cpp-python not installed. Run setup_ml.sh to install.")
        except Exception as e:
            logger.error(f"Failed to load LLM: {e}")

    def explain(self, context: str) -> str:
        if self.llm:
            try:
                prompt = f"<|im_start|>system\nYou are a financial analyst. Provide a concise, balanced explanation for the stock analysis.<|im_end|>\n<|im_start|>user\n{context}\n<|im_end|>\n<|im_start|>assistant\n"
                output = self.llm(
                    prompt,
                    max_tokens=250,
                    stop=["<|im_end|>"],
                    temperature=0.7
                )
                return output['choices'][0]['text'].strip()
            except Exception as e:
                logger.error(f"Explanation generation failed: {e}")

        # Fallback Deterministic Logic (if model missing or failed)
        return self._generate_deterministic_explanation(context)

    def _generate_deterministic_explanation(self, context: str) -> str:
        # Extract signal and scores from context (simple parsing)
        signal = "UNKNOWN"
        scores = {}
        for line in context.split('\n'):
            if line.startswith("Signal:"):
                signal = line.split(":")[1].strip()
            if line.startswith("Scores:"):
                parts = line.split(",")
                for p in parts:
                    k, v = p.split("=")
                    scores[k.strip().replace("Scores: ", "")] = float(v)

        # Generate rule-based explanation
        gov = scores.get("Governance", 0)
        fin = scores.get("Financial", 0)
        val = scores.get("Valuation", 0)
        
        reasons = []
        if signal == "BUY":
            reasons.append("The stock shows strong potential with a solid overall score.")
            if gov > 70: reasons.append("Corporate governance is a key strength.")
            if fin > 70: reasons.append("Financial health is robust.")
            if val > 60: reasons.append("Valuation appears reasonable.")
        elif signal == "HOLD":
            reasons.append("The stock shows mixed signals.")
            if val < 40: reasons.append("Valuation might be a concern.")
            if fin < 50: reasons.append("Financial metrics are average.")
        elif signal == "SELL" or signal == "AVOID":
             reasons.append("Caution is advised due to weak metrics.")
             if gov < 40: reasons.append("Governance risks are significant.")
             if fin < 40: reasons.append("Financial stability is weak.")

        return " ".join(reasons) if reasons else "Analysis based on provided metrics suggests valid caution. Please review detailed scores."

    def format_context(
        self,
        symbol: str,
        signal: str,
        scores: Dict[str, Any],
        profile: Dict[str, Any],
        confidence: Optional[float] = None
    ) -> str:
        # Construct a prompt context from input data
        confidence_text = ""
        if confidence is not None:
            confidence_pct = confidence if confidence > 1 else confidence * 100
            confidence_text = f"Confidence: {confidence_pct:.1f}%\n"
        return (
            f"Analyze stock {symbol}.\n"
            f"Signal: {signal}\n"
            f"{confidence_text}"
            f"Scores: Governance={scores.get('governance', 0):.1f}, "
            f"Financial={scores.get('financial', 0):.1f}, "
            f"Valuation={scores.get('valuation', 0):.1f}, "
            f"Market={scores.get('market', 0):.1f}\n"
            f"User Profile: Risk={profile.get('risk_appetite', 'medium')}, "
            f"Horizon={profile.get('holding_period', 5)}Y\n"
            f"Explain the rationale highlighting key risks and strengths."
        )
