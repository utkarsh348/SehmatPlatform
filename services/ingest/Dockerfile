FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages packages
COPY services services
COPY middleware middleware
# Use hoisted node_modules so runtime can resolve ingest deps (fastify, ioredis, etc.)
RUN echo "shamefully-hoist=true" >> .npmrc
RUN npm install -g pnpm && pnpm install --frozen-lockfile
RUN pnpm --filter @sehmat/ingest build

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/services/ingest/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/services/ingest/package.json ./
USER node
CMD ["node", "dist/server.js"]
