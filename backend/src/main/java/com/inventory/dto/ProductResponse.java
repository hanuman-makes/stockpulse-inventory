package com.inventory.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record ProductResponse(
    Long id,
    String sku,
    String name,
    Long categoryId,
    String categoryName,
    BigDecimal price,
    BigDecimal costPrice,
    Integer quantity,
    Integer lowStockThreshold,
    String unit,
    boolean lowStock,
    LocalDateTime updatedAt
) {}
