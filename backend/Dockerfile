FROM node:20-slim AS runner

WORKDIR /app

ENV NODE_ENV=production

# Install production dependencies first (utilizes Docker layer caching)
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy application code
COPY knexfile.js ./
COPY src/ ./src/
COPY docker-entrypoint.sh ./

# Fix any Windows CRLF endings and ensure executable permissions
RUN sed -i 's/\r$//' docker-entrypoint.sh && chmod +x docker-entrypoint.sh

# Least privilege: the API never needs root (the code is read-only for this user).
USER node

EXPOSE 5000

# Health check without extra tools (curl is not installed in the image).
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:5000/api/v1/health', r => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "src/server.js"]
