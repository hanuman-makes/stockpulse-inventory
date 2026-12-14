package com.inventory.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RegisterRequest(
    @NotBlank(message = "Username is required")
    @Size(min = 3, max = 50, message = "Username must be between 3 and 50 characters")
    String username,

    @NotBlank(message = "Full name is required")
    @Size(max = 100, message = "Full name must be at most 100 characters")
    String fullName,

    @Size(max = 120, message = "Shop name must be at most 120 characters")
    String shopName,

    @Email(message = "Please enter a valid email address")
    @Size(max = 120, message = "Email must be at most 120 characters")
    String email,

    @NotBlank(message = "Password is required")
    @Size(min = 6, max = 100, message = "Password must be at least 6 characters")
    String password,

    @Size(max = 30, message = "Plan must be at most 30 characters")
    String plan,

    @Size(max = 30)
    String cardBrand,

    @Size(max = 4)
    String cardLast4,

    @Size(max = 10)
    String cardExpiry,

    @Size(max = 128)
    String cardFingerprint,

    @Size(max = 20)
    String trialChargePlan,

    @Size(max = 120)
    String supplierName,

    @Size(max = 30)
    String supplierPhone,

    @Email(message = "Please enter a valid supplier email address")
    @Size(max = 120)
    String supplierEmail
) {}
