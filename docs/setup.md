# OS-Specific Setup Guide — InterviewX AI

## Prerequisites
- **Node.js** 20+ (LTS) and **npm**
- **Python** 3.13+
- **PostgreSQL** 18 running locally on port `5432`

---

## Windows (PowerShell)

1. **Create PostgreSQL User & Database**:
   ```powershell
   psql -h 127.0.0.1 -U postgres -c "CREATE USER interviewx_user WITH PASSWORD 'your_password';"
   psql -h 127.0.0.1 -U postgres -c "CREATE DATABASE interviewx_db OWNER interviewx_user;"
   ```

2. **Backend Setup**:
   ```powershell
   cd backend
   Copy-Item .env.example .env
   # Edit .env with your DJANGO_SECRET_KEY and POSTGRES_PASSWORD
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe manage.py migrate
   .\.venv\Scripts\python.exe manage.py runserver 8000
   ```
   > Note: If PowerShell execution policy blocks `npm.ps1`, invoke `npm.cmd` directly.

3. **Frontend Setup**:
   ```powershell
   cd frontend
   Copy-Item .env.example .env.local
   npm.cmd install
   npm.cmd run dev
   ```

---

## macOS / Linux

1. **Create PostgreSQL User & Database**:
   ```bash
   psql -h 127.0.0.1 -U postgres -c "CREATE USER interviewx_user WITH PASSWORD 'your_password';"
   psql -h 127.0.0.1 -U postgres -c "CREATE DATABASE interviewx_db OWNER interviewx_user;"
   ```

2. **Backend Setup**:
   ```bash
   cd backend
   cp .env.example .env
   # Edit .env with your DJANGO_SECRET_KEY and POSTGRES_PASSWORD
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   python manage.py migrate
   python manage.py runserver 8000
   ```

3. **Frontend Setup**:
   ```bash
   cd frontend
   cp .env.example .env.local
   npm install
   npm run dev
   ```
