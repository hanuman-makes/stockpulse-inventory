package com.inventory.controller;

import com.inventory.dto.LoginRequest;
import com.inventory.dto.LoginResponse;
import com.inventory.dto.RegisterRequest;
import com.inventory.entity.User;
import com.inventory.exception.ResourceNotFoundException;
import com.inventory.repository.UserRepository;
import com.inventory.service.AuthService;
import jakarta.validation.Valid;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Handles shop owner registration, JWT login, trial cancellation, upgrades, and user profile lookup.
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final UserRepository userRepository;

    public AuthController(AuthService authService, UserRepository userRepository) {
        this.authService = authService;
        this.userRepository = userRepository;
    }

    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest request) {
        return authService.login(request);
    }

    @PostMapping("/register")
    public ResponseEntity<LoginResponse> register(@Valid @RequestBody RegisterRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(authService.register(request));
    }

    @GetMapping("/me")
    public Map<String, Object> me(Authentication authentication) {
        User user = authService.getProfileUser(authentication.getName());
        return toProfileMap(user);
    }

    @PostMapping("/cancel-trial")
    public Map<String, Object> cancelTrial(Authentication authentication) {
        User updated = authService.cancelTrial(authentication.getName());
        Map<String, Object> res = toProfileMap(updated);
        res.put("message", "Plan cancelled before Day 3 payment. No automatic charge will be made.");
        return res;
    }

    @PostMapping("/upgrade-plan")
    public Map<String, Object> upgradePlan(
        Authentication authentication,
        @RequestBody(required = false) Map<String, String> body
    ) {
        String plan = body != null ? body.getOrDefault("plan", "YEARLY") : "YEARLY";
        String brand = body != null ? body.get("cardBrand") : null;
        String last4 = body != null ? body.get("cardLast4") : null;
        User updated = authService.upgradePlan(authentication.getName(), plan, brand, last4);
        Map<String, Object> res = toProfileMap(updated);
        res.put("message", "Upgraded to " + updated.getSubscriptionPlan() + " plan. Full analytics unlocked.");
        return res;
    }

    @PutMapping("/supplier")
    public Map<String, Object> updateSupplier(
        Authentication authentication,
        @RequestBody(required = false) Map<String, String> body
    ) {
        String name = body != null ? body.get("supplierName") : null;
        String phone = body != null ? body.get("supplierPhone") : null;
        String email = body != null ? body.get("supplierEmail") : null;
        User updated = authService.updateSupplier(authentication.getName(), name, phone, email);
        Map<String, Object> res = toProfileMap(updated);
        res.put("message", "Supplier contact updated.");
        return res;
    }

    private Map<String, Object> toProfileMap(User user) {
        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("username", user.getUsername());
        profile.put("fullName", user.getFullName());
        profile.put("role", user.getRole());
        profile.put("shopName", user.getShopName());
        profile.put("plan", user.getSubscriptionPlan());
        profile.put("planStatus", user.getPlanStatus());
        profile.put("trialEndsAt", user.getTrialEndsAt());
        profile.put("planEndsAt", user.getPlanEndsAt());
        profile.put("hasUsedTrial", user.isHasUsedTrial());
        profile.put("trialChargePlan", user.getTrialChargePlan());
        profile.put("cardBrand", user.getCardBrand());
        profile.put("cardLast4", user.getCardLast4());
        profile.put("supplierName", user.getSupplierName());
        profile.put("supplierPhone", user.getSupplierPhone());
        profile.put("supplierEmail", user.getSupplierEmail());
        return profile;
    }
}
