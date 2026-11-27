# Dockerfile for Ransomware Rescue - Student Vault
# Enables running in containerized environments (Floci cloud environment) without host Python venv

FROM python:3.11-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    git \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements and install
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
RUN pip install --no-cache-dir boto3

# Copy application files
COPY . .

# Set environment defaults
ENV FLOCI_ENV=true \
    PORT=5000 \
    PYTHONUNBUFFERED=1

EXPOSE 5000

CMD ["python", "app.py"]
