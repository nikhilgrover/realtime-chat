# Stage 1: Build and compile TypeScript
FROM node:22-alpine AS builder

WORKDIR /app

# Install build dependencies for native modules (better-sqlite3)
RUN apk add --no-cache python3 make g++

COPY package*.json tsconfig.json ./
RUN npm ci

COPY src ./src
RUN npm run build

# Stage 2: Production Runtime
FROM node:22-alpine AS runner

WORKDIR /app

# Install runtime dependencies for better-sqlite3
RUN apk add --no-cache sqlite-libs

ENV NODE_ENV=production
ENV PORT=4000

COPY package*.json ./
# Install only production dependencies
RUN apk add --no-cache python3 make g++ \
    && npm ci --omit=dev \
    && apk del python3 make g++

# Copy compiled JavaScript dist from builder
COPY --from=builder /app/dist ./dist

# Create directory for persistent SQLite database
RUN mkdir -p /app/data && chown -R node:node /app

USER node

EXPOSE 4000

VOLUME ["/app/data"]

CMD ["node", "dist/index.js"]
