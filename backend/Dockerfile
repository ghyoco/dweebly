FROM node:24-slim

WORKDIR /app

COPY package.json tsconfig.json ./
COPY src ./src
COPY data/japun-web.json data/japun.sqlite ./data/

RUN mkdir -p /var/lib/japun && chown -R node:node /app /var/lib/japun

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8787
ENV SYNC_DB_PATH=/var/lib/japun/sync.sqlite

USER node

VOLUME ["/var/lib/japun"]
EXPOSE 8787

CMD ["node", "src/server.ts"]
