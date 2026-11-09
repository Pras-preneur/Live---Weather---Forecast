# ---- Weather Preparedness API ----
FROM node:22-alpine AS base
WORKDIR /app
ENV NODE_ENV=production

# Install production deps only (layer cached while package*.json is unchanged)
COPY package*.json ./
RUN npm ci --omit=dev 2>/dev/null || npm install --omit=dev && npm cache clean --force

COPY src ./src
COPY scripts ./scripts

# Run as the unprivileged "node" user
USER node
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT:-5000}/api/v1/health >/dev/null || exit 1

CMD ["node", "src/server.js"]
