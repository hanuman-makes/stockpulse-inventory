package com.inventory.dto;

import java.time.LocalDateTime;

public record LoginResponse(
    String token,
    String username,
    String fullName,
    String role,
    String shopName,
    String plan,
    String planStatus,
    LocalDateTime trialEndsAt,
    LocalDateTime planEndsAt,
    boolean hasUsedTrial,
    String trialChargePlan,
    String cardBrand,
    String cardLast4,
    String supplierName,
    String supplierPhone,
    String supplierEmail
) {}
