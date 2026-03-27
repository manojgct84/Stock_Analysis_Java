package com.example.stockanalysis.service;

import com.example.stockanalysis.model.OHLCV;
import com.example.stockanalysis.model.PriceHistory;
import com.example.stockanalysis.model.Stock;
import com.example.stockanalysis.model.StockFinancials;
import com.example.stockanalysis.repository.PriceHistoryRepository;
import com.example.stockanalysis.repository.StockFinancialsRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

@Slf4j
@Service
public class DataRefreshService {

    private final MarketDataService marketDataService;
    private final PriceHistoryRepository priceHistoryRepository;
    private final StockFinancialsRepository stockFinancialsRepository;
    private final ExecutorService executorService = Executors.newFixedThreadPool(5);

    @Autowired
    public DataRefreshService(MarketDataService marketDataService,
            PriceHistoryRepository priceHistoryRepository,
            StockFinancialsRepository stockFinancialsRepository) {
        this.marketDataService = marketDataService;
        this.priceHistoryRepository = priceHistoryRepository;
        this.stockFinancialsRepository = stockFinancialsRepository;
    }

    /**
     * Daily refresh at 9 PM IST (15:30 UTC).
     * Market closes at 3:30 PM IST, so 9 PM is safe for EOD data.
     */
    @Scheduled(cron = "0 0 21 * * *", zone = "Asia/Kolkata")
    public void runDailyRefresh() {
        log.info("Starting daily stock data refresh...");
        List<Stock> stocks = marketDataService.searchStocks(""); // Gets all loaded stocks

        if (stocks.isEmpty()) {
            log.warn("No stocks found for refresh.");
            return;
        }

        for (Stock stock : stocks) {
            executorService.submit(() -> refreshStock(stock));
        }
    }

    public void refreshStock(Stock stock) {
        String symbol = stock.getSymbol();
        try {
            log.info("Refreshing data for {}", symbol);

            // 1. Refresh Prices (Last 1 year)
            List<OHLCV> prices = marketDataService.getPriceHistory(symbol, 1);
            for (OHLCV ohlcv : prices) {
                PriceHistory entity = priceHistoryRepository.findBySymbolAndDate(symbol, ohlcv.getDate())
                        .orElse(PriceHistory.builder()
                                .symbol(symbol)
                                .date(ohlcv.getDate())
                                .build());

                entity.setOpen(ohlcv.getOpen());
                entity.setHigh(ohlcv.getHigh());
                entity.setLow(ohlcv.getLow());
                entity.setClose(ohlcv.getClose());
                entity.setVolume(ohlcv.getVolume());
                entity.setSource("YahooFinance");

                priceHistoryRepository.save(entity);
            }

            // 2. Refresh Fundamentals/Financials
            Map<String, Object> fundamentals = marketDataService.getFundamentals(symbol);
            if (!fundamentals.containsKey("error")) {
                StockFinancials financials = stockFinancialsRepository.findBySymbolAndDate(symbol, LocalDate.now())
                        .orElse(StockFinancials.builder()
                                .symbol(symbol)
                                .date(LocalDate.now())
                                .build());

                financials.setRevenue(asDouble(fundamentals.get("total_revenue")));
                financials.setDebtToEquity(asDouble(fundamentals.get("debt_to_equity")));
                financials.setRoe(asDouble(fundamentals.get("return_on_equity")));
                financials.setUpdatedAt(LocalDateTime.now());
                financials.setSource("YahooFinance");

                stockFinancialsRepository.save(financials);
            }

            log.info("Completed refresh for {}", symbol);
        } catch (Exception e) {
            log.error("Failed to refresh stock {}: {}", symbol, e.getMessage());
        }
    }

    private Double asDouble(Object obj) {
        if (obj instanceof Number) {
            return ((Number) obj).doubleValue();
        }
        return null;
    }

    // Manual trigger endpoint helper could go here
    public void triggerManualRefresh() {
        runDailyRefresh();
    }
}
