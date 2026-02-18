# Use official Node.js 24 image
FROM node:24

# Set working directory
WORKDIR /app

# Copy package.json and package-lock.json
COPY package*.json ./

# Install dependencies
RUN npm install

# Copy all backend files
COPY . .

# Expose port 3000
EXPOSE 3000

# Run the backend
CMD ["node", "server.js"]
