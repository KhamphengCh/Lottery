FROM node:20-alpine

WORKDIR /app

# Install pnpm v9 (matches lockfileVersion: '9.0')
RUN npm install -g pnpm@9

# Copy only package files (pnpm-workspace.yaml excluded via .dockerignore)
COPY package.json pnpm-lock.yaml ./

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy source code (node_modules and pnpm-workspace.yaml excluded via .dockerignore)
COPY . .

# Build the app
RUN pnpm run build

# Expose port 3000
EXPOSE 3000

# Bind to all interfaces so Docker port mapping works
ENV HOSTNAME=0.0.0.0

# Start the app
CMD ["pnpm", "run", "start"]
