package com.example.stockanalysis.controller;

import com.example.stockanalysis.service.MLClient;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/ml")
@RequiredArgsConstructor
public class MLController {

    private final MLClient mlClient;

    @GetMapping("/available-models")
    public Map<String, Object> getAvailableModels() {
        return mlClient.getAvailableModels();
    }

    @PostMapping("/download-model")
    public Map<String, Object> downloadModel(@RequestBody Map<String, String> request) {
        String modelId = request.get("model_id");
        return mlClient.downloadModel(modelId);
    }

    @PostMapping("/cancel-download")
    public Map<String, Object> cancelDownload(@RequestBody Map<String, String> request) {
        String modelId = request.get("model_id");
        return mlClient.cancelDownload(modelId);
    }

    @PostMapping("/init")
    public Map<String, Object> initMlModels(@RequestBody(required = false) Map<String, Object> config) {
        return mlClient.initMlModels(config);
    }
}
