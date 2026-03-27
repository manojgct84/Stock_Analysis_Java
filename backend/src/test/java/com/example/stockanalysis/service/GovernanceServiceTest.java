package com.example.stockanalysis.service;

import com.example.stockanalysis.model.GovernanceScore;
import org.junit.jupiter.api.Test;

import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class GovernanceServiceTest {

    private final GovernanceService governanceService = new GovernanceService();

    @Test
    void shouldHandlePre2001MillisecondsWithoutCollapsingYearsListed() {
        Map<String, Object> stockInfo = new HashMap<>();
        stockInfo.put("firstTradeDateMilliseconds", 820467900000L); // 1996-01-01 IST
        stockInfo.put("heldPercentInsiders", 0.14713);

        GovernanceScore score = governanceService.analyze(stockInfo, Collections.emptyList());

        assertThat(score.getYearsListed()).isGreaterThan(20);
        assertThat(score.getWarnings()).doesNotContain("Company listed for only 1 years (minimum: 5)");
        assertThat(score.getWarnings()).doesNotContain("Shareholding history unavailable; governance confidence is reduced.");
        assertThat(score.getDetails().get("shareholding_source")).isEqualTo("insider_snapshot_proxy");
    }

    @Test
    void shouldStillWarnWhenShareholdingAndProxySignalsAreMissing() {
        Map<String, Object> stockInfo = new HashMap<>();
        stockInfo.put("firstTradeDateMilliseconds", 820467900000L);

        GovernanceScore score = governanceService.analyze(stockInfo, Collections.emptyList());

        assertThat(score.getWarnings()).contains("Shareholding history unavailable; governance confidence is reduced.");
    }
}
