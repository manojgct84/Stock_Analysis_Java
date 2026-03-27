package com.example.stockanalysis.service;

import com.example.stockanalysis.model.OHLCV;
import com.example.stockanalysis.model.Stock;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Autowired;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Locale;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.nio.file.StandardOpenOption;

@Service
public class MarketDataService {

    private final HttpClient httpClient = HttpClient.newHttpClient();
    private final ObjectMapper objectMapper = new ObjectMapper();

    private final MLClient mlClient;

    private List<Stock> allStocks = new ArrayList<>();
    private List<Stock> allEtfs = new ArrayList<>();
    private Map<String, Double> marketCapCrBySymbol = new HashMap<>();
    private static final String UNKNOWN_SECTOR = "Unknown";
    private static final long INDICES_CACHE_TTL_MS = 30_000L;
    private static final long AVAILABLE_INDICES_CACHE_TTL_MS = 5 * 60_000L;
    private static final DateTimeFormatter MARKET_TIME_FORMAT = DateTimeFormatter.ofPattern("HH:mm");
    private static final DateTimeFormatter HIST_INDEX_DATE_FORMAT = DateTimeFormatter.ofPattern("d MMM uuuu", Locale.ENGLISH);
    private static final ZoneId INDIA_ZONE = ZoneId.of("Asia/Kolkata");
    private static final String HISTORIC_INDEX_CACHE_DIR = "index_live_cache";
    private static final int STALE_INDEX_MAX_AGE_DAYS = 10;
    private static final double LARGE_CAP_MIN_CR = 20_000.0;
    private static final double MID_CAP_MIN_CR = 5_000.0;
    private static final double MID_CAP_MAX_CR = 20_000.0;

    private volatile Map<String, Object> cachedGlobalIndices = Map.of();
    private volatile long cachedGlobalIndicesAtMs = 0L;
    private volatile List<Map<String, String>> cachedAvailableIndices = List.of();
    private volatile long cachedAvailableIndicesAtMs = 0L;
    private volatile Map<String, Path> cachedHistoricIndexFileMap = Map.of();
    private final Map<String, String> resolvedRemoteTickerByHistoricIndex = new ConcurrentHashMap<>();
    private final Set<String> remoteUnavailableHistoricIndices = ConcurrentHashMap.newKeySet();

    private static final Map<String, String> INDEX_ALIAS_TO_TICKER = Map.ofEntries(
            Map.entry("NIFTY 50", "^NSEI"),
            Map.entry("NIFTY", "^NSEI"),
            Map.entry("SENSEX", "^BSESN"),
            Map.entry("NIFTY BANK", "^NSEBANK"),
            Map.entry("NIFTY IT", "^CNXIT"),
            Map.entry("NIFTY SMALLCAP 100", "^CNXSC"),
            Map.entry("AUTO", "^CNXAUTO"),
            Map.entry("BANK", "^NSEBANK"),
            Map.entry("COMMODITIES", "^CNXCOMMOD"),
            Map.entry("CONSUMER DURABLES", "^CNXCONSUM"),
            Map.entry("CPSE", "^CNXCPSE"),
            Map.entry("ENERGY", "^CNXENERGY"),
            Map.entry("FINANCIAL SERVICES", "^CNXFINSERVICE"),
            Map.entry("FINANCIAL SERVICES 25 50 INDEX", "^NIFTYFINSRV25"),
            Map.entry("FINANCIAL SERVICES 25_50 INDEX", "^NIFTYFINSRV25"),
            Map.entry("FMCG", "^CNXFMCG"),
            Map.entry("HEALTHCARE INDEX", "^NIFTYHEALTH"),
            Map.entry("INDIA CONSUMPTION", "^CNXCONSUM"),
            Map.entry("INFRASTRUCTURE", "^CNXINFRA"),
            Map.entry("IT", "^CNXIT"),
            Map.entry("MEDIA", "^CNXMEDIA"),
            Map.entry("METAL", "^CNXMETAL"),
            Map.entry("MNC", "^CNXMNC"),
            Map.entry("OIL GAS", "^CNXOILGAS"),
            Map.entry("PHARMA", "^CNXPHARMA"),
            Map.entry("PRIVATE BANK", "^NIFTYPVTBANK"),
            Map.entry("PSE", "^CNXPSE"),
            Map.entry("PSU BANK", "^CNXPSUBANK"),
            Map.entry("REALTY", "^CNXREALTY"),
            Map.entry("SERVICES SECTOR", "^CNXSERVICE"),
            Map.entry("S&P 500", "^GSPC"));

    private static final Map<String, List<String>> HISTORIC_INDEX_TO_TICKERS = Map.ofEntries(
            Map.entry("AUTO", List.of("^CNXAUTO")),
            Map.entry("BANK", List.of("^NSEBANK")),
            Map.entry("COMMODITIES", List.of("^CNXCOMMOD")),
            Map.entry("CONSUMER DURABLES", List.of("^CNXCONSUM")),
            Map.entry("CPSE", List.of("^CNXCPSE")),
            Map.entry("ENERGY", List.of("^CNXENERGY")),
            Map.entry("FINANCIAL SERVICES", List.of("^CNXFINSERVICE")),
            Map.entry("FINANCIAL SERVICES 25 50 INDEX", List.of("^NIFTYFINSRV25")),
            Map.entry("FMCG", List.of("^CNXFMCG")),
            Map.entry("HEALTHCARE INDEX", List.of("^NIFTYHEALTH", "^CNXPHARMA")),
            Map.entry("INDIA CONSUMPTION", List.of("^CNXCONSUM")),
            Map.entry("INFRASTRUCTURE", List.of("^CNXINFRA")),
            Map.entry("IT", List.of("^CNXIT")),
            Map.entry("MEDIA", List.of("^CNXMEDIA")),
            Map.entry("METAL", List.of("^CNXMETAL")),
            Map.entry("MNC", List.of("^CNXMNC")),
            Map.entry("OIL GAS", List.of("^CNXOILGAS")),
            Map.entry("PHARMA", List.of("^CNXPHARMA")),
            Map.entry("PRIVATE BANK", List.of("^NIFTYPVTBANK")),
            Map.entry("PSE", List.of("^CNXPSE")),
            Map.entry("PSU BANK", List.of("^CNXPSUBANK")),
            Map.entry("REALTY", List.of("^CNXREALTY")),
            Map.entry("SERVICES SECTOR", List.of("^CNXSERVICE")),
            Map.entry("NIFTY 50", List.of("^NSEI")),
            Map.entry("SENSEX", List.of("^BSESN")));

