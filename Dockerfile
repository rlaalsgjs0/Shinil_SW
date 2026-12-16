FROM node:24-bookworm-slim
WORKDIR /app
COPY . ./
RUN npm install --omit=dev --ignore-scripts
RUN chmod -R a+rX /app && install -d -o node -g node -m 0700 /data
USER node
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "server.mjs"]
