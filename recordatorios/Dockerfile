# Se construye desde la raíz del proyecto (usa src/config.js):
#   docker compose build recordatorios
FROM node:22-alpine
ENV NODE_ENV=production LOG_DIR=/app/logs
WORKDIR /app
COPY package.json ./package.json
COPY src/config.js ./src/config.js
COPY server/logArchivo.mjs ./server/logArchivo.mjs
COPY recordatorios/recordatorios.mjs recordatorios/programador.mjs ./recordatorios/
RUN mkdir -p /app/logs && chown -R node:node /app
USER node
CMD ["node", "recordatorios/programador.mjs"]
