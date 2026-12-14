package com.inventory.repository;

import com.inventory.entity.TrialClaim;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TrialClaimRepository extends JpaRepository<TrialClaim, Long> {
    boolean existsByEmailLower(String emailLower);
    boolean existsByCardFingerprint(String cardFingerprint);
}
