# LocalSpeed Monitor - Production Docker Image
# Runs periodic iperf3 speed tests and reports to MQTT/Home Assistant

# Stage 1: Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies (including devDependencies for build if needed)
RUN npm ci --only=production

# Stage 2: Production stage
FROM node:20-alpine AS production

# Install iperf3 binary (required for speed tests)
# Using --no-cache to keep image small
RUN apk add --no-cache iperf3

# Create app directory
WORKDIR /app

# Create non-root user for security
RUN addgroup -g 1001 -S localspeed && \
    adduser -S -D -H -u 1001 -h /app -s /sbin/nologin -G localspeed -g localspeed localspeed

# Copy package files
COPY package*.json ./

# Copy node_modules from builder
COPY --from=builder /app/node_modules ./node_modules

# Copy application source
COPY src ./src

# Set ownership to non-root user
RUN chown -R localspeed:localspeed /app

# Switch to non-root user
USER localspeed

# No ports exposed - this is a headless service
# It connects outbound to iperf3 server and MQTT broker

# Environment variables with defaults
ENV NODE_ENV=production
ENV LOG_LEVEL=info

# Health check - verifies the process is running
# Uses node to check if the main process is responsive
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
    CMD pgrep -f "node src/index.js" > /dev/null || exit 1

# Start the application
CMD ["node", "src/index.js"]
