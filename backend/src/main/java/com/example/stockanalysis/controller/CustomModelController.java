package com.example.stockanalysis.controller;

import com.example.stockanalysis.service.MLClient;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Map;

@RestController
@RequestMapping("/api/custom-model")
@RequiredArgsConstructor
public class CustomModelController {

    private final MLClient mlClient;

    @PostMapping("/upload-model")
    public Map<String, Object> uploadModel(@RequestParam("file") MultipartFile file) {
        try {
            return mlClient.uploadCustomFile(file, "model");
        } catch (IOException e) {
            return Map.of("status", "error", "message", "Failed to upload model: " + e.getMessage());
        }
    }

    @PostMapping("/upload-data")
    public Map<String, Object> uploadData(@RequestParam("file") MultipartFile file) {
        try {
            return mlClient.uploadCustomFile(file, "data");
        } catch (IOException e) {
            return Map.of("status", "error", "message", "Failed to upload data: " + e.getMessage());
        }
    }

    @PostMapping("/train")
    public Map<String, Object> trainModel(@RequestBody Map<String, Object> config) {
        return mlClient.trainCustomModel(config);
    }

    @GetMapping("/status")
    public Map<String, Object> getStatus() {
        return mlClient.getCustomModelStatus();
    }
}