    private static final List<Map<String, String>> DEFAULT_INDEX_OPTIONS = List.of(
            Map.of("label", "NIFTY 50", "value", "^NSEI"),
            Map.of("label", "SENSEX", "value", "^BSESN"),
            Map.of("label", "NIFTY BANK", "value", "^NSEBANK"),
            Map.of("label", "NIFTY IT", "value", "^CNXIT"),
            Map.of("label", "NIFTY SMALLCAP 100", "value", "^CNXSC"),
            Map.of("label", "S&P 500", "value", "^GSPC"));

    private record IndexConfig(
            String id,
            String label,
            String name,
            String ticker,
            String timezone,
            LocalTime openTime,
            LocalTime closeTime) {
    }

    private record StockInfoIndex(
            Map<String, String> sectorBySymbol,
            Map<String, Double> marketCapCrBySymbol) {
    }

    private static final List<IndexConfig> GLOBAL_INDEXES = List.of(
            new IndexConfig("nse", "NSE Index", "NIFTY 50", "^NSEI", "Asia/Kolkata", LocalTime.of(9, 15),
                    LocalTime.of(15, 30)),
            new IndexConfig("us", "US Index", "S&P 500", "^GSPC", "America/New_York", LocalTime.of(9, 30),
                    LocalTime.of(16, 0)),
            new IndexConfig("eu", "EU Index", "EURO STOXX 50", "^STOXX50E", "Europe/Paris", LocalTime.of(9, 0),
                    LocalTime.of(17, 30)),
            new IndexConfig("asia", "Asia Index", "Nikkei 225", "^N225", "Asia/Tokyo", LocalTime.of(9, 0),
                    LocalTime.of(15, 0)));

    @Autowired
    public MarketDataService(MLClient mlClient) {
        this.mlClient = mlClient;
    }

    @jakarta.annotation.PostConstruct
    public void loadStocks() {
        try {
            allStocks = new ArrayList<>();
            StockInfoIndex stockInfoIndex = loadStockInfoIndex();
            Map<String, String> sectorBySymbol = stockInfoIndex.sectorBySymbol();
            marketCapCrBySymbol = new HashMap<>(stockInfoIndex.marketCapCrBySymbol());
            java.io.File file = resolveDataFile("stock_lists/all_nse_stocks.json");
            if (!file.exists()) {
                System.err.println("Stock list file not found: " + file.getAbsolutePath());
                return;
            }

            JsonNode root = objectMapper.readTree(file);
            JsonNode stocksNode = root.path("stocks");
            if (stocksNode.isArray()) {
                for (JsonNode node : stocksNode) {
                    String symbol = node.path("symbol").asText();
                    String sector = node.path("sector").asText("");
                    if (sector == null || sector.isBlank()) {
                        sector = sectorBySymbol.getOrDefault(symbol.toUpperCase(), UNKNOWN_SECTOR);
                    }

                    allStocks.add(new Stock(
                            symbol,
                            node.path("name").asText(),
                            "NSE",
                            sector
                    ));
                }
            }
            allEtfs = loadEtfList();
            System.out.println("Loaded " + allStocks.size() + " stocks. Sector index entries: " + sectorBySymbol.size()
                    + ", Market cap entries: " + marketCapCrBySymbol.size()
                    + ", ETFs: " + allEtfs.size());
        } catch (Exception e) {
            System.err.println("Failed to load stock list: " + e.getMessage());
            e.printStackTrace();
        }
    }

    private List<Stock> loadEtfList() {
        List<Stock> etfs = new ArrayList<>();
        try {
            java.io.File file = resolveDataFile("stock_lists/all_nse_etfs.json");
            if (!file.exists()) {
                return etfs;
            }

            JsonNode root = objectMapper.readTree(file);
            JsonNode etfsNode = root.path("etfs");
            if (!etfsNode.isArray()) {
                // Backward compatibility if a stock-like key is used.
                etfsNode = root.path("stocks");
            }
            if (!etfsNode.isArray()) {
                return etfs;
            }

            Set<String> seen = new HashSet<>();
            for (JsonNode node : etfsNode) {
                String symbol = node.path("symbol").asText("").trim().toUpperCase(Locale.US);
                if (symbol.isBlank() || seen.contains(symbol)) {
                    continue;
                }
                seen.add(symbol);

                String name = node.path("name").asText("").trim();
                if (name.isBlank()) {
                    name = symbol;
                }
                String category = node.path("category").asText("ETF").trim();
                if (category.isBlank()) {
                    category = "ETF";
                }

                Stock etf = new Stock(symbol, name, "NSE", category);
                etf.setCategory(category);

                String issuer = node.path("issuer").asText("").trim();
                etf.setIssuer(resolveEtfIssuer(issuer, name));

                String instrumentType = node.path("instrument_type").asText("ETF").trim();
                if (instrumentType.isBlank()) {
                    instrumentType = "ETF";
                }
                etf.setInstrumentType(instrumentType);

                String isin = node.path("isin").asText("").trim();
                if (!isin.isBlank()) {
                    etf.setIsin(isin);
                }

                String listingDate = node.path("listingDate").asText("").trim();
                if (!listingDate.isBlank()) {
                    etf.setListingDate(listingDate);
                }

                String nav = node.path("nav").asText("").trim();
                if (!nav.isBlank()) {
                    etf.setNav(nav);
                }

                etfs.add(etf);
            }
        } catch (Exception e) {
            System.err.println("Failed to load ETF list: " + e.getMessage());
        }
        return etfs.stream()
                .sorted(Comparator.comparing(Stock::getSymbol))
                .toList();
    }

    private StockInfoIndex loadStockInfoIndex() {
        Map<String, String> sectorBySymbol = new HashMap<>();
        Map<String, Double> marketCapIndex = new HashMap<>();
        java.io.File infoDir = resolveDataFile("stock_info");
        if (!infoDir.exists() || !infoDir.isDirectory()) {
            return new StockInfoIndex(sectorBySymbol, marketCapIndex);
        }

        java.io.File[] files = infoDir.listFiles((dir, name) -> name != null && name.endsWith(".json"));
        if (files == null) {
            return new StockInfoIndex(sectorBySymbol, marketCapIndex);
        }

        for (java.io.File file : files) {
            try {
                JsonNode root = objectMapper.readTree(file);
                String filename = file.getName();
                String symbol = filename.substring(0, filename.length() - ".json".length()).toUpperCase();

                String sector = root.path("sector").asText("");
                if (sector != null && !sector.isBlank()) {
                    sectorBySymbol.put(symbol, sector);
                }

                Double marketCapInr = asDoubleOrNull(root.path("marketCap"));
                if (marketCapInr != null && marketCapInr > 0) {
                    marketCapIndex.put(symbol, marketCapInr / 10_000_000.0);
                }
            } catch (Exception ignored) {
                // Ignore invalid stock metadata files and continue building the index.
            }
        }
        return new StockInfoIndex(sectorBySymbol, marketCapIndex);
    }

