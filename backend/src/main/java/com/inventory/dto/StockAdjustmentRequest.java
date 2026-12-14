package com.inventory.dto;

import com.inventory.entity.StockMovement.MovementType;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record StockAdjustmentRequest(
    @NotNull(message = "Product ID is required")
    Long productId,

    @NotNull(message = "Movement type is required")
    MovementType movementType,

    @NotNull(message = "Quantity is required")
    @Min(value = 1, message = "Quantity must be at least 1")
    Integer quantity,

    @Size(max = 255, message = "Reason must be at most 255 characters")
    String reason
) {}
