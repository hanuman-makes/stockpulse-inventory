package com.inventory.dto;

import java.math.BigDecimal;
import java.util.List;

public record ReportSummaryResponse(
    long totalProducts,
    long totalUnitsInStock,
    long lowStockCount,
    BigDecimal inventoryValuation,
    long totalTransactions,
    BigDecimal totalRevenue,
    BigDecimal todayRevenue,
    long todayTransactions,
    List<DailySalesRow> dailySales,
    List<MonthlySalesRow> monthlySales,
    List<CategoryStockRow> categoryBreakdown
) {
    public record DailySalesRow(String date, long transactions, BigDecimal revenue) {}
    public record MonthlySalesRow(String month, long transactions, BigDecimal revenue) {}
    public record CategoryStockRow(String categoryName, long productCount, long totalUnits, BigDecimal stockValue) {}
}
