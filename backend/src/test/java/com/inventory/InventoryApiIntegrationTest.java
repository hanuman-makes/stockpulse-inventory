package com.inventory;

import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.inventory.entity.User;
import com.inventory.repository.UserRepository;
import java.time.LocalDateTime;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
class InventoryApiIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserRepository userRepository;

    private String loginAsAdmin() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"admin\",\"password\":\"admin123\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.token").isNotEmpty())
            .andReturn();

        JsonNode json = objectMapper.readTree(result.getResponse().getContentAsString());
        return json.get("token").asText();
    }

    @Test
    void healthEndpointIsPublicAndProtectedEndpointsRequireAuth() throws Exception {
        mockMvc.perform(get("/api/health"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("UP"));

        mockMvc.perform(get("/api/products"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void invalidLoginReturnsUnauthorized() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"admin\",\"password\":\"wrong\"}"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void shopOwnerCanRegisterAndAuthenticate() throws Exception {
        String registerPayload = """
            {
              "username": "sharma_store",
              "fullName": "Akshay Sharma",
              "shopName": "Sharma Electronics",
              "email": "akshay@sharmaelectronics.in",
              "password": "password123",
              "plan": "YEARLY"
            }
            """;

        MvcResult regResult = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(registerPayload))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.token").isNotEmpty())
            .andExpect(jsonPath("$.username").value("sharma_store"))
            .andExpect(jsonPath("$.shopName").value("Sharma Electronics"))
            .andExpect(jsonPath("$.plan").value("YEARLY"))
            .andReturn();

        String regToken = objectMapper.readTree(regResult.getResponse().getContentAsString()).get("token").asText();

        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + regToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.shopName").value("Sharma Electronics"))
            .andExpect(jsonPath("$.plan").value("YEARLY"));

        // Duplicate username should fail with 400 Bad Request
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(registerPayload))
            .andExpect(status().isBadRequest());
    }

    @Test
    void fullInventoryAndPosWorkflowWorksAtomically() throws Exception {
        String token = loginAsAdmin();
        String bearer = "Bearer " + token;

        mockMvc.perform(get("/api/auth/me").header("Authorization", bearer))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.username").value("admin"));

        // 1. Create a category
        MvcResult catResult = mockMvc.perform(post("/api/categories")
                .header("Authorization", bearer)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Office Tech\",\"description\":\"Printers and scanners\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.name").value("Office Tech"))
            .andReturn();
        long categoryId = objectMapper.readTree(catResult.getResponse().getContentAsString()).get("id").asLong();

        // 2. Create a product in that category
        String productPayload = """
            {
              "sku": "TECH-901",
              "name": "Thermal Receipt Printer",
              "categoryId": %d,
              "price": 3200.00,
              "costPrice": 2400.00,
              "quantity": 10,
              "lowStockThreshold": 3,
              "unit": "pcs"
            }
            """.formatted(categoryId);

        MvcResult prodResult = mockMvc.perform(post("/api/products")
                .header("Authorization", bearer)
                .contentType(MediaType.APPLICATION_JSON)
                .content(productPayload))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.sku").value("TECH-901"))
            .andExpect(jsonPath("$.quantity").value(10))
            .andReturn();
        long productId = objectMapper.readTree(prodResult.getResponse().getContentAsString()).get("id").asLong();

        // 3. Category cannot be deleted while it has products
        mockMvc.perform(delete("/api/categories/" + categoryId).header("Authorization", bearer))
            .andExpect(status().isBadRequest());

        // 4. Adjust stock in (+5 -> 15)
        String adjustPayload = """
            {
              "productId": %d,
              "movementType": "STOCK_IN",
              "quantity": 5,
              "reason": "Supplier restock"
            }
            """.formatted(productId);

        mockMvc.perform(post("/api/inventory/adjust")
                .header("Authorization", bearer)
                .contentType(MediaType.APPLICATION_JSON)
                .content(adjustPayload))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.previousQuantity").value(10))
            .andExpect(jsonPath("$.newQuantity").value(15));

        // 5. Reject sale exceeding stock (qty 20 > 15)
        String badSalePayload = """
            {
              "customerName": "Test Buyer",
              "paymentMethod": "UPI",
              "items": [{"productId": %d, "quantity": 20}]
            }
            """.formatted(productId);

        mockMvc.perform(post("/api/sales")
                .header("Authorization", bearer)
                .contentType(MediaType.APPLICATION_JSON)
                .content(badSalePayload))
            .andExpect(status().isBadRequest());

        // 6. Complete valid POS sale (qty 2 -> stock becomes 13)
        String salePayload = """
            {
              "customerName": "Kiran Rao",
              "customerPhone": "9876543210",
              "paymentMethod": "UPI",
              "discountAmount": 200.00,
              "taxPercent": 10.00,
              "items": [{"productId": %d, "quantity": 2}]
            }
            """.formatted(productId);

        mockMvc.perform(post("/api/sales")
                .header("Authorization", bearer)
                .contentType(MediaType.APPLICATION_JSON)
                .content(salePayload))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.subtotal").value(6400.00))
            .andExpect(jsonPath("$.discountAmount").value(200.00))
            .andExpect(jsonPath("$.taxAmount").value(620.00))
            .andExpect(jsonPath("$.totalAmount").value(6820.00))
            .andExpect(jsonPath("$.items", hasSize(1)));

        // Verify deducted stock
        mockMvc.perform(get("/api/products/" + productId).header("Authorization", bearer))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.quantity").value(13));

        // 7. Update product name
        String updatePayload = """
            {
              "sku": "TECH-901",
              "name": "Thermal Receipt Printer Pro",
              "categoryId": %d,
              "price": 3200.00,
              "costPrice": 2400.00,
              "quantity": 13,
              "lowStockThreshold": 3,
              "unit": "pcs"
            }
            """.formatted(categoryId);

        mockMvc.perform(put("/api/products/" + productId)
                .header("Authorization", bearer)
                .contentType(MediaType.APPLICATION_JSON)
                .content(updatePayload))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value("Thermal Receipt Printer Pro"));

        // 8. Check reports summary & movements
        mockMvc.perform(get("/api/reports/summary").header("Authorization", bearer))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalProducts", greaterThanOrEqualTo(9)))
            .andExpect(jsonPath("$.totalTransactions", greaterThanOrEqualTo(3)));

        mockMvc.perform(get("/api/inventory/movements").header("Authorization", bearer))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(greaterThanOrEqualTo(3))));
    }

    @Test
    void qrPaymentVerificationRequiresSettlementOrValidUtr() throws Exception {
        MvcResult createRes = mockMvc.perform(post("/api/payments/qr/session")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"tier\":\"Retail Store\",\"cycle\":\"YEARLY\",\"amount\":2999}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("NOT_PAID"))
            .andExpect(jsonPath("$.paid").value(false))
            .andReturn();

        String sessionId = objectMapper.readTree(createRes.getResponse().getContentAsString())
            .get("sessionId").asText();

        // Clicking verify without paying or entering UTR must return NOT_PAID
        mockMvc.perform(post("/api/payments/qr/session/" + sessionId + "/verify")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.paid").value(false))
            .andExpect(jsonPath("$.status").value("NOT_PAID"));

        // Invalid UTR must return NOT_PAID
        mockMvc.perform(post("/api/payments/qr/session/" + sessionId + "/verify")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"utr\":\"12345\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.paid").value(false))
            .andExpect(jsonPath("$.status").value("NOT_PAID"));

        // Valid 12-digit UTR confirms PAID status
        mockMvc.perform(post("/api/payments/qr/session/" + sessionId + "/verify")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"utr\":\"432819204118\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.paid").value(true))
            .andExpect(jsonPath("$.status").value("PAID"))
            .andExpect(jsonPath("$.txnCode").value("QR-204118"));
    }

    @Test
    void freeTrialRequiresCardPreventsDuplicatesAndSupportsCancellation() throws Exception {
        // 1. Trial registration without card details must fail
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                      "username": "trial_nocard",
                      "fullName": "No Card User",
                      "shopName": "Trial Shop",
                      "email": "trial_nocard@shop.in",
                      "password": "password123",
                      "plan": "TRIAL"
                    }
                    """))
            .andExpect(status().isBadRequest());

        // 2. Trial registration with valid card details succeeds (TRIAL_ACTIVE)
        MvcResult trialRes = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                      "username": "trial_user1",
                      "fullName": "Rohan Patel",
                      "shopName": "Patel Mart",
                      "email": "rohan@patelmart.in",
                      "password": "password123",
                      "plan": "TRIAL",
                      "cardBrand": "visa",
                      "cardLast4": "4242",
                      "cardExpiry": "12/28",
                      "cardFingerprint": "fp_4242_rohan_card_hash_01",
                      "trialChargePlan": "YEARLY"
                    }
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.plan").value("TRIAL"))
            .andExpect(jsonPath("$.planStatus").value("TRIAL_ACTIVE"))
            .andExpect(jsonPath("$.cardLast4").value("4242"))
            .andReturn();

        String trialToken = objectMapper.readTree(trialRes.getResponse().getContentAsString()).get("token").asText();

        // 3. Second free trial attempt with same email OR same card must be blocked
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                      "username": "trial_user2",
                      "fullName": "Rohan Clone",
                      "shopName": "Clone Mart",
                      "email": "different@patelmart.in",
                      "password": "password123",
                      "plan": "TRIAL",
                      "cardBrand": "visa",
                      "cardLast4": "4242",
                      "cardExpiry": "12/28",
                      "cardFingerprint": "fp_4242_rohan_card_hash_01",
                      "trialChargePlan": "MONTHLY"
                    }
                    """))
            .andExpect(status().isBadRequest());

        // 4. User can cancel plan before Day 3 payment is made
        mockMvc.perform(post("/api/auth/cancel-trial")
                .header("Authorization", "Bearer " + trialToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.planStatus").value("CANCELLED"));
    }

    @Test
    void supplierRegistrationAndRestockOrderUpdatesInventoryAndReturnsPurchaseBill() throws Exception {
        MvcResult regRes = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                      "username": "supplier_shop",
                      "fullName": "Neha Verma",
                      "shopName": "Verma Mart",
                      "email": "neha@vermamart.in",
                      "password": "password123",
                      "plan": "YEARLY",
                      "supplierName": "Apex Traders",
                      "supplierPhone": "+91 98111 22334",
                      "supplierEmail": "apex@traders.in"
                    }
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.supplierName").value("Apex Traders"))
            .andExpect(jsonPath("$.supplierEmail").value("apex@traders.in"))
            .andReturn();

        String token = objectMapper.readTree(regRes.getResponse().getContentAsString()).get("token").asText();

        MvcResult prodsRes = mockMvc.perform(get("/api/products").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andReturn();
        JsonNode firstProduct = objectMapper.readTree(prodsRes.getResponse().getContentAsString()).get(0);
        long productId = firstProduct.get("id").asLong();
        int prevQty = firstProduct.get("quantity").asInt();

        mockMvc.perform(post("/api/inventory/restock-order")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                      "supplierName": "Apex Traders",
                      "supplierPhone": "+91 98111 22334",
                      "supplierEmail": "apex@traders.in",
                      "sendVia": "GMAIL",
                      "items": [
                        { "productId": %d, "quantity": 12 }
                      ]
                    }
                    """.formatted(productId)))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.supplierName").value("Apex Traders"))
            .andExpect(jsonPath("$.items[0].quantity").value(12))
            .andExpect(jsonPath("$.items[0].newQuantity").value(prevQty + 12));
    }

    @Test
    void subscriptionRenewalExtendsFromCurrentEndExpiryTransitionsAndTrialBlockedOnRenewal() throws Exception {
        MvcResult regRes = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                      "username": "renew_shop",
                      "fullName": "Kavita Nair",
                      "shopName": "Nair Superstore",
                      "email": "kavita@nairsuperstore.in",
                      "password": "password123",
                      "plan": "MONTHLY"
                    }
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.plan").value("MONTHLY"))
            .andExpect(jsonPath("$.planStatus").value("PAID_ACTIVE"))
            .andExpect(jsonPath("$.hasUsedTrial").value(true))
            .andExpect(jsonPath("$.planEndsAt").isNotEmpty())
            .andReturn();

        String token = objectMapper.readTree(regRes.getResponse().getContentAsString()).get("token").asText();

        // Set current plan to expire in 4 days (inside 1-week window) and verify renewal counts from current end date
        User user = userRepository.findByUsername("renew_shop").orElseThrow();
        LocalDateTime fourDaysLeft = LocalDateTime.now().plusDays(4).withNano(0);
        user.setPlanEndsAt(fourDaysLeft);
        userRepository.save(user);

        // Renewing or re-opting with TRIAL must be rejected
        mockMvc.perform(post("/api/auth/upgrade-plan")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"plan\":\"TRIAL\"}"))
            .andExpect(status().isBadRequest());

        // Renew MONTHLY (+30 days starting from fourDaysLeft -> ~34 days from now)
        mockMvc.perform(post("/api/auth/upgrade-plan")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"plan\":\"MONTHLY\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.plan").value("MONTHLY"))
            .andExpect(jsonPath("$.planStatus").value("PAID_ACTIVE"))
            .andExpect(jsonPath("$.hasUsedTrial").value(true));

        User renewed = userRepository.findByUsername("renew_shop").orElseThrow();
        Assertions.assertEquals(fourDaysLeft.plusDays(30), renewed.getPlanEndsAt().withNano(0));

        // Simulate expired plan -> /api/auth/me must return EXPIRED
        renewed.setPlanEndsAt(LocalDateTime.now().minusSeconds(5));
        userRepository.save(renewed);

        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.planStatus").value("EXPIRED"))
            .andExpect(jsonPath("$.hasUsedTrial").value(true));
    }
}
