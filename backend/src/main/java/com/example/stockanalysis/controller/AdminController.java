package com.example.stockanalysis.controller;

import com.example.stockanalysis.service.DataRefreshService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/admin")
public class AdminController {

    private final DataRefreshService dataRefreshService;

    @Autowired
    public AdminController(DataRefreshService dataRefreshService) {
        this.dataRefreshService = dataRefreshService;
    }

    @GetMapping("/refresh")
    public Map<String, String> triggerRefresh() {
        dataRefreshService.triggerManualRefresh();
        return Map.of("status", "Refresh task started in background. Check logs for progress.");
    }
}
