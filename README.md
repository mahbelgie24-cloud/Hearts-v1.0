# Hearts - Online Multiplayer Card Game

Hearts is a real-time four-player card game with private hands, server-authoritative rules, AI bot fill, accounts, profiles, and game history. The application is built as a production-style full-stack system with a pure JavaScript game engine, a Node.js/Socket.io backend, and a responsive React frontend.

## Features

- Real-time 4-player Hearts
- AI bots with Easy and Medium difficulty
- Room browser and spectator mode
- Player statistics and game history
- Secure account system with bcrypt password auth
- Change-password and forgot/reset-password flows
- Mobile-responsive React interface
- Docker production setup with PostgreSQL, Redis, backend, frontend, and nginx

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React 19, Vite, Framer Motion, Socket.io Client |
| Backend | Node.js, Express 5, Socket.io |
| Game Engine | Plain JavaScript, deterministic seedable shuffle |
| Database | PostgreSQL 16 |
| Cache | Redis 7 |
| Auth | JWT, bcrypt |
| Deploy | Docker, Docker Compose, nginx |

## Quick Start (Development)

### Prerequisites

- Node.js 20+
- Docker
- Docker Compose

### 1. Start services

```bash
docker compose up -d
```

### 2. Install dependencies

```bash
npm install
cd hearts-ui && npm install && cd ..
```

### 3. Configure environment

```bash
cp .env.example .env
# Edit .env and set JWT_SECRET. Use at least 32 characters in development.
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 4. Run migrations and seed

```bash
npm run migrate
npm run seed:dev
```

Seeded QA accounts:

```text
alice / password123
bob / password123
carol / password123
dave / password123
```

### 5. Start the app

```bash
# Terminal 1 - backend
npm run dev

# Terminal 2 - frontend
cd hearts-ui && npm run dev
```

Open: http://localhost:5173

## Running Tests

```bash
npm test
npm test -- --coverage
cd hearts-ui && npx playwright test
```

Authenticated Playwright checks require the backend, PostgreSQL, Redis, and seed data to be running:

```bash
npm run seed:dev
cd hearts-ui && AUTH_E2E=1 npx playwright test
```

## Production Deployment

```bash
cp .env.production.example .env.production
# Fill in all values in .env.production, especially JWT_SECRET, DATABASE_URL, REDIS_URL, SMTP_URL, and ALLOWED_ORIGINS.
docker compose -f docker-compose.prod.yml up -d
```

Production password reset requires a real SMTP provider. Development and test environments can omit `SMTP_URL`; reset links are logged instead of sent.

## Docker Images

```bash
docker build -t hearts-backend .
docker build -t hearts-frontend -f hearts-ui/Dockerfile.frontend hearts-ui/
```

## Port Conflicts

If port 6379 (Redis) or 5432 (PostgreSQL) is already in use on your machine:

Option 1: stop the conflicting service.

```bash
sudo lsof -i :6379
kill <pid>
```

On Windows:

```bat
netstat -ano | findstr :6379
taskkill /PID <pid>
```

Option 2: change the mapped host port without editing Docker Compose.

```bash
REDIS_HOST_PORT=6380 docker compose up -d
```

Then set:

```bash
REDIS_URL=redis://localhost:6380
```

Only the host port changes. The container port must remain `6379`.

## Architecture

```text
hearts-ui/             React SPA
hearts-core/           Pure Hearts game engine
src/server.js          Express + Socket.io entrypoint
src/routes/            REST API routes
src/services/          Business logic and persistence
src/sockets/           Real-time event handlers
src/utils/             Sanitization, locks, timers, bot runner, sweepers
src/db/migrations/     PostgreSQL schema migrations
docker-compose.yml     Local PostgreSQL and Redis
docker-compose.prod.yml Production stack
```

## Security Notes

- Passwords are hashed with bcrypt.
- JWTs use HS256 and expire by default after 24 hours.
- Forgot-password responses do not reveal whether an email exists.
- Reset tokens are SHA-256 hashed in the database, expire after 1 hour, and are single-use.
- Game state sent to clients is sanitized so opponents and spectators never receive hidden hands.
- Redis is required in production; in-memory fallback is development-only.
