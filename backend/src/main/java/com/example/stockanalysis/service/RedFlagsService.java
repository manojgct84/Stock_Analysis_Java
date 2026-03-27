package com.example.stockanalysis.service;

import com.example.stockanalysis.model.RedFlag;
import com.example.stockanalysis.model.ShareholdingPattern;
import org.springframework.stereotype.Service;
import tech.tablesaw.api.Table;
import tech.tablesaw.api.DoubleColumn;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class RedFlagsService {

    private static final double PLEDGE_INCREASE_THRESHOLD = 10.0;
    private static final double PLEDGE_CRITICAL_THRESHOLD = 50.0;
    private static final double STAKE_REDUCTION_THRESHOLD = 5.0;
    private static final int FCF_YEARS = 3;

    public List<RedFlag> analyze(List<ShareholdingPattern> shareholdingHistory, Map<String, Table> financials) {
        List<RedFlag> flags = new ArrayList<>();
        LocalDate cutoffDate = LocalDate.now();

        if (shareholdingHistory != null && !shareholdingHistory.isEmpty()) {
            flags.addAll(detectPledgeFlags(shareholdingHistory, cutoffDate));
            flags.addAll(detectStakeFlags(shareholdingHistory, cutoffDate));
        }

        if (financials != null) {
            flags.addAll(detectFCFFlags(financials.get("cash_flow"), cutoffDate));
        }

        return flags;
    }

    private List<RedFlag> detectPledgeFlags(List<ShareholdingPattern> history, LocalDate cutoff) {
        List<RedFlag> flags = new ArrayList<>();
        List<ShareholdingPattern> sorted = history.stream()
                .sorted(Comparator.comparing(ShareholdingPattern::getDate))
                .collect(Collectors.toList());

        if (sorted.isEmpty())
            return flags;

        ShareholdingPattern current = sorted.get(sorted.size() - 1);
        double currentPledge = current.getPromoterPledge() != null ? current.getPromoterPledge() : 0.0;

        // Check 1 year change
        LocalDate oneYearAgo = cutoff.minusYears(1);
        ShareholdingPattern past = sorted.stream()
                .filter(p -> !p.getDate().isAfter(oneYearAgo))
                .max(Comparator.comparing(ShareholdingPattern::getDate))
                .orElse(null);

        if (past != null) {
            double pastPledge = past.getPromoterPledge() != null ? past.getPromoterPledge() : 0.0;
            double increase = currentPledge - pastPledge;

            if (increase >= PLEDGE_INCREASE_THRESHOLD) {
                flags.add(RedFlag.builder()
                        .flagType("promoter_pledge_increase")
                        .severity("high")
                        .description(String.format("Pledge increased %.1fpp (from %.1f%% to %.1f%%)", increase,
                                pastPledge, currentPledge))
                        .dataDate(current.getDate())
                        .penaltyScore(15)
                        .actionRequired("Monitor pledge and liquidity")
                        .build());
            }
        }

        if (currentPledge > PLEDGE_CRITICAL_THRESHOLD) {
            flags.add(RedFlag.builder()
                    .flagType("promoter_pledge_increase")
                    .severity("critical")
                    .description(String.format("Very high pledge: %.1f%% - forced selling risk", currentPledge))
                    .dataDate(current.getDate())
                    .penaltyScore(25)
                    .actionRequired("Immediate review required")
                    .build());
        }

        return flags;
    }

    private List<RedFlag> detectStakeFlags(List<ShareholdingPattern> history, LocalDate cutoff) {
        List<RedFlag> flags = new ArrayList<>();
        List<ShareholdingPattern> sorted = history.stream()
                .sorted(Comparator.comparing(ShareholdingPattern::getDate))
                .collect(Collectors.toList());

        if (sorted.isEmpty())
            return flags;

        ShareholdingPattern current = sorted.get(sorted.size() - 1);
        double currentHolding = current.getPromoterHolding() != null ? current.getPromoterHolding() : 0.0;

        LocalDate oneYearAgo = cutoff.minusYears(1);
        ShareholdingPattern past = sorted.stream()
                .filter(p -> !p.getDate().isAfter(oneYearAgo))
                .max(Comparator.comparing(ShareholdingPattern::getDate))
                .orElse(current); // Fallback to current if no history

        double pastHolding = past.getPromoterHolding() != null ? past.getPromoterHolding() : currentHolding;
        double reduction = pastHolding - currentHolding;

        if (reduction >= STAKE_REDUCTION_THRESHOLD) {
            flags.add(RedFlag.builder()
                    .flagType("promoter_stake_reduction")
                    .severity("high")
                    .description(String.format("Promoter stake reduced %.1fpp (from %.1f%% to %.1f%%)", reduction,
                            pastHolding, currentHolding))
                    .dataDate(current.getDate())
                    .penaltyScore(10)
                    .actionRequired("Understand reason for sale")
                    .build());
        }

        return flags;
    }

    private List<RedFlag> detectFCFFlags(Table cashFlow, LocalDate cutoff) {
        List<RedFlag> flags = new ArrayList<>();
        if (cashFlow == null)
            return flags;

        DoubleColumn cfo = null;
        if (cashFlow.columnNames().contains("Operating Cash Flow")) {
            cfo = (DoubleColumn) cashFlow.column("Operating Cash Flow");
        } else if (cashFlow.columnNames().contains("Cash From Operating Activities")) {
            cfo = (DoubleColumn) cashFlow.column("Cash From Operating Activities");
        }

        if (cfo != null && cfo.size() >= FCF_YEARS) {
            boolean allNegative = true;
            for (int i = 0; i < FCF_YEARS; i++) {
                if (cfo.getDouble(cfo.size() - 1 - i) >= 0) {
                    allNegative = false;
                    break;
                }
            }

            if (allNegative) {
                flags.add(RedFlag.builder()
                        .flagType("negative_fcf_streak")
                        .severity("medium")
                        .description(String.format("Negative FCF for %d consecutive years", FCF_YEARS))
                        .dataDate(cutoff)
                        .penaltyScore(15)
                        .actionRequired("Assess capital intensity and funding")
                        .build());
            }
        }

        return flags;
    }
}
