# PulseChat: Real-Time Chat Engine & System Design Lab

A production-grade, end-to-end real-time chat application supporting **1-on-1 Direct Messaging (DMs)** and **Multi-User Group Channels**, engineered from the ground up as a reference implementation for **System Design Interviews (SDIs)**.

---

## 🚀 Quick Start

### 1. Start the Backend Server (Port 4000)
```bash
cd server
npm run dev
```
* HTTP API: `http://localhost:4000`
* WebSocket Gateway: `ws://localhost:4000/ws`

### 2. Start the Web Frontend (Port 3000)
In another terminal:
```bash
cd client
npm run dev
```
* Open `http://localhost:3000` in your browser.

### 3. Run the Automated E2E Test Simulation
Runs an automated multi-client simulation verifying handshakes, messages, ACKs, read receipts, idempotency, and presence updates:
```bash
npm run test:e2e
```

### 4. Run via Docker Compose (Containerized Production Mode)
Spin up both backend and frontend edge Nginx proxy in isolated containers with persistent SQLite volumes:
```bash
docker compose up --build -d
```
* Access the app at `http://localhost:3000`
* To stop containers: `docker compose down`


---

## 🧪 Interactive Testing (Simulating Multiple Users)

1. Open `http://localhost:3000` in your browser (defaults to **Alice Chen**).
2. Open an Incognito window or a second browser tab and switch the top-right profile selector to **Bob Smith** (or **Charlie Kim**).
3. Watch the green **Online presence dots** update in real time.
4. Start a **1-on-1 DM** or create a **Group Channel**.
5. As you type in Alice's tab, observe the **"Alice is typing..."** indicator appearing live in Bob's tab.
6. When Alice sends a message:
   - Notice the instantaneous **Optimistic UI update** (clock icon $\rightarrow$ single checkmark on server ACK).
   - When Bob views the message, notice Alice's checkmark turn into a blue **double checkmark (Read receipt)**.

---

## 🧠 System Design Interview (SDI) Talking Points & Architectural Concepts

This codebase is specifically structured to address common system design interview questions:

### 1. How do you unify 1-on-1 DMs and Group Channels without duplicating code?
- **Unified Conversation Model**:
  - `conversations` table has a `type: 'DIRECT' | 'GROUP'`.
  - Membership is tracked in `conversation_members (conversation_id, user_id, role, last_read_message_id)`.
  - For 1:1, deterministic queries check if a DM already exists between `user_a` and `user_b`.
  - Message ingestion, cursor pagination, and read receipts use identical code for both DMs and groups.

### 2. Why use UUIDv7 instead of Auto-Increment or UUIDv4?
- **Auto-Increment (`BIGINT`)**: Centralized bottleneck; breaks across multi-master or sharded databases.
- **UUIDv4 (Random)**: Causes massive B-Tree fragmentation and page splits under high write volume.
- **UUIDv7 (Our implementation)**: Decentralized generation with a 48-bit Unix timestamp prefix. Sequential B-Tree index inserts with zero collisions across distributed servers.

### 3. How do you handle the "Multi-Device" Stateful Socket Problem?
- A user can be connected on an iPhone, iPad, and MacBook simultaneously.
- Instead of `Map<UserId, WebSocket>`, we maintain:
  ```ts
  Map<string, Set<WebSocket>> // userId -> Set of active sockets
  ```
  Messages dispatched to a user are broadcast to all of their active connections.

### 4. How do you detect "Half-Open" Dead Sockets?
- If a client's device loses power or drops into an elevator, the OS does not send a TCP FIN packet.
- Relying on default OS TCP keep-alive can take up to 2 hours to notice.
- We implemented an **Application-Layer Heartbeat** ([`server/src/gateway/Heartbeat.ts`](file:///Users/nikhil/workspace/realtime-chat/server/src/gateway/Heartbeat.ts)) with a 30s ping/pong interval that terminates silent sockets proactively.

### 5. Why Cursor-Based Pagination instead of `OFFSET`?
- `OFFSET 100` degrades to $\mathcal{O}(N)$ as the database scans preceding rows, and suffers from **phantom reads / duplicates** when new messages arrive while scrolling.
- Cursor seeking (`WHERE id < ? ORDER BY id DESC LIMIT 50`) seeks the index in $\mathcal{O}(\log N)$ time and remains consistent regardless of real-time incoming traffic.

### 6. How do you prevent the "Thundering Herd" on Server Reboot?
- In the client ([`client/src/services/socketClient.ts`](file:///Users/nikhil/workspace/realtime-chat/client/src/services/socketClient.ts)), we implement **Exponential Backoff with Random Jitter**:
  ```ts
  delay = Math.min(maxDelay, baseDelay * Math.pow(2, attempts)) + Math.random() * 1000;
  ```
  The jitter ensures that reconnecting clients don't all slam the server at the exact same millisecond.

### 7. How does this scale to 50 nodes behind a Load Balancer?
- The WebSocket layer is decoupled from the business logic via the **EventBus** abstraction ([`server/src/pubsub/EventBus.ts`](file:///Users/nikhil/workspace/realtime-chat/server/src/pubsub/EventBus.ts)).
- In a multi-node cluster, the local `InMemoryBus` is swapped with a **Redis Pub/Sub** or **Kafka** adapter so nodes route messages to whichever node holds the recipient's open socket.

---

## 📁 Repository Structure

```
realtime-chat/
├── package.json               # Root scripts (server, client, test:e2e)
├── README.md                  # Complete architectural guide
├── server/                    # Node.js + TypeScript backend
│   ├── src/
│   │   ├── db/                # SQLite setup (WAL mode) & migrations
│   │   ├── gateway/           # ConnectionManager, Heartbeat, SocketHandler
│   │   ├── pubsub/            # EventBus interface & InMemoryBus
│   │   ├── repositories/      # Data access layer (User, Conv, Message)
│   │   ├── routes/            # REST API endpoints
│   │   ├── services/          # Business logic & deduplication (ChatService, Presence)
│   │   ├── types/             # Domain & Protocol envelope types
│   │   ├── index.ts           # Server bootstrap (Express + ws)
│   │   └── test-simulation.ts # Automated multi-client test
│   └── package.json
└── client/                    # React + Vite frontend
    ├── src/
    │   ├── components/        # Header, Sidebar, ChatArea, Modals
    │   ├── services/          # WebSocket client (backoff/queue) & REST API
    │   ├── types.ts           # Shared client domain types
    │   ├── App.tsx            # Main reactive orchestrator
    │   └── index.css          # Modern dark styling
    ├── vite.config.ts         # Proxy config for /api and /ws
    └── package.json
```
