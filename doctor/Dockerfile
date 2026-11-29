FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm i --no-save tsx@4
COPY tsconfig.json ./
COPY src ./src
ENV PORT=8080
USER node
CMD ["npx", "tsx", "src/server.ts"]
