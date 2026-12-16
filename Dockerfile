# The hosted voice server (docs/plans/hosted-voice/design.md). Node 26 runs the .ts files
# natively, so there is no build step. `ws` is the only runtime dependency.
FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# The server imports src/ (sim, airport, voice, server), data/airlines.json (callsigns.ts)
# and the airport files. data/airports/raw is source material for the importer, so it stays out.
COPY src ./src
COPY data/airlines.json ./data/airlines.json
COPY data/airports/*.json ./data/airports/

CMD ["node", "src/server/main.ts", "--public"]
