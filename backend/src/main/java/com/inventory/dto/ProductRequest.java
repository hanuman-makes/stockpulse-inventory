package com.inventory.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record ProductRequest(
    @NotBlank(message = "SKU is required")
    @Size(max = 40, message = "SKU must be at most 40 characters")
    String sku,

    @NotBlank(message = "Product name is required")
    @Size(max = 120, message = "Product name must be at most 120 characters")
    String name,

    @NotNull(message = "Category ID is required")
    Long categoryId,

    @NotNull(message = "Price is required")
    @DecimalMin(value = "0.01", message = "Price must be greater than 0")
    BigDecimal price,

    @DecimalMin(value = "0.00", message = "Cost price cannot be negative")
    BigDecimal costPrice,

    @NotNull(message = "Quantity is required")
    @Min(value = 0, message = "Quantity cannot be negative")
    Integer quantity,

    @NotNull(message = "Low stock threshold is required")
    @Min(value = 0, message = "Low stock threshold cannot be negative")
    Integer lowStockThreshold,

    @Size(max = 30, message = "Unit must be at most 30 characters")
    String unit
) {}
