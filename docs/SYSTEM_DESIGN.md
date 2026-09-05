# System Design Blueprint: Real-Time Chat Engine (Hybrid 1:1 & Group)

## 1. High-Level Requirements & Trade-offs

### Functional Requirements
- **Hybrid Messaging**:
  - **1-on-1 Direct Messages (DMs)**: Private chat between two users.
  - **Group Channels / Rooms**: Multi-user channels where any member can send and receive messages.
- **Message Lifecycle**: Send, acknowledge (ACK), real-time broadcast, read receipts.
- **Message History**: Paginated retrieval of past messages (cursor-based pagination).
- **User Presence**: Real-time Online/Offline indicator.

### Non-Functional Requirements & Design Targets
- **Low Latency**: End-to-end delivery $< 100\text{ ms}$.
- **Message Ordering**: Monotonically increasing sequence/timestamp per conversation.
- **Connection Resilience**: Reconnection handling, deduplication of retried messages.
- **Horizontal Scalability**: Separation of stateful connection management from message bus routing.

---

## 2. Core Architectural Decisions & Interview Talking Points

### Decision 1: Unified Conversation Model vs. Separate 1:1 and Group Tables
> **Interview Question**: *"How do you support both 1-on-1 DMs and Group Channels without duplicating code?"*

- **The Naive Approach**: Create a `direct_messages` table and a `channel_messages` table with separate socket events.
- **The Scalable Approach (Unified Conversation Abstraction)**:
  - Treat every chat container as a `Conversation` (Slack and Discord call these *channels*, Messenger calls them *threads*).
  - A conversation has `type: 'DIRECT' | 'GROUP'`.
  - Membership is maintained in a join table `conversation_members`.
  - For `DIRECT`:
    - Enforce exactly 2 members.
    - Add a deterministic unique constraint (e.g., `user_a_id < user_b_id`) to guarantee only **one** DM thread can ever exist between any two users.
  - For `GROUP`:
    - Dynamic member count, customizable name/avatar, role-based permissions (admin/member).

---

### Decision 2: Message IDs & Time-Ordering (UUIDv4 vs Auto-Increment vs UUIDv7/Snowflake)
> **Interview Question**: *"Why shouldn't you use standard auto-increment IDs or UUIDv4 for chat messages?"*

| ID Strategy | Pros | Cons in Distributed Chat |
| :--- | :--- | :--- |
| **Auto-Increment (`BIGINT`)** | Sequential, small footprint (8 bytes) | Centralized bottleneck; exposes internal metrics; breaks across multi-shard DBs. |
| **UUIDv4 (Random)** | Distributed, zero collision | **Random I/O nightmare** for B-Trees (causes page fragmentation and slow index lookups); does not preserve time-ordering. |
| **UUIDv7 / Snowflake (Recommended)** | **Time-ordered (k-sortable)**, distributed generation, collision-resistant. | Slightly larger than `BIGINT` (16 bytes), but maintains sequential B-Tree writes. |

**Decision**: We use **UUIDv7** (or time-prefixed millisecond IDs) so messages are naturally chronological and cluster sequentially on disk.

---

### Decision 3: The Multi-Device Stateful Connection Problem
> **Interview Question**: *"What happens if a user is logged in on their phone and their laptop at the same time?"*

- A 1-to-1 map (`Map<UserId, WebSocket>`) fails because a new login would evict the previous device.
- **Correct Pattern**:
  ```ts
  // userId -> Set of active socket connections
  Map<string, Set<WebSocket>>
  ```
- When a message arrives for `user_b`, the server iterates through all active connections for `user_b` and broadcasts to each.

---

### Decision 4: Connection Liveness & Dead Socket Detection
> **Interview Question**: *"Why can't we rely on TCP FIN packets to know when a client disconnects?"*

- When a phone enters an elevator or Wi-Fi drops, the TCP connection enters a **half-open state**. The operating system and server may take up to 2 hours (default TCP keepalive) to discover the client is gone.
- **Solution: Application-Layer Heartbeats (Ping/Pong)**:
  - Server sends a `ping` frame every 30 seconds.
  - Client must respond with `pong`.
  - If no `pong` is received within 10 seconds, the server forcefully terminates the socket and marks the user offline.

