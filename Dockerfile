# ECHOS // ΗΧΟΣ — web app + companion server
FROM node:22-bookworm-slim AS web
WORKDIR /web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg tini && rm -rf /var/lib/apt/lists/*
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server/src ./src
COPY --from=web /web/dist /app/web/dist
ENV NODE_ENV=production PORT=8080 ECHOS_WEB_DIR=/app/web/dist ECHOS_MUSIC_DIR=/music ECHOS_DATA_DIR=/data ECHOS_ORIGINALS_DIR=/data/originals
EXPOSE 8080
USER node
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "src/index.js"]
