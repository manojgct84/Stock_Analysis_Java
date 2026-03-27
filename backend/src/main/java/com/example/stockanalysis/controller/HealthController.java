package com.example.stockanalysis.controller;

import com.example.stockanalysis.service.MLClient;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.HashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/health")
@RequiredArgsConstructor
public class HealthController {

    private final MLClient mlClient;

    @GetMapping
    public Map<String, Object> getSystemHealth() {
        Map<String, Object> status = new HashMap<>();

        // Backend Status
        status.put("backend", "up");
        status.put("database", "local-h2");

        // ML Service Status
        Map<String, Object> mlStatus = mlClient.checkHealth();
        status.put("ml_service", mlStatus);

        // Extract and expose ML Ensemble status if available
        if (mlStatus != null) {
            // Pass through ml_initialized flag
            if (mlStatus.containsKey("ml_initialized")) {
                status.put("ml_initialized", mlStatus.get("ml_initialized"));
            }
            
            if (mlStatus.containsKey("ml_ensemble")) {
                status.put("ml_ensemble", mlStatus.get("ml_ensemble"));
            }
            
            // Pass through models_initialized array if available
            if (mlStatus.containsKey("models_initialized")) {
                status.put("models_initialized", mlStatus.get("models_initialized"));
            }
            
            // Extract Data Sources from ML Service response
            if (mlStatus.containsKey("data_sources")) {
                try {
                    Map<String, Object> sources = (Map<String, Object>) mlStatus.get("data_sources");
                    status.putAll(sources);
                } catch (Exception e) {
                    // Ignore casting errors
                }
            }
        }

        // Fallback defaults
        if (!status.containsKey("yahoo_finance")) {
            status.put("yahoo_finance", "unknown");
            status.put("nse_tools", "unknown");
            status.put("jugaad_data", "unknown");
        }

        return status;
    }

    @PostMapping("/init")
    public Map<String, Object> initMlModels() {
        Map<String, Object> response = mlClient.initMlModels();
        // Re-check health after initialization
        Map<String, Object> health = getSystemHealth();
        response.put("health", health);
        return response;
    }
}
