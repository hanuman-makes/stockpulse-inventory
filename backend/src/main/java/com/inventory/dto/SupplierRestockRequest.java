package com.inventory.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

public record SupplierRestockRequest(
    @Size(max = 120)
    String supplierName,

    @Size(max = 30)
    String supplierPhone,

    @Size(max = 120)
    String supplierEmail,

    @Size(max = 30)
    String sendVia,

    @NotEmpty(message = "Select at least one low-stock item to reorder")
    List<@Valid SupplierRestockItemRequest> items
) {
    public record SupplierRestockItemRequest(
        @NotNull(message = "Product ID is required")
        Long productId,

        @NotNull(message = "Quantity is required")
        @Min(value = 1, message = "Restock quantity must be at least 1")
        Integer quantity
    ) {}
}
