# syntax=docker/dockerfile:1

# ---- Build stage: install exact dependencies and build the static bundle ----
FROM node:24.22.3-alpine3.24 AS build
WORKDIR /app
ENV CI=true
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---- Runtime stage: tiny static server, no Node, no secrets ----
FROM nginx:1.29.8-alpine3.23 AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
COPY licenses /usr/share/nginx/html/licenses
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/healthz >/dev/null || exit 1
CMD ["nginx", "-g", "daemon off;"]
