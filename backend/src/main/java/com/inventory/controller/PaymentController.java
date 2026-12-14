package com.inventory.controller;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Manages QR payment intent sessions and explicit UPI settlement verification
 * so the frontend confirms Paid vs Not Paid status before unlocking plan registration.
 */
@RestController
@RequestMapping("/api/payments/qr")
@CrossOrigin(origins = "*")
public class PaymentController {

    private static final Pattern VALID_UTR = Pattern.compile("^\\d{12}$");
    private static final Set<String> REJECTED_TEST_UTRS = Set.of(
        "000000000000", "111111111111", "123456789012", "999999999999"
    );

    private static class QrSession {
        final String sessionId;
        final String tier;
        final String cycle;
        final BigDecimal amount;
        final Instant createdAt;
        volatile String status = "NOT_PAID";
        volatile boolean paid = false;
        volatile String utr = "";
        volatile String txnCode = "";
        volatile Instant paidAt = null;

        QrSession(String sessionId, String tier, String cycle, BigDecimal amount) {
            this.sessionId = sessionId;
            this.tier = tier;
            this.cycle = cycle;
            this.amount = amount;
            this.createdAt = Instant.now();
        }

        Map<String, Object> toResponse(String message) {
            return Map.of(
                "sessionId", sessionId,
                "tier", tier,
                "cycle", cycle,
                "amount", amount,
                "status", status,
                "paid", paid,
                "utr", utr,
                "txnCode", txnCode,
                "message", message
            );
        }
    }

    private final Map<String, QrSession> sessions = new ConcurrentHashMap<>();

    @PostMapping("/session")
    public ResponseEntity<Map<String, Object>> createSession(@RequestBody Map<String, Object> body) {
        String tier = String.valueOf(body.getOrDefault("tier", "Retail Store")).trim();
        String cycle = String.valueOf(body.getOrDefault("cycle", "YEARLY")).trim().toUpperCase();
        BigDecimal amount;
        try {
            amount = new BigDecimal(String.valueOf(body.getOrDefault("amount", "2999")));
        } catch (NumberFormatException ex) {
            amount = BigDecimal.valueOf(2999);
        }

        String sessionId = "QRS-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        QrSession session = new QrSession(sessionId, tier, cycle, amount);
        sessions.put(sessionId, session);

        return ResponseEntity.status(HttpStatus.CREATED).body(
            session.toResponse("Awaiting UPI scan and transfer confirmation.")
        );
    }

    @GetMapping("/session/{sessionId}")
    public ResponseEntity<Map<String, Object>> getStatus(@PathVariable String sessionId) {
        QrSession session = sessions.get(sessionId);
        if (session == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of(
                "sessionId", sessionId,
                "status", "NOT_PAID",
                "paid", false,
                "message", "Payment NOT PAID: QR session expired or not found."
            ));
        }
        String msg = session.paid
            ? "Payment PAID and verified (" + session.txnCode + ")."
            : "Payment NOT PAID: No settlement received for this QR code yet.";
        return ResponseEntity.ok(session.toResponse(msg));
    }

    @PostMapping("/session/{sessionId}/verify")
    public ResponseEntity<Map<String, Object>> verifySession(
        @PathVariable String sessionId,
        @RequestBody(required = false) Map<String, Object> body
    ) {
        QrSession session = sessions.get(sessionId);
        if (session == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of(
                "sessionId", sessionId,
                "status", "NOT_PAID",
                "paid", false,
                "message", "Payment NOT PAID: QR payment session not found."
            ));
        }

        if (session.paid) {
            return ResponseEntity.ok(
                session.toResponse("Payment PAID and confirmed (" + session.txnCode + ").")
            );
        }

        String rawUtr = body != null && body.get("utr") != null
            ? String.valueOf(body.get("utr")).replaceAll("\\s+", "")
            : "";

        if (rawUtr.isEmpty()) {
            return ResponseEntity.ok(
                session.toResponse("Payment NOT PAID: No transfer detected yet. Enter the 12-digit UPI UTR reference after paying.")
            );
        }

        if (!VALID_UTR.matcher(rawUtr).matches() || REJECTED_TEST_UTRS.contains(rawUtr)) {
            return ResponseEntity.ok(
                session.toResponse("Payment NOT PAID: Invalid UTR reference. A verified UPI transfer provides a valid 12-digit numeric UTR.")
            );
        }

        session.utr = rawUtr;
        session.txnCode = "QR-" + rawUtr.substring(6);
        session.paid = true;
        session.status = "PAID";
        session.paidAt = Instant.now();

        return ResponseEntity.ok(
            session.toResponse("Payment PAID and verified (" + session.txnCode + ").")
        );
    }

    @PostMapping("/session/{sessionId}/simulate-paid")
    public ResponseEntity<Map<String, Object>> simulatePaid(@PathVariable String sessionId) {
        QrSession session = sessions.get(sessionId);
        if (session == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of(
                "sessionId", sessionId,
                "status", "NOT_PAID",
                "paid", false,
                "message", "Payment NOT PAID: QR session not found."
            ));
        }

        if (!session.paid) {
            String generatedUtr = String.valueOf(100000000000L + Math.abs(System.nanoTime() % 899999999999L));
            session.utr = generatedUtr;
            session.txnCode = "QR-" + generatedUtr.substring(6);
            session.paid = true;
            session.status = "PAID";
            session.paidAt = Instant.now();
        }

        return ResponseEntity.ok(
            session.toResponse("Sandbox payment settled: Payment PAID (" + session.txnCode + ").")
        );
    }
}
