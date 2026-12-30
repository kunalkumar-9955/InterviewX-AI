# Linux Installation & Run Guide

> Note: Shell scripts target Ubuntu/Debian/Fedora-family Bash environments.

## 1. System Prerequisites

Ensure Python `3.12+` (with `venv` & `pip`), Node.js `20+`, PostgreSQL `18` (or `16+`), and `build-essential` are installed:
```bash
sudo apt-get update
sudo apt-get install -y python3 python3-venv python3-pip postgresql postgresql-client build-essential
```
Install Ollama from https://ollama.com/ and download the default model:
```bash
ollama pull qwen3:4b
```

## 2. Configure PostgreSQL

```bash
sudo -u postgres psql -c "CREATE USER interviewx_user WITH PASSWORD 'replace-with-strong-password';"
sudo -u postgres psql -c "ALTER USER interviewx_user CREATEDB;"
sudo -u postgres psql -c "CREATE DATABASE interviewx_db OWNER interviewx_user;"
```

## 3. Setup, Start & Stop

```bash
chmod +x scripts/setup-linux.sh scripts/start-linux.sh scripts/stop-linux.sh
./scripts/setup-linux.sh
./scripts/start-linux.sh
# Stop when finished:
./scripts/stop-linux.sh
```
