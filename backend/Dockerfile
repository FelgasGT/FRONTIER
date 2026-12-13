FROM node@sha256:6bd9ab43c0ec0190ca7b2d193906cb8b7edf6e7f4afa43ddeccd6452710bffb5
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY backend/server.cjs backend/schema.sql backend/migrate-morrow.cjs backend/migrate-human-signals.cjs backend/migrate-homebase.cjs backend/migrate-anchorage-black-hole.cjs backend/migrate-anchorage-depot.cjs backend/exploration.cjs backend/social.cjs backend/arena.cjs backend/party.cjs ./
COPY game/*.js ./game/
USER node
EXPOSE 3000
CMD ["node","server.cjs"]
