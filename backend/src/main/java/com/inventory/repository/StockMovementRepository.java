package com.inventory.repository;

import com.inventory.entity.StockMovement;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface StockMovementRepository extends JpaRepository<StockMovement, Long> {
    List<StockMovement> findTop50ByOrderByCreatedAtDesc();
    List<StockMovement> findByProductIdOrderByCreatedAtDesc(Long productId);
}
