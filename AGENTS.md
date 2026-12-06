# PulseChat (realtime-chat) — Agent Context & Engineering Rules

## Overview
**PulseChat** (`github.com/nikhilgrover/realtime-chat`) is a distributed real-time chat engine supporting 1-on-1 DMs and multi-user group channels, engineered as a Senior/Staff System Design reference implementation. Built with **TypeScript**, **Node.js WebSockets**, **Kysely** type-safe SQL query builder, **SQLite**, **Redis 7 Pub/Sub** for multi-node fanout, and **Nginx**.

## Repository Map
- `docker-compose.yml` — Full stack: Frontend/Nginx (`http://localhost:3000`), Chat Server (`http://localhost:4000/health`), Redis 7 (`localhost:6379`). Supports horizontal scaling via `docker compose up --scale chat-server=2 -d`.
- `server/` — TypeScript WebSocket gateway, application-layer 30s heartbeat (`server/src/gateway/Heartbeat.ts`), Kysely DB layer, UUIDv7 message IDs, cursor pagination, optimistic ACKs, read receipts, idempotency deduplication, and Redis Pub/Sub broker (with automatic single-node in-memory fallback when `REDIS_URL` is omitted).
- `client/` — Interactive multi-user web frontend (switchable personas: Alice Chen, Bob Smith, Charlie Kim) with presence dots, typing indicators, optimistic send, and read receipts.

## Key Commands
- Full containerized stack: `docker compose up --build -d`
- Multi-node scaling test: `docker compose up --scale chat-server=2 -d`
- Local backend dev: `cd server && npm run dev` (port 4000)
- Local frontend dev: `cd client && npm run dev` (port 3000)
- Automated multi-client E2E test: `npm run test:e2e`

## Architectural Rules & Gotchas
1. **Dedicated Redis Clients:** Never share a single Redis connection for both Pub/Sub subscribing and normal commands (`GET`/`SET`/`PUBLISH`)—maintain separate `commandClient` and `subscriberClient` pools per Redis RESP rules.
2. **Multi-Device Socket Map:** Always track user connections as `Map<string, Set<WebSocket>>` (never a single socket per user) so messages and presence sync across multiple open tabs/devices.
3. **UUIDv7 + Cursor Pagination:** Keep time-ordered UUIDv7 message IDs and cursor-based pagination (`WHERE id < ? ORDER BY id DESC LIMIT 50`)—never regress to `OFFSET` pagination or random UUIDv4 primary keys.
4. **Unified Conversation Model:** Keep 1-on-1 DMs and Group Channels unified under `conversations.type: 'DIRECT' | 'GROUP'` + `conversation_members` so ingestion, fanout, and read receipts share one code path.
5. **Graceful Single-Node Fallback:** Preserve automatic in-memory event bus fallback when `REDIS_URL` is unset for zero-Docker local dev.
