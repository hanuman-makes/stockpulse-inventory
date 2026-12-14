package com.inventory.service;

import com.inventory.dto.ProductRequest;
import com.inventory.dto.ProductResponse;
import com.inventory.entity.Category;
import com.inventory.entity.Product;
import com.inventory.entity.StockMovement;
import com.inventory.entity.StockMovement.MovementType;
import com.inventory.exception.BadRequestException;
import com.inventory.exception.ResourceNotFoundException;
import com.inventory.repository.ProductRepository;
import com.inventory.repository.StockMovementRepository;
import java.math.BigDecimal;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProductService {

    private final ProductRepository productRepository;
    private final CategoryService categoryService;
    private final StockMovementRepository stockMovementRepository;

    public ProductService(
        ProductRepository productRepository,
        CategoryService categoryService,
        StockMovementRepository stockMovementRepository
    ) {
        this.productRepository = productRepository;
        this.categoryService = categoryService;
        this.stockMovementRepository = stockMovementRepository;
    }

    public List<ProductResponse> getAllProducts(String search, Long categoryId, boolean lowStockOnly) {
        String term = search == null ? "" : search.trim().toLowerCase();
        return productRepository.findByActiveTrueOrderByNameAsc().stream()
            .filter(product -> categoryId == null || product.getCategory().getId().equals(categoryId))
            .filter(product -> !lowStockOnly || product.getQuantity() <= product.getLowStockThreshold())
            .filter(product -> term.isEmpty()
                || product.getName().toLowerCase().contains(term)
                || product.getSku().toLowerCase().contains(term)
                || product.getCategory().getName().toLowerCase().contains(term))
            .map(ProductService::toResponse)
            .toList();
    }

    public ProductResponse getProductById(Long id) {
        return toResponse(findActiveEntityById(id));
    }

    @Transactional
    public ProductResponse createProduct(ProductRequest request, String actor) {
        String sku = request.sku().trim().toUpperCase();
        if (productRepository.existsBySkuIgnoreCase(sku)) {
            throw new BadRequestException("SKU already exists: " + sku);
        }

        Category category = categoryService.findEntityById(request.categoryId());
        Product product = new Product();
        applyFields(product, request, category, sku);
        product.setQuantity(request.quantity());
        Product saved = productRepository.save(product);

        if (saved.getQuantity() > 0) {
            recordInitialStock(saved, actor);
        }
        return toResponse(saved);
    }

    @Transactional
    public ProductResponse updateProduct(Long id, ProductRequest request) {
        Product product = findActiveEntityById(id);
        String sku = request.sku().trim().toUpperCase();
        productRepository.findBySkuIgnoreCase(sku)
            .filter(existing -> !existing.getId().equals(id))
            .ifPresent(existing -> {
                throw new BadRequestException("SKU already exists: " + sku);
            });

        Category category = categoryService.findEntityById(request.categoryId());
        applyFields(product, request, category, sku);
        return toResponse(productRepository.save(product));
    }

    @Transactional
    public void deleteProduct(Long id) {
        Product product = findActiveEntityById(id);
        product.setActive(false);
        productRepository.save(product);
    }

    public Product findActiveEntityById(Long id) {
        return productRepository.findById(id)
            .filter(Product::isActive)
            .orElseThrow(() -> new ResourceNotFoundException("Product not found with id: " + id));
    }

    public static ProductResponse toResponse(Product product) {
        boolean lowStock = product.getQuantity() <= product.getLowStockThreshold();
        return new ProductResponse(
            product.getId(),
            product.getSku(),
            product.getName(),
            product.getCategory().getId(),
            product.getCategory().getName(),
            product.getPrice(),
            product.getCostPrice(),
            product.getQuantity(),
            product.getLowStockThreshold(),
            product.getUnit(),
            lowStock,
            product.getUpdatedAt()
        );
    }

    private void applyFields(Product product, ProductRequest request, Category category, String sku) {
        product.setSku(sku);
        product.setName(request.name().trim());
        product.setCategory(category);
        product.setPrice(request.price());
        product.setCostPrice(request.costPrice() != null ? request.costPrice() : BigDecimal.ZERO);
        product.setLowStockThreshold(request.lowStockThreshold());
        product.setUnit(request.unit() != null && !request.unit().isBlank() ? request.unit().trim() : "pcs");
    }

    private void recordInitialStock(Product product, String actor) {
        StockMovement movement = new StockMovement();
        movement.setProduct(product);
        movement.setMovementType(MovementType.STOCK_IN);
        movement.setQuantityChange(product.getQuantity());
        movement.setPreviousQuantity(0);
        movement.setNewQuantity(product.getQuantity());
        movement.setReason("Opening stock");
        movement.setReferenceCode("INIT");
        movement.setPerformedBy(actor);
        stockMovementRepository.save(movement);
    }
}
