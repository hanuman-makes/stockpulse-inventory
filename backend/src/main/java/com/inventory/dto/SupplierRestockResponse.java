package com.inventory.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record SupplierRestockResponse(
    String poNumber,
    String supplierName,
    String supplierPhone,
    String supplierEmail,
    String sendVia,
    String createdBy,
    LocalDateTime createdAt,
    BigDecimal subtotal,
    BigDecimal totalAmount,
    List<SupplierRestockLine> items
) {
    public record SupplierRestockLine(
        Long productId,
        String productSku,
        String productName,
        Integer quantity,
        Integer previousQuantity,
        Integer newQuantity,
        BigDecimal unitPrice,
        BigDecimal lineTotal
    ) {}
}
