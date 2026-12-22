FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json ./
COPY apps ./apps
COPY packages ./packages
RUN npm install
RUN npm run db:generate
RUN npm run build:bot

FROM node:20-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/apps/bot/package.json ./apps/bot/package.json
COPY --from=build /app/apps/bot/dist ./apps/bot/dist
COPY --from=build /app/packages/database/prisma ./packages/database/prisma
CMD ["npm", "--workspace", "@noise-bot/bot", "run", "start"]
