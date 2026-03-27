package com.example.stockanalysis.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import tech.tablesaw.api.Table;
import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import tech.tablesaw.api.DoubleColumn;
import tech.tablesaw.api.StringColumn;

@Service
public class MLClient {

    private final ObjectMapper objectMapper;
    private final String baseUrl = "http://127.0.0.1:8000";

    public MLClient() {
        this.objectMapper = new ObjectMapper();
    }

    public static class StockFinancials {
        public Map<String, Table> financials;
        public Map<String, Object> info;

        public StockFinancials(Map<String, Table> financials, Map<String, Object> info) {
            this.financials = financials;
            this.info = info;
        }
    }

    public StockFinancials getFinancials(String symbol) {
        Map<String, Table> financials = new HashMap<>();
        Map<String, Object> info = new HashMap<>();

        try {
            String json = get("/data/financials/" + symbol);
            JsonNode root = objectMapper.readTree(json);

            financials.put("income_statement", jsonToTable(root.path("income_statement"), "Income Statement"));
            financials.put("balance_sheet", jsonToTable(root.path("balance_sheet"), "Balance Sheet"));
            financials.put("cash_flow", jsonToTable(root.path("cash_flow"), "Cash Flow"));

            JsonNode infoNode = root.path("info");
            if (infoNode.isObject()) {
                info = objectMapper.convertValue(infoNode, Map.class);
            }

        } catch (Exception e) {
            System.err.println("Error fetching financials for " + symbol + ": " + e.getMessage());
        }
        return new StockFinancials(financials, info);
    }

    private Table jsonToTable(JsonNode node, String tableName) {
        Table table = Table.create(tableName);
        if (node.isMissingNode() || !node.isObject() || node.isEmpty())
            return table;

        // Structure: { "YYYY-MM-DD": { "Metric": Value, ... }, ... }
        // We want columns: Date, Metric1, Metric2...

        List<String> dates = new ArrayList<>();
        node.fieldNames().forEachRemaining(dates::add);
        Collections.sort(dates); // Sort chronologically

        // Identify all possible metrics (columns)
        Set<String> metrics = new HashSet<>();
        for (String date : dates) {
            node.get(date).fieldNames().forEachRemaining(metrics::add);
        }

        // Create Columns
        StringColumn dateCol = StringColumn.create("Date");
        table.addColumns(dateCol);

        Map<String, DoubleColumn> metricCols = new HashMap<>();
        for (String metric : metrics) {
            DoubleColumn col = DoubleColumn.create(metric);
            metricCols.put(metric, col);
            table.addColumns(col);
        }

        // Populate Rows
        for (String date : dates) {
            dateCol.append(date);
            JsonNode periodData = node.get(date);

            for (String metric : metrics) {
                JsonNode val = periodData.get(metric);
                if (val != null && val.isNumber()) {
                    metricCols.get(metric).append(val.asDouble());
                } else {
                    metricCols.get(metric).appendMissing();
                }
            }
        }
        return table;
    }

    public String getExplanation(String symbol, String signal, Map<String, Object> scores,
            Map<String, Object> profile, double confidence) {
        try {
            // Re-construct logic to handle missing data gracefully
            if (scores == null)
                scores = new HashMap<>();
            if (profile == null)
                profile = new HashMap<>();

            Map<String, Object> body = new HashMap<>();
            body.put("symbol", symbol);
            body.put("signal", signal != null ? signal : "UNKNOWN");
            body.put("scores", scores);
            body.put("user_profile", profile);
            body.put("confidence", confidence);

            String reqJson = objectMapper.writeValueAsString(body);
            String respJson = post("/ml/explain", reqJson);

            JsonNode root = objectMapper.readTree(respJson);
            String text = root.path("explanation").asText();
            return text != null && !text.isEmpty() ? text : "Explanation not available.";

        } catch (IOException ioEx) {
            String msg = ioEx.getMessage() == null ? "" : ioEx.getMessage();

            // Avoid leaking transport/server errors to UI; retry once by initializing explainer.
            if (msg.contains("HTTP 503") && msg.toLowerCase().contains("explanation model not loaded")) {
                try {
                    Map<String, Object> initConfig = new HashMap<>();
                    initConfig.put("explainer", "qwen2.5-3b");
                    initConfig.put("device", "auto");
                    initModels(initConfig);

                    Map<String, Object> body = new HashMap<>();
                    body.put("symbol", symbol);
                    body.put("signal", signal != null ? signal : "UNKNOWN");
                    body.put("scores", scores != null ? scores : new HashMap<>());
                    body.put("user_profile", profile != null ? profile : new HashMap<>());
                    body.put("confidence", confidence);

                    String retryReq = objectMapper.writeValueAsString(body);
                    String retryResp = post("/ml/explain", retryReq);
                    JsonNode retryRoot = objectMapper.readTree(retryResp);
                    String retryText = retryRoot.path("explanation").asText();
                    if (retryText != null && !retryText.isEmpty()) {
                        return retryText;
                    }
                } catch (Exception retryEx) {
                    // Fall through to clean fallback below.
                }
                return "Explanation not available.";
            }

            return "Explanation not available.";
        } catch (Exception e) {
            return "Explanation not available.";
        }
    }

