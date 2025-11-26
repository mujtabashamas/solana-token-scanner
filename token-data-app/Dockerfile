# uWebSockets.js v20.56 requires GLIBC 2.38+
FROM node:24-trixie-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 python3-pip make g++ bash ca-certificates \
    libc6 libc6-dev zlib1g-dev libssl-dev \
    && rm -rf /var/lib/apt/lists/*

# Copy only package files first for caching
COPY package.json yarn.lock ./

# Install dependencies
RUN yarn install --frozen-lockfile

# Copy source code
COPY . .

# Expose service port
EXPOSE 3000

# Default start command - using uWS for better performance
CMD ["yarn", "start:uws"]
