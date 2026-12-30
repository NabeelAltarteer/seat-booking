# Build from the repository root: the lockfile is shared by all workspaces.
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY api/package.json api/
COPY web/package.json web/
RUN npm ci -w api
COPY api api
WORKDIR /app/api
RUN npm run build
ENV NODE_ENV=production
USER node
CMD ["node", "dist/main.js"]
