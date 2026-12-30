# Docker Installation & Production Compose Guide

InterviewX AI ships two Compose configurations:
1. **`docker-compose.yml`** (repository root) — Easy local Community Edition setup with localhost-only port bindings (`127.0.0.1:3000`, `127.0.0.1:8000`, `127.0.0.1:5432`).
2. **`deploy/docker-compose.prod.yml`** — Production template adding Nginx TLS termination (`deploy/nginx.conf`), non-root container execution (`UID 1001`), resource limits, and health checks.

## Running Local Docker Compose (`docker-compose.yml`)

### Step 1: Prepare Environment Files
```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```
Set a strong `DJANGO_SECRET_KEY` and `POSTGRES_PASSWORD` inside `backend/.env` (and export `POSTGRES_PASSWORD` or pass `--env-file backend/.env` to Compose).

### Step 2: Host Ollama Networking
Ollama is intentionally **not** embedded inside the backend image (requiring GPU passthrough or >4 GB container layers). Run Ollama on the host machine:
```bash
ollama serve
ollama pull qwen3:4b
```
`docker-compose.yml` configures `OLLAMA_BASE_URL=http://host.docker.internal:11434` via `extra_hosts: host.docker.internal:host-gateway` so containers reach host Ollama cleanly on Windows, macOS, and Linux.
- On Linux, if Ollama binds strictly to `127.0.0.1:11434`, configure `OLLAMA_HOST=0.0.0.0:11434` (firewalled from external LAN traffic) or run Ollama in `--network host`.

### Step 3: Build & Start
```bash
docker compose --env-file backend/.env up --build -d
docker compose logs -f backend
```

> **Note**: Docker CLI was not installed on the original Windows build host during verification; container manifests follow standard non-root Compose specs and should be validated with `docker compose config` on your Docker host before deployment.
