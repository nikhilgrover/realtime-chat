# PulseChat: Real-Time Chat Engine & System Design Lab

A production-grade, end-to-end real-time chat application supporting **1-on-1 Direct Messaging (DMs)** and **Multi-User Group Channels**, engineered from the ground up as a reference implementation for **Senior & Staff-level System Design Interviews (SDIs)**.

---

## 🚀 Quick Start

### 1. Run via Docker Compose (Recommended - Full Stack with Redis)
Spin up the complete containerized stack (Redis 7 Alpine, Node.js WebSocket Gateway, Nginx edge reverse proxy, and persistent SQLite storage):
```bash
docker compose up --build -d
```
* **Frontend Web App**: `http://localhost:3000`
* **Direct Backend API**: `http://localhost:4000/health`
* **Redis Instance**: `localhost:6379`
* **Stop containers**: `docker compose down`

#### Multi-Node Cluster Scaling Test
Because Redis handles inter-node routing and presence leases, you can scale the backend to multiple replicas with zero code changes:
```bash
docker compose up --scale chat-server=2 -d
```

---

### 2. Local Development Without Docker

#### Backend Server (Port 4000)
```bash
cd server
npm install
npm run dev
```
*(If `REDIS_URL` is omitted, the server automatically degrades to the single-node in-memory event bus).*

#### Web Frontend (Port 3000)
```bash
cd client
npm install
npm run dev
```
* Access at `http://localhost:3000`

#### Automated End-to-End Simulation Test
Runs a comprehensive multi-client test verifying WebSocket handshakes, authentication, message delivery, server ACKs, read receipts, idempotency deduplication, and presence transitions:
```bash
npm run test:e2e
```

---

## 🧪 Interactive Testing (Simulating Multiple Users)

1. Open `http://localhost:3000` in your browser (defaults to **Alice Chen**).
2. Open an Incognito window or a second browser tab and switch the top-right profile selector to **Bob Smith** (or **Charlie Kim**).
3. Watch the green **Online presence dots** update in real time across tabs.
4. Start a **1-on-1 DM** or create a **Group Channel**.
5. As you type in Alice's tab, observe the **"Alice is typing..."** indicator appearing live in Bob's tab.
6. When Alice sends a message:
   - Notice the instantaneous **Optimistic UI update** (clock icon $\rightarrow$ single checkmark on server ACK).
   - When Bob views the message, notice Alice's checkmark turn into a blue **double checkmark (Read receipt)**.

---

## 🧠 System Design Interview (SDI) Talking Points & Architectural Concepts

This codebase is specifically structured to address common senior & staff-level system design interview questions:

### 1. How do you unify 1-on-1 DMs and Group Channels without duplicating code?
- **Unified Conversation Model**:
  - `conversations` table has a `type: 'DIRECT' | 'GROUP'`.
  - Membership is tracked in `conversation_members (conversation_id, user_id, role, last_read_message_id)`.
  - For 1:1, deterministic queries check if a DM already exists between `user_a` and `user_b`.
  - Ingestion, fan-out, cursor pagination, and read receipts use identical code paths for both DMs and groups.

### 2. Why use UUIDv7 instead of Auto-Increment or UUIDv4?
- **Auto-Increment (`BIGINT`)**: Centralized bottleneck; breaks across sharded or distributed databases.
- **UUIDv4 (Random)**: Causes severe B-Tree fragmentation and page splits under high write volume.
- **UUIDv7 (Our implementation)**: Decentralized generation with a 48-bit Unix timestamp prefix. Sequential B-Tree index inserts with zero collisions across distributed servers.

### 3. Solving the "Multi-Device" Stateful Socket Problem
- A user can be connected on an iPhone, iPad, and MacBook simultaneously.
- Instead of `Map<UserId, WebSocket>`, we maintain:
  ```ts
  Map<string, Set<WebSocket>> // userId -> Set of active sockets
  ```
  Messages dispatched to a user are broadcast to all of their active connections.

