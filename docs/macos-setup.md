# macOS Installation & Run Guide

> Note: Shell scripts follow standard POSIX/Bash conventions for Apple Silicon / Intel macOS; verify locally against your Homebrew toolchain.

## 1. Prerequisites (Homebrew Example)

```bash
brew install python@3.13 node postgresql@18
brew services start postgresql@18
```
Install Ollama from https://ollama.com/ and run:
```bash
ollama pull qwen3:4b
```

## 2. Create PostgreSQL User & Database

```bash
psql postgres -c "CREATE USER interviewx_user WITH PASSWORD 'replace-with-strong-password';"
psql postgres -c "ALTER USER interviewx_user CREATEDB;"
psql postgres -c "CREATE DATABASE interviewx_db OWNER interviewx_user;"
```

## 3. Automated Setup, Start & Stop

```bash
chmod +x scripts/setup-macos.sh scripts/start-macos.sh scripts/stop-macos.sh
./scripts/setup-macos.sh
# Update POSTGRES_PASSWORD in backend/.env if newly created, then run migrations if prompted
./scripts/start-macos.sh
# Stop services when finished:
./scripts/stop-macos.sh
```
