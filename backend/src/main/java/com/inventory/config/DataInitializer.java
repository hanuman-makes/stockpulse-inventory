package com.inventory.config;

import com.inventory.entity.Category;
import com.inventory.entity.Product;
import com.inventory.entity.Sale;
import com.inventory.entity.SaleItem;
import com.inventory.entity.StockMovement;
import com.inventory.entity.StockMovement.MovementType;
import com.inventory.entity.User;
import com.inventory.repository.CategoryRepository;
import com.inventory.repository.ProductRepository;
import com.inventory.repository.SaleRepository;
import com.inventory.repository.StockMovementRepository;
import com.inventory.repository.UserRepository;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Seeds a default admin user and realistic sample data when the database is empty.
 */
@Component
public class DataInitializer implements CommandLineRunner {

    private final UserRepository userRepository;
    private final CategoryRepository categoryRepository;
    private final ProductRepository productRepository;
    private final StockMovementRepository stockMovementRepository;
    private final SaleRepository saleRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${app.admin.username:admin}")
    private String adminUsername = "admin";

    @Value("${app.admin.password:admin123}")
    private String adminPassword = "admin123";

    public DataInitializer(
        UserRepository userRepository,
        CategoryRepository categoryRepository,
        ProductRepository productRepository,
        StockMovementRepository stockMovementRepository,
        SaleRepository saleRepository,
        PasswordEncoder passwordEncoder
    ) {
        this.userRepository = userRepository;
        this.categoryRepository = categoryRepository;
        this.productRepository = productRepository;
        this.stockMovementRepository = stockMovementRepository;
        this.saleRepository = saleRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    @Transactional
    public void run(String... args) {
        if (userRepository.count() == 0) {
            User admin = new User(
                adminUsername,
                "Store Administrator",
                passwordEncoder.encode(adminPassword),
                "ADMIN"
            );
            admin.setSubscriptionPlan("YEARLY");
            admin.setPlanStatus("PAID_ACTIVE");
            admin.setPlanEndsAt(LocalDateTime.now().plusDays(365));
            admin.setHasUsedTrial(true);
            admin.setSupplierName("Metro Wholesale Distributors");
            admin.setSupplierPhone("+91 98200 11223");
            admin.setSupplierEmail("orders@metrowholesale.in");
            userRepository.save(admin);
        } else {
            userRepository.findByUsername("admin").ifPresent(admin -> {
                boolean changed = false;
                if ("TRIAL".equals(admin.getSubscriptionPlan())) {
                    admin.setSubscriptionPlan("YEARLY");
                    admin.setPlanStatus("PAID_ACTIVE");
                    changed = true;
                }
                if (admin.getPlanEndsAt() == null) {
                    admin.setPlanEndsAt(LocalDateTime.now().plusDays(365));
                    admin.setHasUsedTrial(true);
                    changed = true;
                }
                if (admin.getSupplierName() == null || admin.getSupplierName().isBlank()) {
                    admin.setSupplierName("Metro Wholesale Distributors");
                    admin.setSupplierPhone("+91 98200 11223");
                    admin.setSupplierEmail("orders@metrowholesale.in");
                    changed = true;
                }
                if (changed) {
                    userRepository.save(admin);
                }
            });
        }

        if (categoryRepository.count() > 0) {
            return;
        }

        Category stationery = categoryRepository.save(new Category("Stationery", "Notebooks, pens, and office supplies"));
        Category electronics = categoryRepository.save(new Category("Electronics", "Chargers, cables, and accessories"));
        Category groceries = categoryRepository.save(new Category("Groceries", "Packaged staples and snacks"));
        Category beverages = categoryRepository.save(new Category("Beverages", "Bottled drinks, tea, and coffee"));

        Product p1 = saveProduct("STN-101", "A4 Spiral Notebook", stationery, "65.00", "40.00", 85, 15, "pcs");
        Product p2 = saveProduct("STN-102", "Gel Pen Pack (10s)", stationery, "120.00", "80.00", 8, 12, "box");
        Product p3 = saveProduct("ELC-201", "USB-C Fast Cable 1.5m", electronics, "299.00", "170.00", 34, 10, "pcs");
        Product p4 = saveProduct("ELC-202", "Wireless Mouse M2", electronics, "649.00", "410.00", 6, 8, "pcs");
        Product p5 = saveProduct("GRC-301", "Organic Basmati Rice 1kg", groceries, "145.00", "105.00", 42, 10, "bag");
        Product p6 = saveProduct("GRC-302", "Roasted Almonds 250g", groceries, "280.00", "205.00", 9, 10, "pack");
        Product p7 = saveProduct("BEV-401", "Cold Brew Coffee 250ml", beverages, "95.00", "55.00", 60, 15, "btl");
        Product p8 = saveProduct("BEV-402", "Green Tea Box (25 bags)", beverages, "160.00", "105.00", 24, 8, "box");

        for (Product product : List.of(p1, p2, p3, p4, p5, p6, p7, p8)) {
            StockMovement init = new StockMovement();
            init.setProduct(product);
            init.setMovementType(MovementType.STOCK_IN);
            init.setQuantityChange(product.getQuantity());
            init.setPreviousQuantity(0);
            init.setNewQuantity(product.getQuantity());
            init.setReason("Initial catalog seed");
            init.setReferenceCode("SEED");
            init.setPerformedBy("admin");
            stockMovementRepository.save(init);
        }

        seedSampleSale("INV-SAMPLE-0001", "Ananya Sharma", "UPI", LocalDateTime.now().minusDays(2), p1, 4, p3, 1);
        seedSampleSale("INV-SAMPLE-0002", "Rahul Verma", "CASH", LocalDateTime.now().minusHours(5), p5, 2, p7, 3);
    }

    private Product saveProduct(
        String sku,
        String name,
        Category category,
        String price,
        String costPrice,
        int qty,
        int threshold,
        String unit
    ) {
        Product product = new Product();
        product.setSku(sku);
        product.setName(name);
        product.setCategory(category);
        product.setPrice(new BigDecimal(price));
        product.setCostPrice(new BigDecimal(costPrice));
        product.setQuantity(qty);
        product.setLowStockThreshold(threshold);
        product.setUnit(unit);
        return productRepository.save(product);
    }

    private void seedSampleSale(
        String invoiceNumber,
        String customer,
        String paymentMethod,
        LocalDateTime createdAt,
        Product first,
        int firstQty,
        Product second,
        int secondQty
    ) {
        Sale sale = new Sale();
        sale.setInvoiceNumber(invoiceNumber);
        sale.setCustomerName(customer);
        sale.setCustomerPhone("");
        sale.setPaymentMethod(paymentMethod);
        sale.setCreatedBy("admin");
        sale.setCreatedAt(createdAt);

        BigDecimal line1 = first.getPrice().multiply(BigDecimal.valueOf(firstQty));
        BigDecimal line2 = second.getPrice().multiply(BigDecimal.valueOf(secondQty));
        BigDecimal total = line1.add(line2);

        SaleItem item1 = new SaleItem();
        item1.setProduct(first);
        item1.setProductName(first.getName());
        item1.setQuantity(firstQty);
        item1.setUnitPrice(first.getPrice());
        item1.setLineTotal(line1);
        sale.addItem(item1);

        SaleItem item2 = new SaleItem();
        item2.setProduct(second);
        item2.setProductName(second.getName());
        item2.setQuantity(secondQty);
        item2.setUnitPrice(second.getPrice());
        item2.setLineTotal(line2);
        sale.addItem(item2);

        sale.setSubtotal(total);
        sale.setDiscountAmount(BigDecimal.ZERO);
        sale.setTaxAmount(BigDecimal.ZERO);
        sale.setTotalAmount(total);
        saleRepository.save(sale);
    }
}