    private java.io.File resolveDataFile(String relativePathFromDataDir) {
        List<Path> candidates = List.of(
                Path.of("data", relativePathFromDataDir),
                Path.of("../data", relativePathFromDataDir));

        for (Path candidate : candidates) {
            if (Files.exists(candidate)) {
                return candidate.toFile();
            }
        }

        // Keep previous behavior as fallback to preserve compatibility.
        return Path.of("../data", relativePathFromDataDir).toFile();
    }

    public List<Stock> searchStocks(String query) {
        return searchStocks(query, "Any");
    }

    public List<Stock> searchStocks(String query, String marketCapFilter) {
        if (query == null || query.isBlank()) {
            return allStocks.stream()
                    .filter(s -> matchesMarketCapFilter(s, marketCapFilter))
                    .sorted(Comparator.comparing(Stock::getSymbol))
                    .toList();
        }

        String q = query.toUpperCase();
        return allStocks.stream()
                .filter(s -> s.getSymbol().contains(q) || s.getName().toUpperCase().contains(q))
                .filter(s -> matchesMarketCapFilter(s, marketCapFilter))
                .sorted(Comparator.comparing(Stock::getSymbol))
                .toList();
    }

    public List<Stock> searchEtfs(String query) {
        if (query == null || query.isBlank()) {
            return allEtfs;
        }
        String q = query.toUpperCase(Locale.US).trim();
        return allEtfs.stream()
                .filter(s -> s.getSymbol().contains(q)
                        || s.getName().toUpperCase(Locale.US).contains(q)
                        || containsIgnoreCase(s.getCategory(), q)
                        || containsIgnoreCase(s.getIssuer(), q)
                        || containsIgnoreCase(s.getIsin(), q)
                        || containsIgnoreCase(s.getInstrumentType(), q))
                .sorted(Comparator.comparing(Stock::getSymbol))
                .toList();
    }

    private boolean containsIgnoreCase(String value, String queryUpperCase) {
        return value != null && !value.isBlank() && value.toUpperCase(Locale.US).contains(queryUpperCase);
    }

    private String resolveEtfIssuer(String rawIssuer, String etfName) {
        if (rawIssuer != null) {
            String trimmed = rawIssuer.trim();
            if (!trimmed.isBlank() && !"unknown".equalsIgnoreCase(trimmed)) {
                return trimmed;
            }
        }

        if (etfName == null || etfName.isBlank()) {
            return "Unknown";
        }

        String name = etfName.trim();
        String upper = name.toUpperCase(Locale.US);

        if (upper.startsWith("SBI-ETF")) {
            return "SBI Mutual Fund";
        }
        if (upper.startsWith("LIC MF")) {
            return "LIC Mutual Fund";
        }
        if (upper.startsWith("INVESCO INDIA")) {
            return "Invesco India Mutual Fund";
        }
        if (upper.startsWith("TATA ")) {
            return "Tata Mutual Fund";
        }
        if (upper.startsWith("QUANTUM ")) {
            return "Quantum Mutual Fund";
        }

        int dashIndex = name.indexOf(" - ");
        if (dashIndex > 0) {
            return name.substring(0, dashIndex).trim();
        }
        int compactDash = upper.indexOf("-EXCHANGE");
        if (compactDash > 0) {
            return name.substring(0, compactDash).trim();
        }
        int mfIndex = upper.indexOf(" MUTUAL FUND");
        if (mfIndex > 0) {
            return name.substring(0, mfIndex).trim() + " Mutual Fund";
        }

        int etfIndex = upper.indexOf(" ETF");
        if (etfIndex > 0) {
            return name.substring(0, etfIndex).trim();
        }

        return "Unknown";
    }

    private boolean matchesMarketCapFilter(Stock stock, String marketCapFilter) {
        if (marketCapFilter == null || marketCapFilter.isBlank() || "Any".equalsIgnoreCase(marketCapFilter)) {
            return true;
        }

        String normalized = marketCapFilter.toLowerCase();
        Double marketCapCr = marketCapCrBySymbol.get(stock.getSymbol().toUpperCase());
        if (marketCapCr == null) {
            return false;
        }

        if (normalized.contains("large")) {
            return marketCapCr > LARGE_CAP_MIN_CR;
        }

        if (normalized.contains("mid")) {
            return marketCapCr >= MID_CAP_MIN_CR && marketCapCr <= MID_CAP_MAX_CR;
        }

        if (normalized.contains("small")) {
            return marketCapCr < MID_CAP_MIN_CR;
        }

        return true;
    }

    public Stock getStockDetails(String symbol) {
        if (symbol == null || symbol.isBlank()) {
            return new Stock("", "", "NSE", UNKNOWN_SECTOR);
        }
        String lookup = symbol.toUpperCase(Locale.US);
        return java.util.stream.Stream.concat(allStocks.stream(), allEtfs.stream())
                .filter(s -> s.getSymbol().equalsIgnoreCase(lookup))
                .findFirst()
                .orElse(new Stock(lookup, lookup, "NSE", UNKNOWN_SECTOR));
    }