---

### Decision 5: Scale-Out Architecture (The Pub/Sub Message Bus)
> **Interview Question**: *"How do we scale WebSockets across 10 servers behind a Load Balancer?"*

```mermaid
flowchart TD
    ClientA["Client A (User 1)"] -->|WebSocket| S1["Chat Gateway 1"]
    ClientB["Client B (User 2)"] -->|WebSocket| S2["Chat Gateway 2"]
    
    S1 -->|1. Store Message| DB[(Database / SQLite / Postgres)]
    S1 -->|2. Publish to Room Channel| Broker["Message Broker / PubSub (Redis / Bus)"]
    Broker -->|3. Route Event| S1
    Broker -->|3. Route Event| S2
    
    S2 -->|4. Push to Socket| ClientB
```

- Each Gateway instance subscribes to the channel topics representing active conversations on that server.
- Using an abstracted `EventBus` interface allows seamless switching between **In-Memory** (local development/tests) and **Redis Pub/Sub** (distributed production).

---

### Decision 6: Message Delivery Lifecycle & Idempotency
1. **Client Optimistic Send**:
   - Client generates a local `clientTempId` and renders the message immediately in a `sending` state.
2. **Server Ingestion & Deduplication**:
   - Server checks `(conversation_id, clientTempId)` in a short-lived cache (Redis/LRU) to prevent duplicate messages if the client retries on poor connectivity.
3. **Database Write**:
   - Persists message with permanent `id`, `conversation_id`, `sender_id`, `content`, `created_at`.
4. **Server ACK**:
   - Server sends `MESSAGE_ACK { clientTempId, messageId, createdAt, status: 'SENT' }`.
5. **Fan-Out & Read Receipts**:
   - Message is pushed to other members.
   - When recipient's viewport enters the conversation, recipient sends `READ_RECEIPT { conversationId, lastReadMessageId }`.

---

## 3. Data Schema Definition

```sql
-- Users
CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    avatar_url TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Conversations (1:1 and Group)
CREATE TABLE conversations (
    id TEXT PRIMARY KEY,
    type TEXT CHECK(type IN ('DIRECT', 'GROUP')) NOT NULL,
    title TEXT, -- NULL for DIRECT chats, or derived from other participant
    created_by TEXT REFERENCES users(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Conversation Members (Many-to-Many with Read Tracking)
CREATE TABLE conversation_members (
    conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    role TEXT DEFAULT 'MEMBER', -- 'ADMIN' | 'MEMBER'
    last_read_message_id TEXT,
    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (conversation_id, user_id)
);

-- Messages
CREATE TABLE messages (
    id TEXT PRIMARY KEY, -- Time-sortable UUIDv7
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id TEXT NOT NULL REFERENCES users(id),
    content TEXT NOT NULL,
    type TEXT DEFAULT 'TEXT', -- 'TEXT' | 'IMAGE' | 'SYSTEM'
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexes optimized for sequential history lookups
CREATE INDEX idx_messages_conversation_created ON messages (conversation_id, id DESC);
CREATE INDEX idx_conversation_members_user ON conversation_members (user_id);
```

---

## 4. Programmatic Query Hardening (Kysely)
> **Interview Question**: *"Why use a Type-Safe Query Builder over Raw SQL or Heavyweight ORMs in a high-throughput chat engine?"*

1. **Safety vs Raw Strings**:
   - Parameterized queries prevent SQL injection, but raw SQL strings still fail on typos and column renames at runtime.
   - Kysely provides 100% compile-time type safety without generating binary engines.
2. **Avoiding Heavy ORM Traps (Prisma / Hibernate)**:
   - Heavy ORMs introduce runtime serialization overhead and abstract queries so heavily that developers accidentally trigger the **$\mathcal{O}(N+1)$ query problem** when fetching conversation lists with members.
   - Programmatic query builders like Kysely allow explicit control over joins, index seeks, and cursor ranges with zero hidden queries.

