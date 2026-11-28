# Dockerfile for Ransomware Rescue - Student Vault
# Matches local Python 3.13 environment and runs cleanly in Floci/Docker without host venv

FROM python:3.13-slim

WORKDIR /app

# Install system utilities
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && pip install --no-cache-dir "Flask>=3.0.0" "boto3>=1.34.0"

# Copy application code, templates, static assets, and config
COPY . .

ENV FLOCI_ENV=true \
    PORT=5000 \
    PYTHONUNBUFFERED=1

EXPOSE 5000

CMD ["python", "app.py"]