    public List<OHLCV> getPriceHistory(String symbol, int years) {
        String normalizedSymbol = symbol == null ? "" : symbol.trim();

        // If symbol starts with ^, it's an index, fetch directly
        if (normalizedSymbol.startsWith("^")) {
            List<OHLCV> directIndexData = fetchFromYahoo(normalizedSymbol, years);
            if (!directIndexData.isEmpty()) {
                String historicFallback = resolveHistoricIndexByTicker(normalizedSymbol);
                if (historicFallback != null) {
                    List<OHLCV> localAll = loadHistoricIndexHistory(historicFallback, 0);
                    List<OHLCV> merged = mergeIndexHistory(localAll, directIndexData);
                    if (!merged.isEmpty()) {
                        persistHistoricIndexCache(historicFallback, merged);
                        List<OHLCV> filtered = filterHistoryByYears(merged, years);
                        if (!filtered.isEmpty()) {
                            return filtered;
                        }
                        return merged;
                    }
                }
                return directIndexData;
            }

            String historicFallback = resolveHistoricIndexByTicker(normalizedSymbol);
            if (historicFallback != null) {
                List<OHLCV> localRange = loadHistoricIndexHistory(historicFallback, years);
                if (!localRange.isEmpty()) {
                    return localRange;
                }
                List<OHLCV> localFull = loadHistoricIndexHistory(historicFallback, 0);
                if (!localFull.isEmpty()) {
                    return localFull;
                }
            }
            return List.of();
        }

        String aliasTicker = resolveIndexAliasTicker(normalizedSymbol);
        if (aliasTicker != null) {
            List<OHLCV> aliasData = fetchFromYahoo(aliasTicker, years);
            if (!aliasData.isEmpty()) {
                String normalizedIndex = normalizeIndexName(normalizedSymbol);
                resolvedRemoteTickerByHistoricIndex.put(normalizedIndex, aliasTicker);
                if (resolveHistoricIndexCsv(normalizedSymbol) != null) {
                    List<OHLCV> localAll = loadHistoricIndexHistory(normalizedSymbol, 0);
                    List<OHLCV> merged = mergeIndexHistory(localAll, aliasData);
                    persistHistoricIndexCache(normalizedSymbol, merged);
                    List<OHLCV> filtered = filterHistoryByYears(merged, years);
                    if (!filtered.isEmpty()) {
                        return filtered;
                    }
                }
                return aliasData;
            }
        }

        List<OHLCV> localIndexData = loadHistoricIndexHistory(normalizedSymbol, years);
        if (!localIndexData.isEmpty()) {
            if (shouldBackfillHistoricIndex(localIndexData, years)) {
                int backfillYears = years <= 0 ? 15 : Math.max(years, 5);
                List<OHLCV> remoteIndexData = fetchRemoteHistoricIndexHistory(normalizedSymbol, backfillYears);
                if (!remoteIndexData.isEmpty()) {
                    List<OHLCV> localAll = years <= 0
                            ? localIndexData
                            : loadHistoricIndexHistory(normalizedSymbol, 0);
                    List<OHLCV> mergedAll = mergeIndexHistory(localAll, remoteIndexData);
                    persistHistoricIndexCache(normalizedSymbol, mergedAll);
                    List<OHLCV> mergedWindow = filterHistoryByYears(mergedAll, years);
                    if (!mergedWindow.isEmpty()) {
                        return mergedWindow;
                    }
                }
            }
            return localIndexData;
        }

        if (isLikelyIndexSymbol(normalizedSymbol)) {
            List<OHLCV> localFullIndexData = loadHistoricIndexHistory(normalizedSymbol, 0);
            int backfillYears = years <= 0 ? 15 : Math.max(years, 5);
            List<OHLCV> remoteIndexData = fetchRemoteHistoricIndexHistory(normalizedSymbol, backfillYears);
            if (!remoteIndexData.isEmpty()) {
                List<OHLCV> merged = mergeIndexHistory(localFullIndexData, remoteIndexData);
                persistHistoricIndexCache(normalizedSymbol, merged);
                List<OHLCV> filtered = filterHistoryByYears(merged, years);
                if (!filtered.isEmpty()) {
                    return filtered;
                }
                if (!merged.isEmpty()) {
                    return merged;
                }
            }
            if (!localFullIndexData.isEmpty()) {
                return localFullIndexData;
            }
        }

        // Try NSE first, then BSE
        List<OHLCV> data = fetchFromYahoo(normalizedSymbol + ".NS", years);
        if (data.isEmpty()) {
            data = fetchFromYahoo(normalizedSymbol + ".BO", years);
        }
        return data;
    }

    private String resolveIndexAliasTicker(String symbol) {
        if (symbol == null || symbol.isBlank()) {
            return null;
        }

        String upper = symbol.toUpperCase(Locale.US).trim();
        String alias = INDEX_ALIAS_TO_TICKER.get(upper);
        if (alias != null) {
            return alias;
        }

        String normalized = normalizeIndexName(upper);
        if ("NIFTY".equals(normalized)) {
            normalized = "NIFTY 50";
        }
        return INDEX_ALIAS_TO_TICKER.get(normalized);
    }

    private String resolveHistoricIndexByTicker(String tickerSymbol) {
        if (tickerSymbol == null || tickerSymbol.isBlank()) {
            return null;
        }
        String normalizedTicker = tickerSymbol.toUpperCase(Locale.US).trim();

        for (Map.Entry<String, List<String>> entry : HISTORIC_INDEX_TO_TICKERS.entrySet()) {
            for (String ticker : entry.getValue()) {
                if (normalizedTicker.equalsIgnoreCase(ticker)) {
                    return entry.getKey();
                }
            }
        }
        return null;
    }

    private boolean isLikelyIndexSymbol(String symbol) {
        if (symbol == null || symbol.isBlank()) {
            return false;
        }
        if (symbol.startsWith("^")) {
            return true;
        }
        if (resolveIndexAliasTicker(symbol) != null) {
            return true;
        }

        String normalized = normalizeIndexName(symbol);
        if (normalized.startsWith("NIFTY ") || "NIFTY".equals(normalized) || "SENSEX".equals(normalized)) {
            return true;
        }
        return resolveHistoricIndexCsv(symbol) != null;
    }

    public List<Map<String, String>> getAvailableIndices() {
        long now = System.currentTimeMillis();
        if (!cachedAvailableIndices.isEmpty() && (now - cachedAvailableIndicesAtMs) < AVAILABLE_INDICES_CACHE_TTL_MS) {
            return cachedAvailableIndices;
        }

        synchronized (this) {
            now = System.currentTimeMillis();
            if (!cachedAvailableIndices.isEmpty() && (now - cachedAvailableIndicesAtMs) < AVAILABLE_INDICES_CACHE_TTL_MS) {
                return cachedAvailableIndices;
            }

            List<Map<String, String>> built = buildAvailableIndices();
            cachedAvailableIndices = built;
            cachedAvailableIndicesAtMs = now;
            return built;
        }
    }

    private List<Map<String, String>> buildAvailableIndices() {
        Map<String, String> byLabel = new LinkedHashMap<>();
        for (Map<String, String> option : DEFAULT_INDEX_OPTIONS) {
            byLabel.put(option.get("label"), option.get("value"));
        }

        List<String> names = listHistoricIndexNames();
        names.sort(String::compareToIgnoreCase);
        for (String name : names) {
            String label = name;
            String value = resolveIndexAliasTicker(name);
            if (value == null || value.isBlank()) {
                value = name;
            }
            byLabel.putIfAbsent(label, value);
        }

        List<Map<String, String>> out = new ArrayList<>();
        for (Map.Entry<String, String> entry : byLabel.entrySet()) {
            out.add(Map.of("label", entry.getKey(), "value", entry.getValue()));
        }
        return out;
    }

    private List<String> listHistoricIndexNames() {
        Set<String> names = new HashSet<>();
        for (Path dir : resolveHistoricIndexDirs()) {
            if (!Files.exists(dir)) {
                continue;
            }
            try (java.util.stream.Stream<Path> stream = Files.walk(dir)) {
                stream.filter(p -> Files.isRegularFile(p) && p.getFileName().toString().toLowerCase(Locale.US).endsWith(".csv"))
                        .forEach(path -> {
                            String file = path.getFileName().toString();
                            String stem = file.substring(0, file.length() - 4).trim();
                            if (!stem.isBlank()) {
                                names.add(normalizeIndexName(stem));
                            }
                        });
            } catch (Exception ignored) {
                // Skip unreadable directories and continue.
            }
        }
        return new ArrayList<>(names);
    }

