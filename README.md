# 💊 MediCare — Full-Stack E-Commerce Online Pharmacy Application

> **BCA Final-Year Capstone Project**  
> **Tech Stack:** HTML5, CSS3, Vanilla JavaScript (ES6+), Node.js, Express.js, SQLite (`node:sqlite`, with optional `better-sqlite3` support), Chart.js, Jest, Supertest.  
> **Target Environment:** Windows 10/11, PowerShell, Node.js 22.13+.

---

**Educational demo only.** This is not a live pharmacy, medical advice system, or production-ready healthcare service. Use only fictional data. The database and uploaded prescriptions are intentionally excluded from version control; the seed script creates a fresh demo database. Never upload real prescriptions, personal data, or credentials.

---

## 📋 Table of Contents
1. [Project Overview](#-project-overview)
2. [Key Features by Phase](#-key-features-by-phase)
3. [System Architecture](#-system-architecture)
4. [Database Design & Schema](#-database-design--schema)
5. [REST API Documentation](#-rest-api-documentation)
6. [Security & Quality Measures](#-security--quality-measures)
7. [Getting Started & Installation](#-getting-started--installation)
8. [Automated Testing](#-automated-testing)
9. [Default Seed Credentials](#-default-seed-credentials)
10. [BCA Viva Voce Questions & Answers](#-bca-viva-voce-questions--answers)

---

## 🌟 Project Overview

**MediCare** is an educational, full-stack e-commerce pharmacy web application engineered to solve critical operational and user-experience challenges in digital healthcare delivery:
- **For Customers**: Fast symptom-based and generic medicine search, real-time stock indicators, prescription document upload for Rx items, shopping cart with stock-limit guards, seamless checkout, order lifecycle tracking, and a personal wishlist.
- **For Pharmacists & Administrators**: A dedicated analytics dashboard (`admin.html`) with Chart.js visualization, inventory CRUD management with low-stock alerts, order workflow tracking, and a prescription verification queue.

---

## 🚀 Key Features by Phase

### Phase 1: Product Details & Shopping Cart
- **Medicine Details Modal**: Brand name, active generic ingredient, manufacturer, dosage form, stock badge, prescription flag, and an automated **Similar Medicines** recommendation engine (matching generic or category).
- **Dynamic Shopping Cart**: Slide-out drawer with quantity increment/decrement, subtotal calculation, empty cart safeguards, and stock-capped quantity limits.
- **Catalog Filtering**: Multi-parameter search by brand/generic/manufacturer, price range filter (`min_price` and `max_price`), "In stock only" toggle, and "Prescription only (Rx)" toggle.

### Phase 2: Users, Authentication & Security
- **Authentication**: User registration and login using industry-standard `bcryptjs` password hashing (salt rounds: 10) and JSON Web Tokens (`jsonwebtoken`) with a 7-day expiration.
- **Guest-to-User Cart Merging**: Guest items added to cart automatically synchronize with the user's persistent server cart upon authentication.
- **Role-Based Access Control (RBAC)**: Middleware enforcing `requireAuth` and `requireAdmin` across customer and admin endpoints.
- **Security Hardening**: `helmet` security headers, `express-rate-limit` brute-force mitigation on auth routes, and `express-validator` payload sanitization.

### Phase 3: Orders & Atomic Checkout
- **Atomic Checkout**: Orders placed via `POST /api/orders` execute inside a SQLite database transaction (`BEGIN TRANSACTION` ... `COMMIT` / `ROLLBACK`), guaranteeing that medicine stock is decremented atomically.
- **Order Lifecycle Tracking**: Statuses include `Placed`, `Packed`, `Shipped`, `Delivered`, and `Cancelled`.
- **Order Cancellation & Stock Restoration**: Customers can cancel an order in `Placed` status, automatically restoring stock to the inventory.
- **1-Click Reorder**: Adds previously ordered medicines directly back into the cart.

### Phase 4: Prescription Verification (Rx Engine)
- **Document Upload Engine**: Secure multipart upload via `multer` allowing PDF, JPG, and PNG files up to 5 MB with sanitized unique filenames stored outside public web roots.
- **Pharmacist Verification Protocol**: Restricted prescription medicines (Rx) cannot be ordered without an approved prescription on file.
- **Status Tracking**: Customers monitor prescription review status (`pending`, `approved`, `rejected`) in real time.

### Phase 5: Admin & Pharmacist Portal (`admin.html`)
- **Executive KPI Cards**: Real-time cards for Total Revenue (₹), Today's Orders, Total Medicine Catalog, Low-Stock Alert Count (< 10 units), and Pending Prescription Review Queue.
- **Interactive Visualizations (Chart.js)**: 7-day daily revenue bar chart and Top 5 Best-Selling Medicines doughnut chart.
- **Inventory Management**: Searchable medicine inventory table with quick modal for Add/Edit/Delete, image URL fallback, and 1-click restock.
- **Order Dispatch**: Dropdown order status management with immediate customer state synchronization.
- **Prescription Queue**: Document viewer and approve/reject actions with customized pharmacist notes.

### Phase 6: UX Polish & Modern Experience
- **Dark Mode**: High-contrast theme toggle (`🌙` / `☀️`) persisted in `localStorage` (`medicare_theme`).
- **Hero Banner**: Healthcare trust badges (100% Genuine, 2-Hour Express Delivery, Pharmacist Verified, Best Price).
- **Symptom Quick-Chips**: One-click symptom search (Fever, Headache, Cough, Acidity, Joint Pain, Cuts, Skin Care).
- **Symptom Matching & `<mark>` Highlight**: Matches symptom keywords in database (`m.keywords LIKE ?`) and visually highlights matched search terms.
- **Personal Wishlist**: Per-user saved medicines with floating heart icons on product cards and a dedicated wishlist modal with 1-click Add to Cart.
- **Loading Skeletons**: Smooth CSS shimmer skeletons during catalogue fetch to eliminate layout shift.

### Phase 7: Quality Assurance & Documentation
- **Centralized Error Handling**: Structured JSON error envelopes across all endpoints and custom 404 handlers for unknown `/api/*` routes.
- **Automated Test Suites**: Jest + Supertest integration tests and end-to-end API verification tests.

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    subgraph Client["Frontend Client (Browser)"]
        UI["Vanilla JS / HTML5 / CSS3 SPA"]
        AdminUI["Admin Portal (admin.html + Chart.js)"]
        Storage["localStorage (JWT Token, Theme, Guest Cart)"]
    end

    subgraph Server["Backend Server (Node.js & Express)"]
        MW["Middleware (Helmet, Rate Limiter, CORS, JWT Auth)"]
        Router["Express Routers (/auth, /medicines, /orders, /prescriptions, /admin, /wishlist)"]
        Multer["Multer File Upload (uploads/)"]
        Tx["Database Transaction Controller"]
    end

    subgraph Database["Database Layer (SQLite)"]
        DB[("pharmacy.db")]
        Tables["categories | medicines | users | addresses | orders | order_items | prescriptions"]
    end

    UI -->|HTTP / JSON REST API| MW
    AdminUI -->|HTTP / JSON Bearer JWT| MW
    MW --> Router
    Router --> Tx
    Router --> Multer
    Tx -->|Synchronous Parameterized SQL| DB
    DB --> Tables
```

---

## 🗄️ Database Design & Schema

### Entity-Relationship Diagram

```mermaid
erDiagram
    CATEGORIES ||--o{ MEDICINES : classifies
    USERS ||--o{ ORDERS : places
    USERS ||--o{ PRESCRIPTIONS : uploads
    USERS ||--o{ ADDRESSES : owns
    ORDERS ||--|{ ORDER_ITEMS : contains
    MEDICINES ||--o{ ORDER_ITEMS : ordered_in

    CATEGORIES {
        INTEGER id PK
        TEXT name UK
    }

    MEDICINES {
        INTEGER id PK
        TEXT name
        TEXT generic_name
        TEXT manufacturer
        INTEGER category_id FK
        REAL price
        TEXT dosage_form
        TEXT description
        INTEGER requires_prescription
        INTEGER stock
        TEXT image_url
        TEXT keywords
    }

    USERS {
        INTEGER id PK
        TEXT name
        TEXT email UK
        TEXT password_hash
        TEXT role
        TEXT cart_json
        TEXT wishlist_json
        TEXT created_at
    }

    ORDERS {
        INTEGER id PK
        INTEGER user_id FK
        REAL total
        TEXT status
        TEXT payment_method
        TEXT address_snapshot
        TEXT created_at
    }

    ORDER_ITEMS {
        INTEGER id PK
        INTEGER order_id FK
        INTEGER medicine_id FK
        TEXT name
        REAL price
        INTEGER quantity
    }

    PRESCRIPTIONS {
        INTEGER id PK
        INTEGER user_id FK
        TEXT file_path
        TEXT original_name
        TEXT status
        TEXT note
        TEXT created_at
    }
```

---

## 📡 REST API Documentation

### Public & Catalogue Endpoints
| Method | Endpoint | Query / Body Params | Description |
|---|---|---|---|
| `GET` | `/api/categories` | - | List all 7 medicine categories |
| `GET` | `/api/medicines` | `q, category, sort, page, limit, min_price, max_price, in_stock, rx` | Search & filter medicines catalog |
| `GET` | `/api/medicines/:id` | - | Get medicine details and similar items |
| `GET` | `/api/suggest` | `q` | Real-time autocomplete suggestions |

### Authentication Endpoints
| Method | Endpoint | Description | Access |
|---|---|---|---|
| `POST` | `/api/auth/register` | Register new user with guest cart merge | Public |
| `POST` | `/api/auth/login` | Sign in with email and password | Public |
| `GET` | `/api/auth/me` | Fetch authenticated user profile & cart | Bearer JWT |
| `POST` | `/api/auth/cart/sync` | Sync customer cart to SQLite | Bearer JWT |

### Orders & Checkout Endpoints
| Method | Endpoint | Description | Access |
|---|---|---|---|
| `POST` | `/api/orders` | Place order inside DB transaction | Customer JWT |
| `GET` | `/api/orders` | List user's order history | Customer JWT |
| `PUT` | `/api/orders/:id/cancel` | Cancel order and restore medicine stock | Customer JWT |
| `POST` | `/api/orders/:id/reorder` | Add past order items to active cart | Customer JWT |

### Prescriptions & Wishlist Endpoints
| Method | Endpoint | Description | Access |
|---|---|---|---|
| `POST` | `/api/prescriptions/upload` | Multipart file upload (max 5 MB) | Customer JWT |
| `GET` | `/api/prescriptions` | List user's uploaded prescriptions | Customer JWT |
| `GET` | `/api/prescriptions/:id/file` | Secure download/view prescription | Owner / Admin |
| `GET` | `/api/wishlist` | Retrieve saved wishlist medicines | Customer JWT |
| `POST` | `/api/wishlist/:medicineId`| Toggle medicine in/out of wishlist | Customer JWT |

### Admin Endpoints
| Method | Endpoint | Description | Access |
|---|---|---|---|
| `GET` | `/api/admin/overview` | KPI summary cards, sales trend, top 5 | Admin JWT |
| `POST` | `/api/medicines` | Create a new medicine entry | Admin JWT |
| `PUT` | `/api/medicines/:id` | Update price, stock, details, images | Admin JWT |
| `DELETE`| `/api/medicines/:id` | Remove a medicine from catalog | Admin JWT |
| `GET` | `/api/admin/orders` | View all customer orders | Admin JWT |
| `PUT` | `/api/admin/orders/:id/status`| Update status (`Packed`, `Shipped`, etc.) | Admin JWT |
| `GET` | `/api/admin/prescriptions` | Review prescription queue | Admin JWT |
| `PUT` | `/api/admin/prescriptions/:id/review`| Approve or reject prescription | Admin JWT |

---

## 🔒 Security & Quality Measures

1. **Password Encryption**: Passwords salted and hashed with `bcryptjs` (Cost factor: 10).
2. **Session Integrity**: Stateless JSON Web Tokens (JWT) signed with HMAC-SHA256 and stored in client `localStorage`.
3. **SQL Injection Defense**: 100% of queries use parameterized queries (`?` placeholders) through prepared statements.
4. **Race Condition Prevention**: Stock deduction during checkout runs inside an atomic SQLite transaction (`BEGIN TRANSACTION ... COMMIT`). If any item exceeds available stock, the transaction immediately issues `ROLLBACK`.
5. **Cross-Site Scripting (XSS) Prevention**: All frontend template interpolations sanitize text using an `escapeHTML()` helper.
6. **File Upload Security**:
   - Multer whitelist strictly filters extensions (`.jpg`, `.jpeg`, `.png`, `.pdf`) and MIME types.
   - Files renamed to randomized timestamp hashes (`rx-<timestamp>-<random>.<ext>`).
   - Prescription files are stored in `backend/uploads/` outside public static file roots and served only through authenticated authorization checks.

---

## 💻 Getting Started & Installation

### Prerequisites
- [Node.js](https://nodejs.org/) (v22.13.0 or higher; use a supported LTS release)
- Windows PowerShell or Command Prompt

### Step-by-Step Setup

1. **Open PowerShell in the project directory**:
   ```powershell
   # Open the extracted project folder in File Explorer, then open PowerShell there.
   ```

2. **Install Dependencies**:
   ```powershell
   npm.cmd --prefix backend ci
   ```

3. **Create local configuration** (first run only):
   ```powershell
   Copy-Item backend/.env.example backend/.env
   $secret = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
   (Get-Content backend/.env) -replace '^JWT_SECRET=.*$', "JWT_SECRET=$secret" | Set-Content backend/.env
   ```

4. **Seed Database with Sample Catalog & Users** (first run only; this resets existing sample order/catalog data):
   ```powershell
   node backend/seed.js
   ```

5. **Start the Application**:
   ```powershell
   npm.cmd start
   ```

6. **Open in Your Browser**:
   Navigate to 👉 **`http://localhost:3000`**

---

## 🧪 Automated Testing

MediCare includes two test runners. Use a disposable local database when running tests.

### 1. Jest & Supertest Integration Suite (21 Tests)
Covers HTTP status codes, validation errors, duplicate email conflicts (409), unauthorized access (401/403), order placement, stock deduction, and wishlist toggling:
```powershell
npm.cmd test
```

### 2. Standalone End-to-End API Test Suite (19 Tests)
Direct automated verification script covering admin overview metrics, Chart.js trend feeds, prescription verification queue, and static asset delivery:
```powershell
node backend/test-suite.js
```

---

## 🔑 Default Seed Credentials

These are public, intentionally fictional demo accounts for localhost only. Do not deploy this application publicly with the seeded passwords. The application binds to the local loopback address.

| Role | Email | Password | Access Level |
|---|---|---|---|
| **Administrator** | `admin@medicare.com` | `Admin@123` | Full Admin Dashboard, Medicine CRUD, Order Status, Prescription Approval |
| **Customer** | `customer@medicare.com` | `Customer@123` | Catalogue Browse, Cart, Orders, Prescription Upload, Wishlist |

---

## 🎓 BCA Viva Voce Questions & Answers

**Q1: Why choose SQLite over MongoDB or MySQL for this project?**  
> *Answer:* SQLite is serverless, zero-configuration, and stores the entire database in a single portable file (`pharmacy.db`). It provides full ACID compliance and atomic transactions, which are essential for e-commerce stock consistency without requiring a separate database server process.

**Q2: How does the application prevent out-of-stock race conditions during checkout?**  
> *Answer:* In `backend/routes/orders.js`, order creation is wrapped inside an atomic transaction (`db.exec('BEGIN TRANSACTION')`). The backend checks every cart item against live medicine stock (`SELECT stock FROM medicines WHERE id = ?`). If any item exceeds stock, the transaction throws an error, executes `ROLLBACK`, and returns HTTP 400 without deducting any stock.

**Q3: How is prescription upload secured?**  
> *Answer:* Prescription files are processed by `multer` with a file filter enforcing valid MIME types (`image/jpeg`, `image/png`, `application/pdf`) and a 5 MB file size limit. Files are saved in a protected `backend/uploads/` directory that is **not** exposed via Express static middleware. Access requires the `GET /api/prescriptions/:id/file` endpoint with JWT authentication verifying ownership or admin status.

**Q4: How does dark mode work without page flicker?**  
> *Answer:* Dark mode is managed by applying the `data-theme="dark"` attribute on `<html>` and the `.dark-theme` class on `<body>`. The user's selection is stored in `localStorage` under `'medicare_theme'` and read on initial page initialization.

**Q5: How does the symptom search feature work?**  
> *Answer:* Each medicine in SQLite contains a `keywords` text column holding comma-separated symptom tags (e.g. `fever, headache, body pain`). The catalogue query `GET /api/medicines?q=` queries `(m.name LIKE ? OR m.generic_name LIKE ? OR m.manufacturer LIKE ? OR m.keywords LIKE ?)`. When a match is found in keywords, the frontend displays a `🎯 Matches: <symptom>` badge and highlights the search term.

---

### Project Status: BCA demonstration project
Developed for BCA Final-Year Capstone Demonstration.
