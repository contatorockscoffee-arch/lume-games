FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY server.js catalogo.js conta-catalogo.js ligacoes.js tv-listas.js ./
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node","server.js"]