    public Map<String, Object> getEventSignals(String symbol, Map<String, Object> stockInfo) {
        try {
            String company = stockInfo != null ? String.valueOf(stockInfo.getOrDefault("name", "")) : "";
            String sector = stockInfo != null ? String.valueOf(stockInfo.getOrDefault("sector", "")) : "";
            String industry = stockInfo != null ? String.valueOf(stockInfo.getOrDefault("industry", "")) : "";
            String symbolSafe = symbol != null ? symbol : "";

            String path = "/data/events/" + urlEncode(symbolSafe)
                    + "?company_name=" + urlEncode(company)
                    + "&sector=" + urlEncode(sector)
                    + "&industry=" + urlEncode(industry)
                    + "&max_items=12"
                    + "&include_ddg_fallback=true";

            String json = get(path, 5000, 25000);
            return objectMapper.readValue(json, Map.class);
        } catch (Exception e) {
            String msg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
            Map<String, Object> fallback = new HashMap<>();
            fallback.put("status", "error");
            fallback.put("error", msg);
            fallback.put("sources", Collections.emptyList());
            fallback.put("event_count", 0);
            fallback.put("high_severity_count", 0);
            fallback.put("composite_risk_score", 0.0);
            fallback.put("composite_sentiment_score", 0.0);
            fallback.put("regulatory_pressure_score", 0.0);
            fallback.put("forecast_adjustment_pct", 0.0);
            fallback.put("tag_counts", Collections.emptyMap());
            fallback.put("top_signals", Collections.emptyList());
            fallback.put("events", Collections.emptyList());
            return fallback;
        }
    }

    public Map<String, Object> checkHealth() {
        try {
            String json = get("/health", 5000, 20000);
            return objectMapper.readValue(json, Map.class);
        } catch (Exception e) {
            String msg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
            return Map.of("status", "down", "error", msg);
        }
    }

    public Map<String, Object> initModels(Map<String, Object> config) {
        try {
            String reqJson = objectMapper.writeValueAsString(config != null ? config : new HashMap<>());
            String json = post("/ml/init", reqJson);
            return objectMapper.readValue(json, Map.class);
        } catch (Exception e) {
            String msg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
            return Map.of("status", "failed", "error", msg);
        }
    }

    public Map<String, Object> initMlModels(Map<String, Object> config) {
        return initModels(config);
    }

    public Map<String, Object> initMlModels() {
        return initModels(new HashMap<>());
    }

    private String get(String path) throws IOException { // Removed InterruptedException
        return get(path, 5000, 5000);
    }

