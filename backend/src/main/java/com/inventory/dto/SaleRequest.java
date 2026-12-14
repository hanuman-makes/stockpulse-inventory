package com.inventory.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;

public record SaleRequest(
    @Size(max = 100, message = "Customer name must be at most 100 characters")
    String customerName,

    @Size(max = 25, message = "Customer phone must be at most 25 characters")
    String customerPhone,

    @Size(max = 30, message = "Payment method must be at most 30 characters")
    String paymentMethod,

    @DecimalMin(value = "0.00", message = "Discount cannot be negative")
    BigDecimal discountAmount,

    @DecimalMin(value = "0.00", message = "Tax rate cannot be negative")
    BigDecimal taxPercent,

    @NotEmpty(message = "Sale must include at least one item")
    @Valid
    List<SaleItemRequest> items
) {}