    private Map<String, Path> getHistoricIndexFileMap() {
        if (!cachedHistoricIndexFileMap.isEmpty()) {
            return cachedHistoricIndexFileMap;
        }

        synchronized (this) {
            if (!cachedHistoricIndexFileMap.isEmpty()) {
                return cachedHistoricIndexFileMap;
            }

            Map<String, Path> mapping = new HashMap<>();
            for (Path dir : resolveHistoricIndexDirs()) {
                if (!Files.exists(dir)) {
                    continue;
                }
                try (java.util.stream.Stream<Path> stream = Files.walk(dir)) {
                    stream.filter(p -> Files.isRegularFile(p) && p.getFileName().toString().toLowerCase(Locale.US).endsWith(".csv"))
                            .forEach(path -> registerHistoricIndexPath(mapping, path));
                } catch (Exception ignored) {
                    // Skip unreadable directories and continue.
                }
            }
            cachedHistoricIndexFileMap = mapping;
            return cachedHistoricIndexFileMap;
        }
    }

    private List<Path> resolveHistoricIndexDirs() {
        List<Path> roots = List.of(
                Paths.get("data/Historic_Analyzed"),
                Paths.get("../data/Historic_Analyzed"));
        List<Path> candidates = new ArrayList<>();
        for (Path root : roots) {
            candidates.add(root.resolve(HISTORIC_INDEX_CACHE_DIR));
            candidates.add(root.resolve("NIFTY Sectoral & Thematic Indices [1990-2021]"));
            candidates.add(root.resolve("Stock Market Index Data India (1990 - 2022)"));
        }
        return candidates;
    }

    private void registerHistoricIndexPath(Map<String, Path> mapping, Path path) {
        String filename = path.getFileName().toString();
        if (!filename.toLowerCase(Locale.US).endsWith(".csv")) {
            return;
        }
        String stem = filename.substring(0, filename.length() - 4).trim();
        if (stem.isBlank()) {
            return;
        }

        String normalized = normalizeIndexName(stem);
        mapping.putIfAbsent(normalized, path);
        mapping.putIfAbsent(normalized.replace(" ", "_"), path);
        mapping.putIfAbsent(stem.toUpperCase(Locale.US), path);
        if (normalized.startsWith("NIFTY ")) {
            mapping.putIfAbsent(normalized.replace("NIFTY ", "NIFTY_"), path);
        }
    }

    private String normalizeIndexName(String name) {
        return name.toUpperCase(Locale.US)
                .replace("&", "AND")
                .replace("-", " ")
                .replace("_", " ")
                .replaceAll("\\s+", " ")
                .trim();
    }

    private List<String> resolveHistoricIndexTickerCandidates(String symbol) {
        String normalized = normalizeIndexName(symbol);
        if ("NIFTY".equals(normalized)) {
            normalized = "NIFTY 50";
        }

        LinkedHashSet<String> candidates = new LinkedHashSet<>();
        String resolvedTicker = resolvedRemoteTickerByHistoricIndex.get(normalized);
        if (resolvedTicker != null && !resolvedTicker.isBlank()) {
            candidates.add(resolvedTicker);
        }

        String aliasTicker = resolveIndexAliasTicker(symbol);
        if (aliasTicker != null && !aliasTicker.isBlank()) {
            candidates.add(aliasTicker);
        }

        List<String> mapped = HISTORIC_INDEX_TO_TICKERS.get(normalized);
        if (mapped != null) {
            candidates.addAll(mapped);
        }

        if (normalized.startsWith("NIFTY ")) {
            String suffix = normalized.substring("NIFTY ".length()).replace(" ", "");
            if (!suffix.isBlank()) {
                candidates.add("^NIFTY" + suffix);
                candidates.add("^CNX" + suffix);
            }
        } else if (!normalized.startsWith("^")) {
            String compact = normalized.replace(" ", "");
            if (!compact.isBlank()) {
                candidates.add("^NIFTY" + compact);
            }
        }

        return new ArrayList<>(candidates);
    }

    private List<OHLCV> fetchRemoteHistoricIndexHistory(String indexSymbol, int years) {
        String normalized = normalizeIndexName(indexSymbol);
        if (normalized.isBlank()) {
            return List.of();
        }

        List<String> candidates = resolveHistoricIndexTickerCandidates(indexSymbol);
        if (candidates.isEmpty()) {
            remoteUnavailableHistoricIndices.add(normalized);
            return List.of();
        }
        if (remoteUnavailableHistoricIndices.contains(normalized)
                && !resolvedRemoteTickerByHistoricIndex.containsKey(normalized)) {
            return List.of();
        }

        for (String ticker : candidates) {
            if (ticker == null || ticker.isBlank()) {
                continue;
            }

            List<OHLCV> remote = fetchFromYahoo(ticker, years);
            if (!remote.isEmpty()) {
                resolvedRemoteTickerByHistoricIndex.put(normalized, ticker);
                remoteUnavailableHistoricIndices.remove(normalized);
                return remote;
            }
        }

        // Do not cache temporary remote failures forever.
        remoteUnavailableHistoricIndices.remove(normalized);
        return List.of();
    }

    private boolean shouldBackfillHistoricIndex(List<OHLCV> history, int years) {
        if (history == null || history.isEmpty()) {
            return true;
        }

        OHLCV latestPoint = history.get(history.size() - 1);
        if (latestPoint == null || latestPoint.getDate() == null) {
            return true;
        }

        LocalDate latestDate = latestPoint.getDate();
        LocalDate now = LocalDate.now(INDIA_ZONE);
        if (latestDate.isBefore(now.minusDays(STALE_INDEX_MAX_AGE_DAYS))) {
            return true;
        }

        if (years > 0) {
            LocalDate cutoff = now.minusYears(years);
            return latestDate.isBefore(cutoff);
        }
        return false;
    }

    private List<OHLCV> filterHistoryByYears(List<OHLCV> history, int years) {
        if (history == null || history.isEmpty()) {
            return List.of();
        }
        if (years <= 0) {
            return history.stream()
                    .sorted(Comparator.comparing(OHLCV::getDate))
                    .toList();
        }

        LocalDate cutoff = LocalDate.now(INDIA_ZONE).minusYears(years);
        return history.stream()
                .filter(point -> point != null && point.getDate() != null && !point.getDate().isBefore(cutoff))
                .sorted(Comparator.comparing(OHLCV::getDate))
                .toList();
    }

