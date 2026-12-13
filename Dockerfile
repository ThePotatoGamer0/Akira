# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ pkg-config \
    libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json prisma.config.ts tsconfig.json ./
COPY prisma ./prisma
COPY packages/core/package.json ./packages/core/package.json
COPY webui/server/package.json ./webui/server/package.json
ENV DATABASE_URL=file:/data/akira.db
# One install for the whole workspace: the bot, @akira/core and the WebUI API share this lockfile.
RUN npm ci

COPY src ./src
COPY packages/core/tsconfig.json ./packages/core/tsconfig.json
COPY packages/core/src ./packages/core/src
COPY webui/server/src ./webui/server/src
COPY webui/server/tsconfig.json ./webui/server/tsconfig.json
COPY scripts/build.mjs scripts/slim-runtime.mjs ./scripts/
COPY input ./input

# TypeScript is compiled here, once, each package beside its own source:
#   packages/core/src -> packages/core/dist, src -> dist, webui/server/src -> webui/server/dist.
# The generated Prisma client lives in packages/core/src/generated, so it is compiled with the core.
RUN npx prisma generate && node scripts/build.mjs

# Drop tsx, esbuild and node-gyp. The native modules stay as built.
# prune keeps typescript (an optional peer of Prisma) and the @types packages that Prisma and
# discord.js depend on, but nothing loads them at run time, so they are removed by hand.
RUN mkdir -p webui/server/node_modules \
  && npm prune --omit=dev \
  && rm -rf node_modules/prisma node_modules/typescript node_modules/@types webui/server/node_modules/typescript webui/server/node_modules/@types \
  && rm -f node_modules/.bin/tsc node_modules/.bin/tsserver webui/server/node_modules/.bin/tsc webui/server/node_modules/.bin/tsserver \
  && for tree in node_modules webui/server/node_modules; do \
       for pkg in tsx typescript esbuild @types; do test ! -e "$tree/$pkg" || { echo "$tree/$pkg is still installed" >&2; exit 1; }; done; \
     done \
  && test ! -e node_modules/prisma || { echo "the Prisma CLI is still installed" >&2; exit 1; }

# Then trim what the Prisma CLI carries but never runs here, the unused databases' query
# compilers, and type declarations. The migration below is the guard: if a Prisma upgrade starts
# loading something that was removed, the build fails here, not at container start.
RUN node scripts/slim-runtime.mjs \
  && rm -f /tmp/build-check.db* \
  && DATABASE_URL=file:/tmp/build-check.db node dist/init/migrate.js \
  && rm -f /tmp/build-check.db* \
  && npm cache clean --force

FROM node:22-bookworm-slim
ARG GIT_COMMIT=unknown
ARG BUILD_TIME=unknown
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    libcairo2 libpango-1.0-0 libpangocairo-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 \
    fonts-liberation \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV WEBUI_SERVER_PORT=3333
ENV AKIRA_INTERNAL_PORT=3847
ENV BOT_INTERNAL_URL=http://127.0.0.1:3847
ENV AKIRA_GIT_COMMIT=$GIT_COMMIT
ENV AKIRA_BUILD_TIME=$BUILD_TIME

# Only what runs: compiled JavaScript, production node_modules, and the data the bot reads.
# The package.json files stay because they mark each package as ES modules, and node_modules/@akira/core
# is a link to packages/core that Node follows through that package's "exports" map into dist.
# No TypeScript source is copied: the workers pick the .ts file when one sits beside them.
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/prisma.config.ts ./prisma.config.ts
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/input ./input
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/packages/core/package.json ./packages/core/package.json
COPY --from=build /app/packages/core/dist ./packages/core/dist
COPY --from=build /app/webui/server/package.json ./webui/server/package.json
COPY --from=build /app/webui/server/node_modules ./webui/server/node_modules
COPY --from=build /app/webui/server/dist ./webui/server/dist
COPY docker/start.sh /start.sh
RUN chmod +x /start.sh

EXPOSE 3333
HEALTHCHECK --start-period=180s --interval=30s --timeout=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3333/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["/start.sh"]
