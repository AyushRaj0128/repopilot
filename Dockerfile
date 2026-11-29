# Multi-stage Dockerfile for RepoPilot Server
FROM node:20-alpine AS base
WORKDIR /app

# Stage 1: Install dependencies and build
FROM base AS builder
COPY package.json package-lock.json* ./
COPY packages/ packages/
COPY apps/ apps/

RUN npm install
RUN npm run build --workspace=@repopilot/shared
RUN npm run build --workspace=@repopilot/server

# Stage 2: Production runner
FROM base AS runner
ENV NODE_ENV=production
WORKDIR /app

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 repopilot

COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY packages/shared/dist packages/shared/dist
COPY apps/server/package.json apps/server/
COPY apps/server/dist apps/server/dist

RUN npm install --omit=dev --workspace=@repopilot/server --workspace=@repopilot/shared

USER repopilot

EXPOSE 3000
CMD ["node", "apps/server/dist/index.js"]
