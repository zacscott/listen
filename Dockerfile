# Builds the site and serves it with nginx.
#
#   docker build -t listen .
#   docker run -p 9246:8080 listen
#
# The "dist" stage holds only the built site, so the release workflow can take it out of the same build:
#   docker buildx build --target dist --output type=local,dest=dist .

# The site is the same on every platform, so it is built once, on the platform of the machine that builds.
FROM --platform=$BUILDPLATFORM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Downloads the models from Hugging Face into public/, then builds into dist/.
RUN npm run build

FROM scratch AS dist
COPY --from=build /app/dist/ /

FROM nginxinc/nginx-unprivileged:1-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/
EXPOSE 8080
