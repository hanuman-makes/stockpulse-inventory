package com.inventory.service;

import com.inventory.config.JwtService;
import com.inventory.dto.LoginRequest;
import com.inventory.dto.LoginResponse;
import com.inventory.dto.RegisterRequest;
import com.inventory.entity.TrialClaim;
import com.inventory.entity.User;
import com.inventory.exception.BadRequestException;
import com.inventory.exception.ResourceNotFoundException;
import com.inventory.repository.TrialClaimRepository;
import com.inventory.repository.UserRepository;
import java.time.LocalDateTime;
import java.util.Locale;
import java.util.regex.Pattern;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private static final Pattern FOUR_DIGITS = Pattern.compile("^\\d{4}$");
    private static final Pattern CARD_EXPIRY = Pattern.compile("^(0[1-9]|1[0-2])/\\d{2}$");

    private final UserRepository userRepository;
    private final TrialClaimRepository trialClaimRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    public AuthService(
        UserRepository userRepository,
        TrialClaimRepository trialClaimRepository,
        PasswordEncoder passwordEncoder,
        JwtService jwtService
    ) {
        this.userRepository = userRepository;
        this.trialClaimRepository = trialClaimRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
    }

    @Transactional
    public LoginResponse login(LoginRequest request) {
        User user = userRepository.findByUsername(request.username().trim())
            .filter(User::isActive)
            .orElseThrow(() -> new BadCredentialsException("Invalid username or password"));

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new BadCredentialsException("Invalid username or password");
        }

        ensurePlanTiming(user);
        return buildAuthResponse(user);
    }

    @Transactional
    public User getProfileUser(String username) {
        User user = userRepository.findByUsername(username)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        ensurePlanTiming(user);
        return user;
    }

    @Transactional
    public LoginResponse register(RegisterRequest request) {
        String cleanUsername = request.username().trim();
        if (userRepository.existsByUsernameIgnoreCase(cleanUsername)) {
            throw new BadRequestException("Username already exists: " + cleanUsername);
        }

        String plan = normalizePlan(request.plan());
        String cleanEmail = request.email() != null ? request.email().trim() : "";

        User user = new User(
            cleanUsername,
            request.fullName().trim(),
            passwordEncoder.encode(request.password()),
            "OWNER"
        );
        if (request.shopName() != null && !request.shopName().isBlank()) {
            user.setShopName(request.shopName().trim());
        }
        if (!cleanEmail.isBlank()) {
            user.setEmail(cleanEmail);
        }
        if (request.supplierName() != null && !request.supplierName().isBlank()) {
            user.setSupplierName(request.supplierName().trim());
        }
        if (request.supplierPhone() != null && !request.supplierPhone().isBlank()) {
            user.setSupplierPhone(request.supplierPhone().trim());
        }
        if (request.supplierEmail() != null && !request.supplierEmail().isBlank()) {
            user.setSupplierEmail(request.supplierEmail().trim());
        }

        if ("TRIAL".equals(plan)) {
            if (cleanEmail.isBlank()) {
                throw new BadRequestException("Email address is required to start the 3-day free trial.");
            }
            String last4 = request.cardLast4() != null ? request.cardLast4().trim() : "";
            String expiry = request.cardExpiry() != null ? request.cardExpiry().trim() : "";
            String fingerprint = request.cardFingerprint() != null ? request.cardFingerprint().trim() : "";
            String brand = request.cardBrand() != null && !request.cardBrand().isBlank()
                ? request.cardBrand().trim()
                : "Card";

            if (!FOUR_DIGITS.matcher(last4).matches() || !CARD_EXPIRY.matcher(expiry).matches() || fingerprint.length() < 8) {
                throw new BadRequestException(
                    "Valid card details are required to start your 3-day free trial (Rs 0 today, auto-bills after Day 3; cancel anytime)."
                );
            }

            String emailLower = cleanEmail.toLowerCase(Locale.ROOT);
            if (trialClaimRepository.existsByEmailLower(emailLower)
                || trialClaimRepository.existsByCardFingerprint(fingerprint)) {
                throw new BadRequestException(
                    "A 3-day free trial has already been used by this email or payment card. Please select a Paid Plan to continue."
                );
            }

            LocalDateTime trialEnd = LocalDateTime.now().plusDays(3);
            user.setSubscriptionPlan("TRIAL");
            user.setPlanStatus("TRIAL_ACTIVE");
            user.setTrialEndsAt(trialEnd);
            user.setPlanEndsAt(trialEnd);
            user.setHasUsedTrial(true);
            String chargeAfter = request.trialChargePlan() != null && "MONTHLY".equalsIgnoreCase(request.trialChargePlan().trim())
                ? "MONTHLY"
                : "YEARLY";
            user.setTrialChargePlan(chargeAfter);
            user.setCardBrand(brand);
            user.setCardLast4(last4);

            User saved = userRepository.save(user);
            trialClaimRepository.save(new TrialClaim(emailLower, fingerprint, cleanUsername));
            return buildAuthResponse(saved);
        }

        int durationDays = "MONTHLY".equals(plan) ? 30 : 365;
        user.setSubscriptionPlan(plan);
        user.setPlanStatus("PAID_ACTIVE");
        user.setTrialEndsAt(null);
        user.setPlanEndsAt(LocalDateTime.now().plusDays(durationDays));
        user.setHasUsedTrial(true);
        user.setTrialChargePlan(plan);
        if (request.cardBrand() != null && !request.cardBrand().isBlank()) {
            user.setCardBrand(request.cardBrand().trim());
        }
        if (request.cardLast4() != null && FOUR_DIGITS.matcher(request.cardLast4().trim()).matches()) {
            user.setCardLast4(request.cardLast4().trim());
        }

        User saved = userRepository.save(user);
        return buildAuthResponse(saved);
    }

    @Transactional
    public User cancelTrial(String username) {
        User user = userRepository.findByUsername(username)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        if (!"TRIAL".equalsIgnoreCase(user.getSubscriptionPlan())) {
            throw new BadRequestException("Only active 3-day trial plans can be cancelled via pre-charge cancellation.");
        }
        user.setPlanStatus("CANCELLED");
        return userRepository.save(user);
    }

    @Transactional
    public User upgradePlan(String username, String targetPlan, String cardBrand, String cardLast4) {
        User user = userRepository.findByUsername(username)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        if (targetPlan != null && "TRIAL".equalsIgnoreCase(targetPlan.trim())) {
            throw new BadRequestException(
                "3-day free trial is only available for first-time registrations and cannot be used for renewal or re-subscription."
            );
        }
        String normalized = targetPlan != null && "MONTHLY".equalsIgnoreCase(targetPlan.trim()) ? "MONTHLY" : "YEARLY";
        int durationDays = "MONTHLY".equals(normalized) ? 30 : 365;
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime currentEnd = user.getPlanEndsAt() != null ? user.getPlanEndsAt() : user.getTrialEndsAt();
        LocalDateTime anchor = (currentEnd != null && currentEnd.isAfter(now)) ? currentEnd : now;

        user.setSubscriptionPlan(normalized);
        user.setPlanStatus("PAID_ACTIVE");
        user.setTrialEndsAt(null);
        user.setPlanEndsAt(anchor.plusDays(durationDays));
        user.setHasUsedTrial(true);
        user.setTrialChargePlan(normalized);
        if (cardBrand != null && !cardBrand.isBlank()) {
            user.setCardBrand(cardBrand.trim());
        }
        if (cardLast4 != null && FOUR_DIGITS.matcher(cardLast4.trim()).matches()) {
            user.setCardLast4(cardLast4.trim());
        }
        return userRepository.save(user);
    }

    private void ensurePlanTiming(User user) {
        boolean dirty = false;
        LocalDateTime now = LocalDateTime.now();
        if (user.getPlanEndsAt() == null) {
            if ("TRIAL".equalsIgnoreCase(user.getSubscriptionPlan())) {
                LocalDateTime fallbackTrialEnd = user.getTrialEndsAt() != null
                    ? user.getTrialEndsAt()
                    : (user.getCreatedAt() != null ? user.getCreatedAt().plusDays(3) : now.plusDays(3));
                user.setPlanEndsAt(fallbackTrialEnd);
            } else {
                int days = "MONTHLY".equalsIgnoreCase(user.getSubscriptionPlan()) ? 30 : 365;
                LocalDateTime base = user.getCreatedAt() != null ? user.getCreatedAt() : now;
                user.setPlanEndsAt(base.plusDays(days));
            }
            dirty = true;
        }
        if (!user.isHasUsedTrial()) {
            user.setHasUsedTrial(true);
            dirty = true;
        }
        if (user.getPlanEndsAt() != null
            && !now.isBefore(user.getPlanEndsAt())
            && !"EXPIRED".equalsIgnoreCase(user.getPlanStatus())) {
            user.setPlanStatus("EXPIRED");
            dirty = true;
        }
        if (dirty) {
            userRepository.save(user);
        }
    }

    @Transactional
    public User updateSupplier(String username, String supplierName, String supplierPhone, String supplierEmail) {
        User user = userRepository.findByUsername(username)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        user.setSupplierName(supplierName != null && !supplierName.isBlank() ? supplierName.trim() : null);
        user.setSupplierPhone(supplierPhone != null && !supplierPhone.isBlank() ? supplierPhone.trim() : null);
        user.setSupplierEmail(supplierEmail != null && !supplierEmail.isBlank() ? supplierEmail.trim() : null);
        return userRepository.save(user);
    }

    private LoginResponse buildAuthResponse(User user) {
        String token = jwtService.generateToken(user);
        return new LoginResponse(
            token,
            user.getUsername(),
            user.getFullName(),
            user.getRole(),
            user.getShopName(),
            user.getSubscriptionPlan(),
            user.getPlanStatus(),
            user.getTrialEndsAt(),
            user.getPlanEndsAt(),
            user.isHasUsedTrial(),
            user.getTrialChargePlan(),
            user.getCardBrand(),
            user.getCardLast4(),
            user.getSupplierName(),
            user.getSupplierPhone(),
            user.getSupplierEmail()
        );
    }

    private String normalizePlan(String plan) {
        if (plan == null || plan.isBlank()) {
            return "TRIAL";
        }
        String normalized = plan.trim().toUpperCase(Locale.ROOT);
        return switch (normalized) {
            case "MONTHLY", "YEARLY", "TRIAL" -> normalized;
            default -> "TRIAL";
        };
    }
}
