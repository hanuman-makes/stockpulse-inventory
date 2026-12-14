package com.inventory.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.LocalDateTime;

/**
 * Records normalized email and card fingerprints that have claimed a 3-day free trial
 * so the same person cannot claim multiple free trials across accounts.
 */
@Entity
@Table(name = "trial_claims")
public class TrialClaim {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "email_lower", nullable = false, length = 120)
    private String emailLower;

    @Column(name = "card_fingerprint", nullable = false, length = 128)
    private String cardFingerprint;

    @Column(name = "username", nullable = false, length = 50)
    private String username;

    @Column(name = "claimed_at", nullable = false, updatable = false)
    private LocalDateTime claimedAt;

    public TrialClaim() {}

    public TrialClaim(String emailLower, String cardFingerprint, String username) {
        this.emailLower = emailLower;
        this.cardFingerprint = cardFingerprint;
        this.username = username;
    }

    @PrePersist
    protected void onCreate() {
        this.claimedAt = LocalDateTime.now();
    }

    public Long getId() { return id; }
    public String getEmailLower() { return emailLower; }
    public String getCardFingerprint() { return cardFingerprint; }
    public String getUsername() { return username; }
    public LocalDateTime getClaimedAt() { return claimedAt; }
}
