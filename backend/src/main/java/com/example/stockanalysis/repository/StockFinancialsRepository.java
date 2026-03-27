package com.example.stockanalysis.repository;

import com.example.stockanalysis.model.StockFinancials;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.time.LocalDate;
import java.util.Optional;

@Repository
public interface StockFinancialsRepository extends JpaRepository<StockFinancials, Long> {
    Optional<StockFinancials> findBySymbolAndDate(String symbol, LocalDate date);
}
