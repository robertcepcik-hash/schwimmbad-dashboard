FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server.js erster-admin.js ./
COPY schnittstellen ./schnittstellen
COPY public ./public
USER node
EXPOSE 8080
CMD ["node", "server.js"]
