# Isolated non-root multi-language sandbox image for InterviewX AI Coding Assessments.
# Build manually on hosts with Docker Engine/Desktop:
#   docker build -f deploy/code-runner.Dockerfile -t interviewx-code-runner:latest .
FROM debian:bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    g++ \
    openjdk-17-jdk-headless \
    python3 \
    nodejs \
    && rm -rf /var/lib/apt/lists/*

RUN mkdir -p /work && chmod 755 /work

USER 65534:65534
WORKDIR /work
