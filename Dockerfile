# 결과물은 순수 JS라 한 번만 빌드해서 amd64, arm64 이미지에 같이 씁니다.
FROM --platform=$BUILDPLATFORM node:24-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev && ! find node_modules -name '*.node' | grep .

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=80
COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/server ./server
COPY --from=builder /app/dist ./dist
USER 1000
EXPOSE 80
CMD ["node", "server/index.js"]
