FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app/backend

RUN apt-get update && apt-get install -y --no-install-recommends \
    postgresql-client \
    libpq-dev \
    gcc \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./

RUN python manage.py collectstatic --noinput || true

EXPOSE 8000

# Daphne ASGI handles both HTTP REST APIs and WebSocket Voice/Proctoring channels
CMD ["daphne", "-b", "0.0.0.0", "-p", "8000", "config.asgi:application"]
