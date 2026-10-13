# --- Stage 1: Build the App ---
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files first (better caching)
COPY package*.json ./
RUN npm ci

# Copy the rest of the source code
COPY . .

# Build the NestJS app
RUN npm run build

# --- Stage 2: Run the App ---
FROM node:20-alpine AS runner
ENV TZ=Asia/Kolkata

WORKDIR /app

# Install only production dependencies (smaller image)
COPY package*.json ./
RUN npm ci --only=production

# Copy built files from the 'builder' stage
# dist/data-source.js is included here — required for migration:run to work
COPY --from=builder /app/dist ./dist

# Expose the port
EXPOSE 3000

# Run pending migrations, then start the app. Uses the typeorm binary from
# node_modules directly (available transitively via @nestjs/typeorm) rather
# than `npx typeorm`, which would re-download the CLI on every container start.
CMD ["sh", "-c", "./node_modules/.bin/typeorm migration:run -d dist/data-source.js && node dist/main"]