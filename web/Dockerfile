# Build from the repository root: the lockfile is shared by all workspaces.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY api/package.json api/
COPY web/package.json web/
RUN npm ci -w web
COPY web web
RUN npm run build -w web

FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/web/.next/standalone ./
COPY --from=build /app/web/.next/static web/.next/static
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
USER node
CMD ["node", "web/server.js"]
