# Utilisé par Google Cloud Run pour construire le serveur.
FROM python:3.13-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .

ENV PYTHONUNBUFFERED=1
RUN useradd --no-create-home app
USER app

# Cloud Run choisit le port et le donne dans PORT.
CMD ["sh", "-c", "exec uvicorn server:app --host 0.0.0.0 --port ${PORT:-8080}"]
