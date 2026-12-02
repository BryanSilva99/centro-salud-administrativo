FROM node:24-bookworm-slim AS build
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY src/ src/
COPY public/ public/
RUN npm run build

FROM nginx:1.28-alpine AS runtime
ENV PORT=80 BACKEND_SCHEME=http BACKEND_HOST=backend:8080
ENV NGINX_ENVSUBST_FILTER="^(PORT|BACKEND_SCHEME|BACKEND_HOST)$"
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /build/dist/ /usr/share/nginx/html/
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --retries=5 \
    CMD wget -q -O /dev/null "http://127.0.0.1:${PORT:-80}/health" || exit 1
