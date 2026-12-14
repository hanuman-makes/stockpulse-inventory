package com.inventory.service;

import com.inventory.dto.ReportSummaryResponse;
import com.inventory.dto.ReportSummaryResponse.CategoryStockRow;
import com.inventory.dto.ReportSummaryResponse.DailySalesRow;
import com.inventory.dto.ReportSummaryResponse.MonthlySalesRow;
import com.inventory.entity.Product;
import com.inventory.entity.Sale;
import com.inventory.repository.ProductRepository;
import com.inventory.repository.SaleRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.stereotype.Service;

@Service
public class ReportService {

    private final ProductRepository productRepository;
    private final SaleRepository saleRepository;

    public ReportService(ProductRepository productRepository, SaleRepository saleRepository) {
        this.productRepository = productRepository;
        this.saleRepository = saleRepository;
    }

    public ReportSummaryResponse getReportSummary() {
        List<Product> products = productRepository.findByActiveTrueOrderByNameAsc();
        List<Sale> sales = saleRepository.findAllByOrderByCreatedAtDesc();

        long totalProducts = products.size();
        long totalUnits = products.stream().mapToLong(Product::getQuantity).sum();
        long lowStockCount = products.stream()
            .filter(p -> p.getQuantity() <= p.getLowStockThreshold())
            .count();

        BigDecimal inventoryValuation = products.stream()
            .map(p -> p.getPrice().multiply(BigDecimal.valueOf(p.getQuantity())))
            .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal totalRevenue = sales.stream()
            .map(Sale::getTotalAmount)
            .reduce(BigDecimal.ZERO, BigDecimal::add);

        LocalDate today = LocalDate.now();
        List<Sale> todaySales = sales.stream()
            .filter(s -> s.getCreatedAt().toLocalDate().equals(today))
            .toList();

        BigDecimal todayRevenue = todaySales.stream()
            .map(Sale::getTotalAmount)
            .reduce(BigDecimal.ZERO, BigDecimal::add);

        return new ReportSummaryResponse(
            totalProducts,
            totalUnits,
            lowStockCount,
            inventoryValuation,
            sales.size(),
            totalRevenue,
            todayRevenue,
            todaySales.size(),
            aggregateDailySales(sales),
            aggregateMonthlySales(sales),
            aggregateCategories(products)
        );
    }

    private List<DailySalesRow> aggregateDailySales(List<Sale> sales) {
        Map<LocalDate, DailyAccumulator> byDay = new TreeMap<>();
        LocalDate cutoff = LocalDate.now().minusDays(13);
        for (Sale sale : sales) {
            LocalDate day = sale.getCreatedAt().toLocalDate();
            if (!day.isBefore(cutoff)) {
                byDay.computeIfAbsent(day, ignored -> new DailyAccumulator()).add(sale.getTotalAmount());
            }
        }
        return byDay.entrySet().stream()
            .map(e -> new DailySalesRow(e.getKey().toString(), e.getValue().count, e.getValue().revenue))
            .toList();
    }

    private List<MonthlySalesRow> aggregateMonthlySales(List<Sale> sales) {
        Map<YearMonth, DailyAccumulator> byMonth = new TreeMap<>();
        for (Sale sale : sales) {
            YearMonth month = YearMonth.from(sale.getCreatedAt());
            byMonth.computeIfAbsent(month, ignored -> new DailyAccumulator()).add(sale.getTotalAmount());
        }
        return byMonth.entrySet().stream()
            .map(e -> new MonthlySalesRow(e.getKey().toString(), e.getValue().count, e.getValue().revenue))
            .toList();
    }

    private List<CategoryStockRow> aggregateCategories(List<Product> products) {
        Map<String, CategoryAccumulator> map = new LinkedHashMap<>();
        for (Product product : products) {
            String catName = product.getCategory().getName();
            CategoryAccumulator acc = map.computeIfAbsent(catName, ignored -> new CategoryAccumulator());
            acc.productCount++;
            acc.totalUnits += product.getQuantity();
            acc.stockValue = acc.stockValue.add(
                product.getPrice().multiply(BigDecimal.valueOf(product.getQuantity()))
            );
        }
        return map.entrySet().stream()
            .sorted(Map.Entry.comparingByKey(Comparator.naturalOrder()))
            .map(e -> new CategoryStockRow(
                e.getKey(),
                e.getValue().productCount,
                e.getValue().totalUnits,
                e.getValue().stockValue
            ))
            .toList();
    }

    private static class DailyAccumulator {
        long count = 0;
        BigDecimal revenue = BigDecimal.ZERO;

        void add(BigDecimal amount) {
            count++;
            revenue = revenue.add(amount);
        }
    }

    private static class CategoryAccumulator {
        long productCount = 0;
        long totalUnits = 0;
        BigDecimal stockValue = BigDecimal.ZERO;
    }
}
