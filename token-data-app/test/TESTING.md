# Testing Guide

Quick guide to run the token-data-app and execute tests.

---

## 🚀 Quick Start

### 1. Start Docker Services

```bash
# Start Docker Desktop first, then:
docker compose up -d nats-server-app nats-server-worker
```

### 2. Start PostgreSQL (if not using remote DB)

```bash
# Option A: Start local PostgreSQL container
docker run -d --name token-data-postgres \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=token_dev_db \
  -p 5433:5432 postgres:15-alpine

# Option B: If container exists
docker start token-data-postgres
```

### 3. Configure Environment

```bash
# Copy example env if needed
cp .env.example .env

# For local PostgreSQL, update .env:
POSTGRES_MASTER_URL=postgres://postgres:postgres@localhost:5433/token_dev_db
POSTGRES_REPLICA_URL=

# Add NATS URLs:
NATS_APP_URL=nats://localhost:4222
NATS_WORKER_URL=nats://localhost:4223
```

### 4. Start the Server

```bash
cd token-data-app
node index.js
```

Server will be available at:
- HTTP: `http://localhost:3000`
- WebSocket: `ws://localhost:3000/ws`
- Health: `http://localhost:3000/health`

---

## 🧪 Running Tests

### Scanner E2E Test (Recommended)

Full WebSocket flow test - connects, subscribes, verifies scan data:

```bash
npm run test:scanner:e2e
```

With fresh scan (bypasses cache):
```bash
FORCE_SCAN=true npm run test:scanner:e2e
```

With custom token:
```bash
TEST_TOKEN=YourTokenAddress npm run test:scanner:e2e
```

### Interactive Scanner Test

Real-time event logging with detailed output:

```bash
npm run test:scanner:ws
```

### General WebSocket Test

```bash
npm run test:ws
```

### All Available Test Commands

```bash
npm run test:scanner:e2e      # E2E scanner flow
npm run test:scanner:ws       # Interactive scanner test
npm run test:ws               # General WebSocket test
npm run test:init             # Initial data test
npm run test:updates          # Real-time updates test
```

---

## 📋 Checklist

Before running tests, ensure:

- [ ] Docker Desktop is running
- [ ] NATS containers are up (`docker ps | grep nats`)
- [ ] PostgreSQL is accessible
- [ ] `.env` is configured
- [ ] Server is running (`node index.js`)

---

## 🔧 Troubleshooting

**Connection refused on port 3000:**
- Server not running. Start with `node index.js`

**NATS connection error:**
- Run `docker compose up -d nats-server-app nats-server-worker`

**PostgreSQL SSL error:**
- Using local PostgreSQL? SSL is auto-disabled for localhost

**Port 5432 in use:**
- Local PostgreSQL running. Use port 5433 or stop local postgres
