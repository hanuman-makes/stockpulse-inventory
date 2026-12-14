# Digital Inventory & Sales Management System (StockPulse)

A full-stack inventory, stock audit, and POS billing application built with **Java 21 + Spring Boot 3.4.5**, **Spring Security (JWT)**, **Spring Data JPA (H2 / PostgreSQL)**, and **HTML / CSS / JavaScript**.

## Project Structure

```text
inventry managment system/
├── frontend/                  # Responsive StockPulse UI (HTML, CSS, Vanilla JS)
│   ├── index.html
│   ├── css/style.css
│   └── js/app.js
├── backend/                   # Spring Boot REST API
│   ├── pom.xml
│   └── src/main/
│       ├── java/com/inventory/
│       │   ├── config/        # SecurityConfig, JwtService, JwtAuthFilter, DataInitializer
│       │   ├── controller/    # Auth, Category, Product, Inventory, Sale, Report, Health
│       │   ├── dto/           # Request & Response records
│       │   ├── entity/        # JPA entities
│       │   ├── exception/     # GlobalExceptionHandler & domain exceptions
│       │   ├── repository/    # Spring Data JPA repositories
│       │   └── service/       # Transactional business logic
│       └── resources/
│           ├── application.properties          # Default H2 file-backed DB (zero setup)
│           └── application-postgres.properties # PostgreSQL profile
├── database/
│   └── schema.sql             # PostgreSQL DDL schema
├── .gitignore
└── README.md
```

## Running Locally

### 1. Backend (Spring Boot on port `8080`)
By default, the backend uses a file-backed **H2** database (`backend/data/inventorydb`) and seeds realistic sample categories, products, stock movements, sample sales, and an admin user automatically on first startup.

- **IntelliJ IDEA:** Open `backend/` as a Maven project and run `InventoryApplication.java`.
- **Command Line (with Maven):**
  ```bash
  cd backend
  mvn spring-boot:run
  ```
- **Using PostgreSQL instead of H2:**
  1. Create a database (e.g. `inventory_db`) and apply `database/schema.sql`.
  2. Run with `--spring.profiles.active=postgres` (configure `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` if needed).

### 2. Frontend
- Open `frontend/index.html` using VS Code **Live Server** (or any static HTTP server, e.g. `npx serve frontend` or `python -m http.server 5500`).
- Sign in with the seeded default admin account:
  - **Username:** `admin`
  - **Password:** `admin123`

## Key API Endpoints

| Area | Endpoints |
| :--- | :--- |
| Health & Auth | `GET /api/health`, `POST /api/auth/login`, `GET /api/auth/me` |
| Categories | `GET /api/categories`, `POST /api/categories`, `PUT /api/categories/{id}`, `DELETE /api/categories/{id}` |
| Products | `GET /api/products`, `GET /api/products/{id}`, `POST /api/products`, `PUT /api/products/{id}`, `DELETE /api/products/{id}` |
| Inventory Audit | `GET /api/inventory/low-stock`, `GET /api/inventory/movements`, `POST /api/inventory/adjust` |
| POS Sales | `GET /api/sales`, `GET /api/sales/{id}`, `POST /api/sales` |
| Reports | `GET /api/reports/summary` |