### 4. Detecting "Half-Open" Dead Sockets (Application Heartbeats)
- If a client's device loses power or drops signal in an elevator, the OS does not send a TCP FIN packet.
- Relying on default OS TCP keep-alive can take up to 2 hours to detect dead sockets.
- We implemented an **Application-Layer Heartbeat** ([`server/src/gateway/Heartbeat.ts`](file:///Users/nikhil/workspace/realtime-chat/server/src/gateway/Heartbeat.ts)) with a 30s ping/pong interval that terminates silent sockets proactively.

### 5. Cursor-Based Pagination vs. `OFFSET`
- `OFFSET 100` degrades to $\mathcal{O}(N)$ as the database scans preceding rows, and suffers from **phantom reads / duplicates** when new messages arrive while scrolling.
- Cursor seeking (`WHERE id < ? ORDER BY id DESC LIMIT 50`) seeks the index in $\mathcal{O}(\log N)$ time and remains consistent regardless of real-time incoming traffic.

### 6. Distributed State & Multi-Node Fan-Out with Redis
- **Dedicated Connection Pools**: The Redis RESP protocol disables data commands (`GET`, `SET`) on connections in subscriber mode. We maintain two distinct connection pools: `commandClient` and `subscriberClient`.
- **Expiring Presence Leases**: Presence keys (`presence:status:{userId}`) use a 60-second TTL renewed on heartbeat pongs. If a server node crashes, dead users automatically expire to offline without manual cleanup.
- **Atomic Idempotency (`SETNX`)**: `SET dedup:{convId}:{tempId} "1" EX 120 NX` eliminates duplicate message ingestion across server replicas in $\mathcal{O}(1)$ time.

### 7. Programmatic Query Hardening (Kysely vs. Heavy ORMs)
- Plaintext SQL strings lack compile-time safety and make refactoring risky.
- Heavyweight ORMs (Prisma, TypeORM) introduce runtime engine overhead and trigger $\mathcal{O}(N+1)$ query traps.
- We use **Kysely** ([`server/src/db/schema.ts`](file:///Users/nikhil/workspace/realtime-chat/server/src/db/schema.ts)), a pure TypeScript SQL query builder, delivering 100% compile-time type safety with zero runtime query overhead.

### 8. Thundering Herd Prevention on Reconnection
- In the client ([`client/src/services/socketClient.ts`](file:///Users/nikhil/workspace/realtime-chat/client/src/services/socketClient.ts)), we implement **Exponential Backoff with Random Jitter**:
  ```ts
  delay = Math.min(maxDelay, baseDelay * Math.pow(2, attempts)) + Math.random() * 1000;
  ```
  The jitter ensures that reconnecting clients don't all slam the server at the exact same millisecond.

---

## 📁 Repository Structure

```
realtime-chat/
├── package.json               # Root scripts (server, client, test:e2e)
├── docker-compose.yml         # Multi-container orchestration (Redis + Server + Nginx)
├── README.md                  # Quickstart and interview architecture guide
├── docs/
│   └── SYSTEM_DESIGN.md       # Comprehensive System Design Blueprint & diagrams
├── server/                    # Node.js + TypeScript backend
│   ├── Dockerfile             # Multi-stage production container
│   ├── src/
│   │   ├── db/                # SQLite setup (WAL mode) & Kysely typed schema
│   │   ├── gateway/           # ConnectionManager, Heartbeat, SocketHandler
│   │   ├── pubsub/            # EventBus interface, InMemoryBus, and RedisBus
│   │   ├── redis/             # Dual-pool Redis client (commands vs pub/sub)
│   │   ├── repositories/      # Data access layer (User, Conv, Message)
│   │   ├── routes/            # REST API endpoints
│   │   ├── services/          # ChatService & PresenceService
│   │   ├── types/             # Domain & Protocol envelope types
│   │   ├── index.ts           # Server bootstrap (Express + ws)
│   │   └── test-simulation.ts # Automated multi-client test
│   └── package.json
└── client/                    # React + Vite frontend
    ├── Dockerfile             # Multi-stage Vite build + Nginx runner
    ├── nginx.conf             # Reverse proxy for /api, /ws upgrade, and SPA routing
    ├── src/
    │   ├── components/        # Header, Sidebar, ChatArea, Modals
    │   ├── services/          # WebSocket client (backoff/queue) & REST API
    │   ├── types.ts           # Shared client domain types
    │   ├── App.tsx            # Main reactive orchestrator
    │   └── index.css          # Modern dark styling
    ├── vite.config.ts         # Dev proxy config for /api and /ws
    └── package.json
```

For the full architectural deep dive, check out [`docs/SYSTEM_DESIGN.md`](docs/SYSTEM_DESIGN.md).
