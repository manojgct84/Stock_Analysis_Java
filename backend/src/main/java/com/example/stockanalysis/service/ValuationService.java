package com.example.stockanalysis.service;

import com.example.stockanalysis.model.ValuationScore;
import org.springframework.stereotype.Service;
import tech.tablesaw.api.Table;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class ValuationService {

    public ValuationScore analyze(Map<String, Object> stockInfo, Map<String, Table> financials) {
        List<String> warnings = new ArrayList<>();
        List<String> redFlags = new ArrayList<>();
        Map<String, Object> details = new HashMap<>();

        Double pe = getPositiveDouble(stockInfo, "pe_ratio", "trailingPE", "forwardPE", "priceEpsCurrentYear");
        Double pb = getPositiveDouble(stockInfo, "pb_ratio", "priceToBook");
        Double peg = getPositiveDouble(stockInfo, "peg_ratio", "trailingPegRatio");
        details.put("pe", pe);
        details.put("pb", pb);
        details.put("peg", peg);

        // PE Analysis
        String peZone = "Fair";
        double peScore = 50.0;

        if (pe != null) {
            if (pe < 8) {
                peZone = "Undervalued";
                peScore = 75;
            } else if (pe < 18) {
                peZone = "Fair";
                peScore = 85;
            } else if (pe < 30) {
                peZone = "Fair";
                peScore = 65;
            } else if (pe < 50) {
                peZone = "Expensive";
                peScore = 40;
            } else {
                peZone = "Very Expensive";
                peScore = 20;
                warnings.add(String.format("High PE ratio: %.1f", pe));
            }

            if (pe > 100) {
                redFlags.add("Extreme Valuation: PE > 100");
            }
        }

        double pbScore = scorePb(pb);
        double pegScore = scorePeg(peg);
        if (pb != null && pb > 8.0) {
            warnings.add(String.format("High PB ratio: %.1f", pb));
        }
        if (peg != null && peg > 3.0) {
            warnings.add(String.format("Weak PEG: %.1f", peg));
        }

        double overallScore;
        if (pe == null && pb == null && peg == null) {
            overallScore = 50.0;
            warnings.add("Valuation metrics are limited; using neutral valuation score.");
        } else if (peg == null) {
            overallScore = (peScore * 0.7) + (pbScore * 0.3);
        } else {
            overallScore = (peScore * 0.6) + (pbScore * 0.25) + (pegScore * 0.15);
        }

        overallScore = Math.round(overallScore * 10.0) / 10.0;

        // Historical percentile is still placeholder until historical PE series is wired.
        double historicalPePercentile = 50.0;

        return ValuationScore.builder()
                .overallScore(overallScore)
                .peRatio(pe)
                .pbRatio(pb)
                .evEbitda(null) // Needs calculation
                .pegRatio(peg)
                .peZone(peZone)
                .historicalPePercentile(historicalPePercentile)
                .details(details)
                .warnings(warnings)
                .redFlags(redFlags)
                .build();
    }

    private double scorePb(Double pb) {
        if (pb == null)
            return 50.0;
        if (pb <= 1.5)
            return 80.0;
        if (pb <= 3.0)
            return 65.0;
        if (pb <= 5.0)
            return 45.0;
        return 25.0;
    }

    private double scorePeg(Double peg) {
        if (peg == null)
            return 50.0;
        if (peg <= 1.0)
            return 80.0;
        if (peg <= 2.0)
            return 65.0;
        if (peg <= 3.0)
            return 45.0;
        return 25.0;
    }

    private Double getPositiveDouble(Map<String, Object> map, String... keys) {
        if (map == null || keys == null)
            return null;
        for (String key : keys) {
            Object val = map.get(key);
            if (val instanceof Number number) {
                double d = number.doubleValue();
                if (Double.isFinite(d) && d > 0) {
                    return d;
                }
            } else if (val instanceof String text) {
                try {
                    double d = Double.parseDouble(text);
                    if (Double.isFinite(d) && d > 0) {
                        return d;
                    }
                } catch (NumberFormatException ignored) {
                    // Try next key
                }
            }
        }
        return null;
    }
}
