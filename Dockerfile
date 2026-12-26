# Runs the gateway and the web app on a server. See docs/HOSTING.md.
FROM node:24-bookworm-slim
WORKDIR /app
RUN npm install --global pnpm@11.17.0
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build:web
ENV NODE_ENV=production
CMD ["node", "--import", "tsx", "scripts/hosted.ts"]