    private String get(String path, int connectTimeoutMs, int readTimeoutMs) throws IOException {
        java.net.URL url = new java.net.URL(baseUrl + path);
        java.net.HttpURLConnection conn = (java.net.HttpURLConnection) url.openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(connectTimeoutMs);
        conn.setReadTimeout(readTimeoutMs);

        int status = conn.getResponseCode();
        if (status >= 400) {
            try (java.io.InputStream es = conn.getErrorStream()) {
                if (es != null) {
                    String body = new String(es.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
                    throw new IOException("HTTP " + status + " Body: " + body);
                }
            }
            throw new IOException("HTTP " + status);
        }

        try (java.io.InputStream is = conn.getInputStream()) {
            return new String(is.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        } finally {
            conn.disconnect(); // Ensure
                               // connection
                               // is
                               // closed
        }
    }

    private String post(String path, String json) throws IOException {
        java.net.URL url = new java.net.URL(baseUrl + path);
        java.net.HttpURLConnection conn = (java.net.HttpURLConnection) url.openConnection();
        conn.setRequestMethod("POST");
        conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        conn.setDoOutput(true);

        try (java.io.OutputStream os = conn.getOutputStream()) {
            byte[] input = json.getBytes(java.nio.charset.StandardCharsets.UTF_8);
            os.write(input, 0, input.length);
        }

        int status = conn.getResponseCode();
        if (status >= 400) {
            try (java.io.InputStream es = conn.getErrorStream()) {
                if (es != null) {
                    String body = new String(es.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
                    throw new IOException("HTTP " + status + " Body: " + body);
                }
            }
            throw new IOException("HTTP " + status);
        }

        try (java.io.InputStream is = conn.getInputStream()) {
            return new String(is.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        }
    }

    private String urlEncode(String value) {
        if (value == null) {
            return "";
        }
        return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
    }

    public com.example.stockanalysis.model.ForecastResult getForecast(String symbol, java.util.List<Double> history) {
        try {
            Map<String, Object> body = new HashMap<>();
            body.put("symbol", symbol);
            body.put("history", history);
            body.put("horizon", 30);

            String reqJson = objectMapper.writeValueAsString(body);
            String respJson = post("/ml/forecast", reqJson);

            return objectMapper.readValue(respJson, com.example.stockanalysis.model.ForecastResult.class);
        } catch (Exception e) {
            System.err.println("Forecast failed: " + e.getMessage());
        }
        return new com.example.stockanalysis.model.ForecastResult(symbol, null, null, null, "Forecast unavailable.", null);
    }

    public Map<String, Object> getSignal(Map<String, Object> scores, Map<String, Object> profile) {
        try {
            Map<String, Object> body = new HashMap<>();
            body.put("scores", scores);
            body.put("user_profile", profile);

            String reqJson = objectMapper.writeValueAsString(body);
            String respJson = post("/ml/signal", reqJson);

            return objectMapper.readValue(respJson, Map.class);
        } catch (Exception e) {
            System.err.println("Signal generation failed: " + e.getMessage());
            Map<String, Object> errorMap = new HashMap<>();
            errorMap.put("reasoning", Collections.singletonList("MLClient Error: " + e.getMessage()));
            return errorMap;
        }
    }
    // ... existing code ...

    public Map<String, Object> uploadCustomFile(org.springframework.web.multipart.MultipartFile file, String type)
            throws IOException {
        String boundary = "---boundary" + System.currentTimeMillis();
        String LINE_FEED = "\r\n";
        String charset = "UTF-8";

        java.net.URL url = new java.net.URL(baseUrl + "/custom-model/upload?type=" + type);
        java.net.HttpURLConnection conn = (java.net.HttpURLConnection) url.openConnection();
        conn.setUseCaches(false);
        conn.setDoOutput(true);
        conn.setDoInput(true);
        conn.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);

        try (java.io.OutputStream outputStream = conn.getOutputStream();
                java.io.PrintWriter writer = new java.io.PrintWriter(
                        new java.io.OutputStreamWriter(outputStream, charset), true)) {

            // File part
            writer.append("--" + boundary).append(LINE_FEED);
            writer.append(
                    "Content-Disposition: form-data; name=\"file\"; filename=\"" + file.getOriginalFilename() + "\"")
                    .append(LINE_FEED);
            writer.append("Content-Type: "
                    + (file.getContentType() != null ? file.getContentType() : "application/octet-stream"))
                    .append(LINE_FEED);
            writer.append("Content-Transfer-Encoding: binary").append(LINE_FEED);
            writer.append(LINE_FEED);
            writer.flush();

            file.getInputStream().transferTo(outputStream);
            outputStream.flush();

            writer.append(LINE_FEED);
            writer.flush();

            // End of multipart/form-data
            writer.append("--" + boundary + "--").append(LINE_FEED);
            writer.flush();
        }

        return readResponse(conn);
    }

    public Map<String, Object> trainCustomModel(Map<String, Object> config) {
        try {
            String reqJson = objectMapper.writeValueAsString(config);
            String json = post("/custom-model/train", reqJson);
            return objectMapper.readValue(json, Map.class);
        } catch (Exception e) {
            return Map.of("status", "error", "message", e.getMessage());
        }
    }

    public Map<String, Object> getCustomModelStatus() {
        try {
            String json = get("/custom-model/status");
            return objectMapper.readValue(json, Map.class);
        } catch (Exception e) {
            return Map.of("status", "error", "message", e.getMessage());
        }
    }

    public Map<String, Object> getAvailableModels() {
        try {
            String json = get("/ml/available-models", 5000, 30000);
            return objectMapper.readValue(json, Map.class);
        } catch (Exception e) {
            String msg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
            return Map.of("status", "error", "message", msg);
        }
    }

    public Map<String, Object> downloadModel(String modelId) {
        try {
            Map<String, String> body = new HashMap<>();
            body.put("model_id", modelId);
            String reqJson = objectMapper.writeValueAsString(body);
            String json = post("/ml/download-model", reqJson);
            return objectMapper.readValue(json, Map.class);
        } catch (Exception e) {
            return Map.of("status", "error", "message", e.getMessage());
        }
    }

    public Map<String, Object> cancelDownload(String modelId) {
        try {
            Map<String, String> body = new HashMap<>();
            body.put("model_id", modelId);
            String reqJson = objectMapper.writeValueAsString(body);
            String json = post("/ml/cancel-download", reqJson);
            return objectMapper.readValue(json, Map.class);
        } catch (Exception e) {
            return Map.of("status", "error", "message", e.getMessage());
        }
    }

    private Map<String, Object> readResponse(java.net.HttpURLConnection conn) throws IOException {
        int status = conn.getResponseCode();
        if (status >= 400) {
            try (java.io.InputStream es = conn.getErrorStream()) {
                if (es != null) {
                    String body = new String(es.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
                    try {
                        return objectMapper.readValue(body, Map.class);
                    } catch (Exception e) {
                        return Map.of("status", "error", "message", "HTTP " + status + ": " + body);
                    }
                }
            }
            return Map.of("status", "error", "message", "HTTP " + status);
        }
        try (java.io.InputStream is = conn.getInputStream()) {
            String body = new String(is.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
            return objectMapper.readValue(body, Map.class);
        }
    }
}
