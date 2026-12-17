# ---------- 1) Compilación (Vite + TypeScript corren solo aquí) ----------
FROM node:22-alpine AS compilacion
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json capacitor.config.ts ./
COPY public ./public
COPY src ./src
RUN npm run build

# ---------- 2) Imagen final: Node sin dependencias + dist ----------
FROM node:22-alpine
ENV NODE_ENV=production PORT=8080 DIST_DIR=/app/dist LOG_DIR=/app/logs
WORKDIR /app
COPY server ./server
COPY --from=compilacion /app/dist ./dist
RUN mkdir -p /app/logs && chown -R node:node /app
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/salud || exit 1
CMD ["node", "server/server.mjs"]
