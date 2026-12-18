FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    TTS_PROVIDER=kokoro \
    KOKORO_LANG_CODE=a \
    KOKORO_VOICE=af_heart \
    HOME=/home/user \
    HF_HOME=/home/user/.cache/huggingface \
    PATH="/home/user/.local/bin:$PATH"

RUN apt-get update && apt-get install -y --no-install-recommends \
    espeak-ng \
    libsndfile1 \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 1000 user
USER user
WORKDIR /home/user/app

COPY --chown=user:user requirements.txt ./requirements.txt

# Install CPU-only PyTorch first to keep the image small and build fast on Spaces
RUN pip install --user --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch \
    && pip install --user --no-cache-dir -r requirements.txt

# Pre-cache Kokoro model & default voice so cold starts after 48h sleep are fast
RUN python -c "from kokoro import KPipeline; p = KPipeline(lang_code='a'); p.load_voice('af_heart')"

COPY --chown=user:user main.py ./main.py

EXPOSE 7860

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-7860}"]