---

## 5. Containerization & Edge Architecture

```mermaid
flowchart LR
    Browser["Client Browser (HTTP/WS)"] -->|Port 3000| Nginx["chat-client (Nginx Edge Proxy)"]
    
    subgraph Docker Bridge Network
        Nginx -->|Static Assets| SPA["Vite React SPA (/usr/share/nginx/html)"]
        Nginx -->|Proxy: /api/*| Backend["chat-server (Node.js/TS :4000)"]
        Nginx -->|Upgrade: /ws| Backend
        Backend -->|WAL Read/Write| Volume[("Persistent Volume: chat-data (/app/data)")]
    end
```

### Key Production Considerations:
1. **Separation of Concerns (Static vs. Stateful)**:
   - Frontend static assets are immutable and served via Nginx with Gzip compression and browser caching headers.
   - The backend runs on a lightweight Node.js runtime dedicated to persistent WebSocket connections.
2. **WebSocket Proxy In Nginx**:
   - WebSockets require explicit HTTP 1.1 handshake upgrading:
     ```nginx
     proxy_http_version 1.1;
     proxy_set_header Upgrade $http_upgrade;
     proxy_set_header Connection "upgrade";
     proxy_read_timeout 86400s; # Prevent 60s idle disconnect
     ```
3. **Database Volume Persistence**:
   - SQLite uses Write-Ahead Logging (`chat.db-wal` and `chat.db-shm`). Storing `/app/data` on a named Docker volume ensures database transactions survive container lifecycle events.

---

## 6. Distributed State with Redis: Staff-Level System Design

```mermaid
flowchart TD
    subgraph Client Tier
        UserA["User A (iPhone)"]
        UserB["User B (MacBook)"]
    end

    subgraph Gateway Tier
        Node1["Chat Server Replica 1"]
        Node2["Chat Server Replica 2"]
    end

    subgraph Redis Cluster Layer
        R_PubSub["Redis Pub/Sub (conversation:* & presence:update)"]
        R_KV["Redis KV (Distributed Presence Lease with 60s TTL)"]
        R_Dedup["Redis Atomic SETNX (Message Idempotency)"]
    end

    UserA -->|WebSocket| Node1
    UserB -->|WebSocket| Node2

    Node1 -->|1. Publish Message| R_PubSub
    R_PubSub -->|2. Broadcast Event| Node2
    Node2 -->|3. Push to Socket| UserB

    Node1 -->|Heartbeat Lease Renewal: EXPIRE 60s| R_KV
    Node2 -->|Heartbeat Lease Renewal: EXPIRE 60s| R_KV

    Node1 -->|Atomic Dedup Check: SET key val EX 120 NX| R_Dedup
```

### Senior / Staff-Level Interview Talking Points:

1. **Dedicated Pub/Sub Connection Pool**:
   - In the Redis RESP protocol, entering subscriber mode (`SUBSCRIBE` / `PSUBSCRIBE`) disables normal data commands (`GET`, `SET`).
   - A production system must separate connection pools: `commandClient` vs `subscriberClient`.

2. **Presence via Expiring Leases (No Zombie State)**:
   - Instead of storing presence in local memory or relational DB tables, active users hold a key: `presence:status:{userId}` with a 60-second TTL.
   - Periodic WebSocket pings/pongs renew the lease (`EXPIRE 60`).
   - If an entire server rack suffers catastrophic failure, Redis automatically purges all dead users within 60 seconds without manual operator intervention.

3. **Cluster-Wide Idempotency (Atomic `SETNX`)**:
   - `SET dedup:{convId}:{tempId} "1" EX 120 NX` executes atomically in $\mathcal{O}(1)$ time.
   - If a mobile client experiences packet loss on an ACK and retries against a different server replica, the second replica rejects duplicate ingestion without hitting the database.

4. **Graceful Fallback / Circuit Breaking**:
   - If Redis connection drops, the system logs the degradation and transparently falls back to local in-memory event dispatching, ensuring zero downtime for single-instance or partitioned environments.


