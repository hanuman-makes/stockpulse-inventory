package com.inventory.service;

import com.inventory.dto.ProductResponse;
import com.inventory.dto.StockAdjustmentRequest;
import com.inventory.dto.StockMovementResponse;
import com.inventory.dto.SupplierRestockRequest;
import com.inventory.dto.SupplierRestockResponse;
import com.inventory.dto.SupplierRestockResponse.SupplierRestockLine;
import com.inventory.entity.Product;
import com.inventory.entity.StockMovement;
import com.inventory.entity.StockMovement.MovementType;
import com.inventory.exception.InsufficientStockException;
import com.inventory.repository.ProductRepository;
import com.inventory.repository.StockMovementRepository;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class InventoryService {

    private final ProductRepository productRepository;
    private final ProductService productService;
    private final StockMovementRepository stockMovementRepository;

    public InventoryService(
        ProductRepository productRepository,
        ProductService productService,
        StockMovementRepository stockMovementRepository
    ) {
        this.productRepository = productRepository;
        this.productService = productService;
        this.stockMovementRepository = stockMovementRepository;
    }

    public List<ProductResponse> getLowStockAlerts() {
        return productRepository.findLowStockProducts().stream()
            .map(ProductService::toResponse)
            .toList();
    }

    public List<StockMovementResponse> getRecentMovements() {
        return stockMovementRepository.findTop50ByOrderByCreatedAtDesc().stream()
            .map(this::toMovementResponse)
            .toList();
    }

    @Transactional
    public StockMovementResponse adjustStock(StockAdjustmentRequest request, String actor) {
        Product product = productService.findActiveEntityById(request.productId());
        int previousQty = product.getQuantity();
        int newQty;
        int change;

        switch (request.movementType()) {
            case STOCK_IN -> {
                change = request.quantity();
                newQty = previousQty + change;
            }
            case STOCK_OUT -> {
                if (previousQty < request.quantity()) {
                    throw new InsufficientStockException(
                        "Insufficient stock for " + product.getName() + ". Available: " + previousQty
                    );
                }
                change = -request.quantity();
                newQty = previousQty + change;
            }
            case ADJUSTMENT -> {
                newQty = request.quantity();
                change = newQty - previousQty;
            }
            default -> throw new IllegalArgumentException("Unsupported movement type");
        }

        product.setQuantity(newQty);
        productRepository.save(product);

        StockMovement movement = new StockMovement();
        movement.setProduct(product);
        movement.setMovementType(request.movementType());
        movement.setQuantityChange(change);
        movement.setPreviousQuantity(previousQty);
        movement.setNewQuantity(newQty);
        movement.setReason(
            request.reason() != null && !request.reason().isBlank()
                ? request.reason().trim()
                : defaultReason(request.movementType())
        );
        movement.setReferenceCode("MANUAL");
        movement.setPerformedBy(actor);

        return toMovementResponse(stockMovementRepository.save(movement));
    }

    @Transactional
    public SupplierRestockResponse placeSupplierRestockOrder(SupplierRestockRequest request, String actor) {
        LocalDateTime now = LocalDateTime.now();
        String poNumber = "PO-" + now.format(DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss"));
        String supplierName = request.supplierName() != null && !request.supplierName().isBlank()
            ? request.supplierName().trim()
            : "Primary Supplier";
        String supplierPhone = request.supplierPhone() != null ? request.supplierPhone().trim() : "";
        String supplierEmail = request.supplierEmail() != null ? request.supplierEmail().trim() : "";
        String sendVia = request.sendVia() != null && !request.sendVia().isBlank()
            ? request.sendVia().trim().toUpperCase()
            : "DIRECT";

        List<SupplierRestockLine> lines = new ArrayList<>();
        BigDecimal total = BigDecimal.ZERO;

        for (SupplierRestockRequest.SupplierRestockItemRequest itemReq : request.items()) {
            Product product = productService.findActiveEntityById(itemReq.productId());
            int prevQty = product.getQuantity();
            int addQty = itemReq.quantity();
            int newQty = prevQty + addQty;

            product.setQuantity(newQty);
            productRepository.save(product);

            StockMovement movement = new StockMovement();
            movement.setProduct(product);
            movement.setMovementType(MovementType.STOCK_IN);
            movement.setQuantityChange(addQty);
            movement.setPreviousQuantity(prevQty);
            movement.setNewQuantity(newQty);
            movement.setReason("Supplier resupply (" + sendVia + "): " + supplierName);
            movement.setReferenceCode(poNumber);
            movement.setPerformedBy(actor);
            stockMovementRepository.save(movement);

            BigDecimal unitCost = product.getCostPrice() != null ? product.getCostPrice() : product.getPrice();
            BigDecimal lineTotal = unitCost.multiply(BigDecimal.valueOf(addQty));
            total = total.add(lineTotal);

            lines.add(new SupplierRestockLine(
                product.getId(),
                product.getSku(),
                product.getName(),
                addQty,
                prevQty,
                newQty,
                unitCost,
                lineTotal
            ));
        }

        return new SupplierRestockResponse(
            poNumber,
            supplierName,
            supplierPhone,
            supplierEmail,
            sendVia,
            actor,
            now,
            total,
            total,
            lines
        );
    }

    private String defaultReason(MovementType type) {
        return switch (type) {
            case STOCK_IN -> "Manual stock restock";
            case STOCK_OUT -> "Manual stock removal";
            case ADJUSTMENT -> "Physical stock count reconciliation";
        };
    }

    private StockMovementResponse toMovementResponse(StockMovement movement) {
        return new StockMovementResponse(
            movement.getId(),
            movement.getProduct().getId(),
            movement.getProduct().getSku(),
            movement.getProduct().getName(),
            movement.getMovementType(),
            movement.getQuantityChange(),
            movement.getPreviousQuantity(),
            movement.getNewQuantity(),
            movement.getReason(),
            movement.getReferenceCode(),
            movement.getPerformedBy(),
            movement.getCreatedAt()
        );
    }
}
