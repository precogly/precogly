# Built from the repository root, as the backend is.

# ---- Development ----
FROM node:22-alpine AS dev

WORKDIR /app

COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci

COPY frontend/ .

EXPOSE 5173

CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

# ---- Build ----
FROM node:22-alpine AS build

WORKDIR /app

COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci

COPY frontend/ .
# The commit, for files the guest editor saves. `.gi[t]` matches nothing in a
# source zip, where a plain `.git` would fail the build.
COPY docker/read-commit.sh .gi[t] /source/
RUN VITE_PRECOGLY_COMMIT="$(sh /source/read-commit.sh /source)" npm run build

# ---- Production ----
FROM nginx:alpine AS prod

COPY --from=build /app/dist /usr/share/nginx/html
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
