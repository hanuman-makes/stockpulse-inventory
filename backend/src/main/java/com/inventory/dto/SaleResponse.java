package com.inventory.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record SaleResponse(
    Long id,
    String invoiceNumber,
    String customerName,
    String customerPhone,
    String paymentMethod,
    BigDecimal subtotal,
    BigDecimal discountAmount,
    BigDecimal taxAmount,
    BigDecimal totalAmount,
    String createdBy,
    LocalDateTime createdAt,
    List<SaleItemResponse> items
) {}