    private List<OHLCV> mergeIndexHistory(List<OHLCV> localHistory, List<OHLCV> remoteHistory) {
        TreeMap<LocalDate, OHLCV> merged = new TreeMap<>();
        for (OHLCV point : localHistory) {
            if (point != null && point.getDate() != null) {
                merged.put(point.getDate(), point);
            }
        }
        for (OHLCV point : remoteHistory) {
            if (point != null && point.getDate() != null) {
                merged.put(point.getDate(), point);
            }
        }
        return new ArrayList<>(merged.values());
    }

    private Path resolveWritableHistoricIndexCacheDir() {
        List<Path> roots = List.of(
                Paths.get("data/Historic_Analyzed"),
                Paths.get("../data/Historic_Analyzed"));
        for (Path root : roots) {
            if (Files.exists(root)) {
                return root.resolve(HISTORIC_INDEX_CACHE_DIR);
            }
        }
        return roots.get(0).resolve(HISTORIC_INDEX_CACHE_DIR);
    }

    private String toCacheFileStem(String indexSymbol) {
        String normalized = normalizeIndexName(indexSymbol);
        if (normalized.isBlank()) {
            return "INDEX";
        }
        return normalized
                .replaceAll("[^A-Z0-9 ]", "")
                .trim()
                .replaceAll("\\s+", "_");
    }

    private void persistHistoricIndexCache(String indexSymbol, List<OHLCV> history) {
        if (history == null || history.isEmpty()) {
            return;
        }

        Path cacheDir = resolveWritableHistoricIndexCacheDir();
        Path target = cacheDir.resolve(toCacheFileStem(indexSymbol) + ".csv");
        try {
            Files.createDirectories(cacheDir);
            try (BufferedWriter writer = Files.newBufferedWriter(
                    target,
                    StandardOpenOption.CREATE,
                    StandardOpenOption.TRUNCATE_EXISTING,
                    StandardOpenOption.WRITE)) {
                writer.write("Date,Open,High,Low,Close,Volume");
                writer.newLine();
                for (OHLCV point : history) {
                    if (point == null || point.getDate() == null) {
                        continue;
                    }
                    double close = point.getClose();
                    double open = point.getOpen();
                    double high = point.getHigh();
                    double low = point.getLow();
                    long volume = point.getVolume();
                    writer.write(String.format(
                            Locale.US,
                            "%s,%.4f,%.4f,%.4f,%.4f,%d",
                            point.getDate(),
                            open,
                            high,
                            low,
                            close,
                            volume));
                    writer.newLine();
                }
            }

            cachedHistoricIndexFileMap = Map.of();
            cachedAvailableIndicesAtMs = 0L;
        } catch (Exception e) {
            System.err.println("Unable to persist index cache for " + indexSymbol + ": " + e.getMessage());
        }
    }

    private Path resolveHistoricIndexCsv(String symbol) {
        if (symbol == null || symbol.isBlank()) {
            return null;
        }
        String normalized = normalizeIndexName(symbol);
        if ("NIFTY".equals(normalized)) {
            normalized = "NIFTY 50";
        }

        Map<String, Path> mapping = getHistoricIndexFileMap();
        Path path = mapping.get(normalized);
        if (path == null) {
            path = mapping.get(normalized.replace(" ", "_"));
        }
        if (path == null) {
            path = findHistoricIndexCsvByScan(normalized);
        }
        return path;
    }

    private Path findHistoricIndexCsvByScan(String normalizedSymbol) {
        for (Path dir : resolveHistoricIndexDirs()) {
            if (!Files.exists(dir)) {
                continue;
            }
            try (java.util.stream.Stream<Path> stream = Files.walk(dir)) {
                Path match = stream
                        .filter(p -> Files.isRegularFile(p) && p.getFileName().toString().toLowerCase(Locale.US).endsWith(".csv"))
                        .filter(p -> {
                            String file = p.getFileName().toString();
                            String stem = file.substring(0, file.length() - 4).trim();
                            String normalizedStem = normalizeIndexName(stem);
                            return normalizedStem.equals(normalizedSymbol)
                                    || normalizedStem.replace(" ", "_").equals(normalizedSymbol);
                        })
                        .findFirst()
                        .orElse(null);
                if (match != null) {
                    return match;
                }
            } catch (Exception ignored) {
                // Ignore scan errors and try next directory.
            }
        }
        return null;
    }

    private List<OHLCV> loadHistoricIndexHistory(String indexSymbol, int years) {
        Path csvPath = resolveHistoricIndexCsv(indexSymbol);
        if (csvPath == null || !Files.exists(csvPath)) {
            return List.of();
        }

        LocalDate cutoff = years <= 0
                ? LocalDate.MIN
                : LocalDate.now(ZoneId.of("Asia/Kolkata")).minusYears(years);
        List<OHLCV> history = new ArrayList<>();

        try (BufferedReader reader = Files.newBufferedReader(csvPath)) {
            String headerLine = reader.readLine();
            if (headerLine == null) {
                return List.of();
            }

            Map<String, Integer> headerIndex = parseHeaderIndex(headerLine);
            Integer dateIdx = headerIndex.get("date");
            Integer openIdx = headerIndex.get("open");
            Integer highIdx = headerIndex.get("high");
            Integer lowIdx = headerIndex.get("low");
            Integer closeIdx = headerIndex.get("close");
            Integer volumeIdx = headerIndex.get("volume");

            if (dateIdx == null || closeIdx == null) {
                return List.of();
            }

            String line;
            while ((line = reader.readLine()) != null) {
                List<String> cols = parseCsvLine(line);
                if (cols.size() <= closeIdx) {
                    continue;
                }

                LocalDate date = parseHistoricDate(getColumn(cols, dateIdx));
                if (date == null || date.isBefore(cutoff)) {
                    continue;
                }

                Double close = parseDoubleSafe(getColumn(cols, closeIdx));
                if (close == null) {
                    continue;
                }

                Double open = parseDoubleSafe(getColumn(cols, openIdx));
                Double high = parseDoubleSafe(getColumn(cols, highIdx));
                Double low = parseDoubleSafe(getColumn(cols, lowIdx));
                Long volume = parseLongSafe(getColumn(cols, volumeIdx));

                history.add(OHLCV.builder()
                        .date(date)
                        .open(open != null ? open : close)
                        .high(high != null ? high : close)
                        .low(low != null ? low : close)
                        .close(close)
                        .volume(volume != null ? volume : 0L)
                        .build());
            }
        } catch (Exception ignored) {
            return List.of();
        }

        history.sort(Comparator.comparing(OHLCV::getDate));
        return history;
    }

    private Map<String, Integer> parseHeaderIndex(String headerLine) {
        List<String> cols = parseCsvLine(headerLine);
        Map<String, Integer> index = new HashMap<>();
        for (int i = 0; i < cols.size(); i++) {
            String key = stripBom(cols.get(i)).trim().toLowerCase(Locale.US);
            index.putIfAbsent(key, i);
        }
        return index;
    }

