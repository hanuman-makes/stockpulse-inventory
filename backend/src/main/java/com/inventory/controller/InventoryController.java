package com.inventory.controller;

import com.inventory.dto.ProductResponse;
import com.inventory.dto.StockAdjustmentRequest;
import com.inventory.dto.StockMovementResponse;
import com.inventory.dto.SupplierRestockRequest;
import com.inventory.dto.SupplierRestockResponse;
import com.inventory.service.InventoryService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST endpoints for low-stock alerts, stock adjustments, and movement audit logs.
 */
@RestController
@RequestMapping("/api/inventory")
public class InventoryController {

    private final InventoryService inventoryService;

    public InventoryController(InventoryService inventoryService) {
        this.inventoryService = inventoryService;
    }

    @GetMapping("/low-stock")
    public List<ProductResponse> getLowStockAlerts() {
        return inventoryService.getLowStockAlerts();
    }

    @GetMapping("/movements")
    public List<StockMovementResponse> getRecentMovements() {
        return inventoryService.getRecentMovements();
    }

    @PostMapping("/adjust")
    public ResponseEntity<StockMovementResponse> adjustStock(
        @Valid @RequestBody StockAdjustmentRequest request,
        Authentication authentication
    ) {
        String actor = authentication != null ? authentication.getName() : "system";
        return ResponseEntity.status(HttpStatus.CREATED).body(inventoryService.adjustStock(request, actor));
    }

    @PostMapping("/restock-order")
    public ResponseEntity<SupplierRestockResponse> placeSupplierRestockOrder(
        @Valid @RequestBody SupplierRestockRequest request,
        Authentication authentication
    ) {
        String actor = authentication != null ? authentication.getName() : "system";
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(inventoryService.placeSupplierRestockOrder(request, actor));
    }
}
