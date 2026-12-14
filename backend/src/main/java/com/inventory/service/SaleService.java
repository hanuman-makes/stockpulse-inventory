package com.inventory.service;

import com.inventory.dto.SaleItemRequest;
import com.inventory.dto.SaleItemResponse;
import com.inventory.dto.SaleRequest;
import com.inventory.dto.SaleResponse;
import com.inventory.entity.Product;
import com.inventory.entity.Sale;
import com.inventory.entity.SaleItem;
import com.inventory.entity.StockMovement;
import com.inventory.entity.StockMovement.MovementType;
import com.inventory.exception.BadRequestException;
import com.inventory.exception.InsufficientStockException;
import com.inventory.exception.ResourceNotFoundException;
import com.inventory.repository.ProductRepository;
import com.inventory.repository.SaleRepository;
import com.inventory.repository.StockMovementRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SaleService {

    private static final DateTimeFormatter INVOICE_DATE = DateTimeFormatter.ofPattern("yyyyMMdd");

    private final SaleRepository saleRepository;
    private final ProductRepository productRepository;
    private final ProductService productService;
    private final StockMovementRepository stockMovementRepository;

    public SaleService(
        SaleRepository saleRepository,
        ProductRepository productRepository,
        ProductService productService,
        StockMovementRepository stockMovementRepository
    ) {
        this.saleRepository = saleRepository;
        this.productRepository = productRepository;
        this.productService = productService;
        this.stockMovementRepository = stockMovementRepository;
    }

    public List<SaleResponse> getAllSales(LocalDate fromDate, LocalDate toDate) {
        List<Sale> sales;
        if (fromDate != null && toDate != null) {
            LocalDateTime start = fromDate.atStartOfDay();
            LocalDateTime end = toDate.plusDays(1).atStartOfDay().minusNanos(1);
            sales = saleRepository.findByCreatedAtBetweenOrderByCreatedAtDesc(start, end);
        } else {
            sales = saleRepository.findAllByOrderByCreatedAtDesc();
        }
        return sales.stream().map(this::toResponse).toList();
    }

    public SaleResponse getSaleById(Long id) {
        Sale sale = saleRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Sale transaction not found with id: " + id));
        return toResponse(sale);
    }

    /**
     * Atomically creates an invoice, deducts product stock, and logs STOCK_OUT audit entries.
     */
    @Transactional
    public SaleResponse createSale(SaleRequest request, String actor) {
        Map<Long, Integer> aggregatedQty = mergeCartQuantities(request.items());

        Sale sale = new Sale();
        sale.setInvoiceNumber(nextInvoiceNumber());
        sale.setCustomerName(
            request.customerName() != null && !request.customerName().isBlank()
                ? request.customerName().trim()
                : "Walk-in Customer"
        );
        sale.setCustomerPhone(request.customerPhone() != null ? request.customerPhone().trim() : "");
        sale.setPaymentMethod(
            request.paymentMethod() != null && !request.paymentMethod().isBlank()
                ? request.paymentMethod().trim().toUpperCase()
                : "CASH"
        );
        sale.setCreatedBy(actor);

        BigDecimal subtotal = BigDecimal.ZERO;

        for (Map.Entry<Long, Integer> entry : aggregatedQty.entrySet()) {
            Product product = productService.findActiveEntityById(entry.getKey());
            int qty = entry.getValue();

            if (product.getQuantity() < qty) {
                throw new InsufficientStockException(
                    "Insufficient stock for " + product.getName() + " (available: " + product.getQuantity() + ")"
                );
            }

            BigDecimal lineTotal = product.getPrice().multiply(BigDecimal.valueOf(qty));
            subtotal = subtotal.add(lineTotal);

            SaleItem item = new SaleItem();
            item.setProduct(product);
            item.setProductName(product.getName());
            item.setQuantity(qty);
            item.setUnitPrice(product.getPrice());
            item.setLineTotal(lineTotal);
            sale.addItem(item);

            int previousQty = product.getQuantity();
            int newQty = previousQty - qty;
            product.setQuantity(newQty);
            productRepository.save(product);

            StockMovement movement = new StockMovement();
            movement.setProduct(product);
            movement.setMovementType(MovementType.STOCK_OUT);
            movement.setQuantityChange(-qty);
            movement.setPreviousQuantity(previousQty);
            movement.setNewQuantity(newQty);
            movement.setReason("POS Sale");
            movement.setReferenceCode(sale.getInvoiceNumber());
            movement.setPerformedBy(actor);
            stockMovementRepository.save(movement);
        }

        BigDecimal discount = request.discountAmount() != null ? request.discountAmount() : BigDecimal.ZERO;
        if (discount.compareTo(subtotal) > 0) {
            throw new BadRequestException("Discount cannot exceed subtotal");
        }

        BigDecimal taxableAmount = subtotal.subtract(discount);
        BigDecimal taxPercent = request.taxPercent() != null ? request.taxPercent() : BigDecimal.ZERO;
        BigDecimal taxAmount = taxableAmount
            .multiply(taxPercent)
            .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);

        sale.setSubtotal(subtotal);
        sale.setDiscountAmount(discount);
        sale.setTaxAmount(taxAmount);
        sale.setTotalAmount(taxableAmount.add(taxAmount));

        return toResponse(saleRepository.save(sale));
    }

    private Map<Long, Integer> mergeCartQuantities(List<SaleItemRequest> items) {
        Map<Long, Integer> merged = new LinkedHashMap<>();
        for (SaleItemRequest item : items) {
            merged.merge(item.productId(), item.quantity(), Integer::sum);
        }
        return merged;
    }

    private String nextInvoiceNumber() {
        String prefix = "INV-" + LocalDate.now().format(INVOICE_DATE) + "-";
        long sequence = saleRepository.countByInvoiceNumberStartingWith(prefix) + 1;
        return prefix + String.format("%04d", sequence);
    }

    private SaleResponse toResponse(Sale sale) {
        List<SaleItemResponse> itemResponses = sale.getItems().stream()
            .map(item -> new SaleItemResponse(
                item.getProduct().getId(),
                item.getProductName(),
                item.getQuantity(),
                item.getUnitPrice(),
                item.getLineTotal()
            ))
            .toList();

        return new SaleResponse(
            sale.getId(),
            sale.getInvoiceNumber(),
            sale.getCustomerName(),
            sale.getCustomerPhone(),
            sale.getPaymentMethod(),
            sale.getSubtotal(),
            sale.getDiscountAmount(),
            sale.getTaxAmount(),
            sale.getTotalAmount(),
            sale.getCreatedBy(),
            sale.getCreatedAt(),
            itemResponses
        );
    }
}
