package com.inventory.dto;

import com.inventory.entity.StockMovement.MovementType;
import java.time.LocalDateTime;

public record StockMovementResponse(
    Long id,
    Long productId,
    String productSku,
    String productName,
    MovementType movementType,
    Integer quantityChange,
    Integer previousQuantity,
    Integer newQuantity,
    String reason,
    String referenceCode,
    String performedBy,
    LocalDateTime createdAt
) {}