    private List<String> parseCsvLine(String line) {
        List<String> cols = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        boolean inQuotes = false;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (ch == '"') {
                inQuotes = !inQuotes;
                continue;
            }
            if (ch == ',' && !inQuotes) {
                cols.add(current.toString().trim());
                current.setLength(0);
            } else {
                current.append(ch);
            }
        }
        cols.add(current.toString().trim());
        return cols;
    }

    private String getColumn(List<String> cols, Integer idx) {
        if (idx == null || idx < 0 || idx >= cols.size()) {
            return null;
        }
        return stripBom(cols.get(idx));
    }

    private String stripBom(String value) {
        if (value == null) {
            return null;
        }
        return value.replace("\uFEFF", "");
    }

    private LocalDate parseHistoricDate(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }

        String text = raw.trim();
        try {
            return LocalDate.parse(text);
        } catch (DateTimeParseException ignored) {
            // Try alternate historic format next.
        }
        try {
            return LocalDate.parse(text, HIST_INDEX_DATE_FORMAT);
        } catch (DateTimeParseException ignored) {
            return null;
        }
    }

    private Double parseDoubleSafe(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String cleaned = raw.trim().replace(",", "");
        try {
            return Double.parseDouble(cleaned);
        } catch (NumberFormatException ignored) {
            return null;
        }
    }

    private Long parseLongSafe(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String cleaned = raw.trim().replace(",", "");
        try {
            return Long.parseLong(cleaned);
        } catch (NumberFormatException ignored) {
            return null;
        }
    }

    public Map<String, Object> getGlobalIndicesSnapshot() {
        long now = System.currentTimeMillis();
        if (!cachedGlobalIndices.isEmpty() && (now - cachedGlobalIndicesAtMs) < INDICES_CACHE_TTL_MS) {
            return cachedGlobalIndices;
        }

        synchronized (this) {
            now = System.currentTimeMillis();
            if (!cachedGlobalIndices.isEmpty() && (now - cachedGlobalIndicesAtMs) < INDICES_CACHE_TTL_MS) {
                return cachedGlobalIndices;
            }

            Map<String, Object> payload = buildGlobalIndicesPayload();
            cachedGlobalIndices = payload;
            cachedGlobalIndicesAtMs = now;
            return payload;
        }
    }

    private Map<String, Object> buildGlobalIndicesPayload() {
        List<Map<String, Object>> regions = new ArrayList<>();
        boolean anyMarketOpen = false;

        for (IndexConfig config : GLOBAL_INDEXES) {
            boolean marketOpen = isMarketOpen(config);
            anyMarketOpen = anyMarketOpen || marketOpen;

            Map<String, Object> quote = fetchLatestIndexQuote(config);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", config.id());
            row.put("label", config.label());
            row.put("name", config.name());
            row.put("ticker", config.ticker());
            row.put("timezone", config.timezone());
            row.put("tradingHours", config.openTime().format(MARKET_TIME_FORMAT) + "-"
                    + config.closeTime().format(MARKET_TIME_FORMAT));
            row.put("marketOpen", marketOpen);
            row.putAll(quote);
            regions.add(row);
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("fetchedAt", Instant.now().toString());
        payload.put("anyMarketOpen", anyMarketOpen);
        payload.put("regions", regions);
        return payload;
    }

    private boolean isMarketOpen(IndexConfig config) {
        ZonedDateTime now = ZonedDateTime.now(ZoneId.of(config.timezone()));
        int day = now.getDayOfWeek().getValue(); // 1=Mon ... 7=Sun
        if (day >= 6) {
            return false;
        }

        LocalTime current = now.toLocalTime();
        return !current.isBefore(config.openTime()) && !current.isAfter(config.closeTime());
    }

    private Map<String, Object> fetchLatestIndexQuote(IndexConfig config) {
        Map<String, Object> quote = new LinkedHashMap<>();
        quote.put("value", null);
        quote.put("change", null);
        quote.put("changePct", null);
        quote.put("currency", null);
        quote.put("marketState", null);
        quote.put("asOf", null);

        try {
            String encodedTicker = java.net.URLEncoder.encode(config.ticker(), java.nio.charset.StandardCharsets.UTF_8);
            String url = String.format(
                    "https://query1.finance.yahoo.com/v8/finance/chart/%s?interval=5m&range=5d",
                    encodedTicker);

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .header("User-Agent", "Mozilla/5.0")
                    .GET()
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                quote.put("error", "Quote fetch failed (" + response.statusCode() + ")");
                return quote;
            }

            JsonNode root = objectMapper.readTree(response.body());
            JsonNode result = root.path("chart").path("result").get(0);
            if (result == null || result.isNull()) {
                quote.put("error", "Quote data unavailable");
                return quote;
            }

            JsonNode meta = result.path("meta");
            Double marketPrice = firstNonNull(
                    asDoubleOrNull(meta.path("regularMarketPrice")),
                    extractLatestClose(result));
            Double previousClose = firstNonNull(
                    asDoubleOrNull(meta.path("chartPreviousClose")),
                    asDoubleOrNull(meta.path("previousClose")),
                    extractPreviousClose(result));

            Double change = null;
            Double changePct = null;
            if (marketPrice != null && previousClose != null && previousClose != 0.0) {
                change = marketPrice - previousClose;
                changePct = (change / previousClose) * 100.0;
            }

            String currency = asTextOrNull(meta.path("currency"));
            String marketState = asTextOrNull(meta.path("marketState"));
            long marketTimeEpoch = meta.path("regularMarketTime").asLong(0L);
            String asOf = marketTimeEpoch > 0
                    ? Instant.ofEpochSecond(marketTimeEpoch).toString()
                    : Instant.now().toString();

            quote.put("value", marketPrice);
            quote.put("change", change);
            quote.put("changePct", changePct);
            quote.put("currency", currency);
            quote.put("marketState", marketState);
            quote.put("asOf", asOf);
            return quote;
        } catch (Exception e) {
            quote.put("error", "Quote fetch failed");
            return quote;
        }
    }

    private Double extractLatestClose(JsonNode result) {
        JsonNode closes = result.path("indicators").path("quote").get(0).path("close");
        if (!closes.isArray()) {
            return null;
        }

        for (int i = closes.size() - 1; i >= 0; i--) {
            Double value = asDoubleOrNull(closes.get(i));
            if (value != null) {
                return value;
            }
        }
        return null;
    }

    private Double extractPreviousClose(JsonNode result) {
        JsonNode closes = result.path("indicators").path("quote").get(0).path("close");
        if (!closes.isArray()) {
            return null;
        }

        int seen = 0;
        for (int i = closes.size() - 1; i >= 0; i--) {
            Double value = asDoubleOrNull(closes.get(i));
            if (value == null) {
                continue;
            }
            seen++;
            if (seen == 2) {
                return value;
            }
        }
        return null;
    }

    private Double asDoubleOrNull(JsonNode node) {
        if (node == null || node.isMissingNode() || node.isNull()) {
            return null;
        }

        double value = node.asDouble(Double.NaN);
        return Double.isNaN(value) ? null : value;
    }

    private String asTextOrNull(JsonNode node) {
        if (node == null || node.isMissingNode() || node.isNull()) {
            return null;
        }
        String text = node.asText();
        return (text == null || text.isBlank()) ? null : text;
    }

    private Double firstNonNull(Double... values) {
        for (Double value : values) {
            if (value != null && !value.isNaN()) {
                return value;
            }
        }
        return null;
    }

    private List<OHLCV> fetchFromYahoo(String ticker, int years) {
        List<OHLCV> history = new ArrayList<>();
        try {
            // Yahoo v8 chart API: interval=1d, range={years}y or "max" for full history
            String encodedTicker = java.net.URLEncoder.encode(ticker, java.nio.charset.StandardCharsets.UTF_8);
            String rangeParam = years <= 0 ? "max" : years + "y";
            String url = String.format("https://query1.finance.yahoo.com/v8/finance/chart/%s?interval=1d&range=%s",
                    encodedTicker, rangeParam);

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .header("User-Agent", "Mozilla/5.0")
                    .GET()
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());

            if (response.statusCode() == 200) {
                JsonNode root = objectMapper.readTree(response.body());
                JsonNode result = root.path("chart").path("result").get(0);

                if (result != null) {
                    JsonNode timestamp = result.path("timestamp");
                    JsonNode quote = result.path("indicators").path("quote").get(0);

                    if (timestamp.isArray() && quote != null) {
                        List<Double> opens = toList(quote.path("open"));
                        List<Double> highs = toList(quote.path("high"));
                        List<Double> lows = toList(quote.path("low"));
                        List<Double> closes = toList(quote.path("close"));
                        List<Long> volumes = toLongList(quote.path("volume"));

                        for (int i = 0; i < timestamp.size(); i++) {
                            long ts = timestamp.get(i).asLong();
                            LocalDate date = Instant.ofEpochSecond(ts).atZone(ZoneId.of("Asia/Kolkata")).toLocalDate(); // Use
                                                                                                                        // India
                                                                                                                        // timezone

                            if (opens.get(i) != null && closes.get(i) != null) { // Skip nulls
                                history.add(OHLCV.builder()
                                        .date(date)
                                        .open(opens.get(i))
                                        .high(highs.get(i))
                                        .low(lows.get(i))
                                        .close(closes.get(i))
                                        .volume(volumes.get(i))
                                        .build());
                            }
                        }
                    }
                }
            }
        } catch (Exception e) {
            System.err.println("Error fetching data for " + ticker + ": " + e.getMessage());
        }
        return history;
    }

    private List<Double> toList(JsonNode node) {
        List<Double> list = new ArrayList<>();
        if (node.isArray()) {
            for (JsonNode n : node) {
                list.add(n.isNull() ? null : n.asDouble());
            }
        }
        return list;
    }

    private List<Long> toLongList(JsonNode node) {
        List<Long> list = new ArrayList<>();
        if (node.isArray()) {
            for (JsonNode n : node) {
                list.add(n.isNull() ? null : n.asLong());
            }
        }
        return list;
    }

    public java.util.Map<String, Object> getFundamentals(String symbol) {
        java.util.Map<String, Object> fundamentals = new java.util.HashMap<>();
        try {
            System.out.println("DEBUG: Fetching fundamentals for " + symbol + " via MLClient");
            MLClient.StockFinancials financials = mlClient.getFinancials(symbol);
            Map<String, Object> info = financials.info;
            System.out.println("DEBUG: Info from MLClient: " + (info != null ? info.toString() : "null"));

            if (info != null && !info.isEmpty()) {
                // Map yfinance keys to frontend keys
                fundamentals.put("market_cap", info.get("marketCap"));
                fundamentals.put("pe_ratio", info.get("trailingPE"));
                fundamentals.put("forward_pe", info.get("forwardPE"));
                fundamentals.put("peg_ratio", info.get("pegRatio"));
                fundamentals.put("expense_ratio",
                        firstPresent(info, "annualReportExpenseRatio", "totalExpenseRatio", "netExpenseRatio"));
                fundamentals.put("price_to_book", info.get("priceToBook"));
                fundamentals.put("book_value", info.get("bookValue"));
                fundamentals.put("eps", info.get("trailingEps"));
                fundamentals.put("dividend_yield", info.get("dividendYield"));
                fundamentals.put("beta", info.get("beta"));
                fundamentals.put("52_week_high", info.get("fiftyTwoWeekHigh"));
                fundamentals.put("52_week_low", info.get("fiftyTwoWeekLow"));
                fundamentals.put("avg_volume", info.get("averageVolume"));
                fundamentals.put("daily_volume", firstPresent(info, "regularMarketVolume", "volume", "averageVolume"));
                fundamentals.put("current_price", info.get("currentPrice"));
                fundamentals.put("target_mean_price", info.get("targetMeanPrice"));
                fundamentals.put("recommendation_mean", info.get("recommendationMean"));
                fundamentals.put("recommendation_key", info.get("recommendationKey"));
                fundamentals.put("total_revenue", info.get("totalRevenue"));
                fundamentals.put("debt_to_equity", info.get("debtToEquity"));
                fundamentals.put("return_on_equity", info.get("returnOnEquity"));
                fundamentals.put("profit_margins", info.get("profitMargins"));
                fundamentals.put("enterprise_value", info.get("enterpriseValue"));
                fundamentals.put("current_ratio", info.get("currentRatio"));
                fundamentals.put("price_to_sales", info.get("priceToSalesTrailing12Months"));

                // Text fields
                fundamentals.put("sector", info.get("sector"));
                fundamentals.put("industry", info.get("industry"));
                fundamentals.put("city", info.get("city"));
                fundamentals.put("longBusinessSummary", info.get("longBusinessSummary"));
                fundamentals.put("website", info.get("website"));
                fundamentals.put("currency", info.get("currency"));
                fundamentals.put("exchange", info.get("exchange"));
            } else {
                fundamentals.put("error", "No fundamental data found for " + symbol);
            }

        } catch (Exception e) {
            System.err.println("Error fetching fundamentals for " + symbol + ": " + e.getMessage());
            fundamentals.put("error", "Failed to fetch fundamentals: " + e.getMessage());
        }
        return fundamentals;
    }

    private Object firstPresent(Map<String, Object> info, String... keys) {
        if (info == null || keys == null) {
            return null;
        }
        for (String key : keys) {
            Object value = info.get(key);
            if (value != null) {
                return value;
            }
        }
        return null;
    }
}
