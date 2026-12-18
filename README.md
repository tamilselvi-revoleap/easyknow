# Easyknow

Easyknow is a Chrome extension + FastAPI backend that adds inline plain-English explanations, natural voice playback (Kokoro TTS), and follow-up Q&A directly inside ChatGPT.

---

## Features

- **One-click inline explanations** right below any ChatGPT response.
- **Built-in Kokoro TTS audio player** (Play/Pause, ±10s skip, speed control `0.75×`–`2×`).
- **Follow-up Q&A** with session context and independent per-question custom prompts.
- **Clean plain-text & speech output** (strips Markdown symbols like `**`, `##`, `*`, and backticks so text looks clean and TTS never reads "asterisk" aloud).
- **Automatic Gemini API key failover**: configure an optional `GEMINI_FALLBACK_API_KEY` (or `GEMINI_API_KEYS`) that takes over automatically if your primary key hits quota or rate limits.
- **Configurable Backend URL in UI**: point the Chrome extension to your own Hugging Face Space, cloud server, or `http://127.0.0.1:8000` directly from the extension's gear (`⚙`) menu.

---

## Project Structure

```text
Easyknow/
├── manifest.json            # Chrome Extension (Manifest V3)
├── content.js               # ChatGPT UI injection, audio player & settings
├── .gitignore               # Protects .env and .venv from being committed
└── backend/
    ├── main.py              # FastAPI API, Gemini integration & Kokoro/Voicebox TTS
    ├── app.py               # Gradio entrypoint for Hugging Face Spaces
    ├── requirements.txt     # Python dependencies
    ├── packages.txt         # System apt packages (espeak-ng, libsndfile1) for HF Spaces
    ├── Dockerfile           # Container image for cloud/VPS Docker deployments
    ├── .dockerignore
    └── .env.example         # Environment variable template (never commit .env)
```

---

## Prerequisites

1. **Google Gemini API Key** — get one from [Google AI Studio](https://aistudio.google.com/apikey) (you can optionally create a second key as a fallback).
2. **Google Chrome** (or Chromium-based browser like Brave/Edge/Arc).

> **Security Note:** Never commit `backend/.env` or hardcode API keys in `main.py` or `content.js`. Always store keys in `.env` (local) or your hosting provider's **Secrets / Environment Variables**.

---

## Part 1: Deploy the Backend (Choose One Option)

### Option A: Free Cloud Hosting on Hugging Face Spaces (Recommended, No Credit Card)

Hugging Face Spaces provides **16 GB RAM** for free on **Gradio** spaces—enough to run FastAPI + Kokoro TTS together with zero local processes.

1. Sign in at [huggingface.co/new-space](https://huggingface.co/new-space).
2. Configure the Space:
   - **Space name:** e.g. `easyknow-backend`
   - **Space SDK:** **Gradio** → **Blank**
   - **Space hardware:** **CPU Basic** (Free) *(or ZeroGPU Free)*
   - **Visibility:** **Public** *(required so your Chrome extension can reach the Space without HF auth cookies; your API keys stay private in Space Secrets)*
3. Click **Create Space**.
4. Open **Files → Add file → Upload files** and upload these **4 files** from `backend/` *(keep the `README.md` Hugging Face auto-creates, and **never** upload `.env`)*:
   - `backend/app.py`
   - `backend/main.py`
   - `backend/requirements.txt`
   - `backend/packages.txt`
5. Click **Commit changes to main**.
6. Go to **Settings → Variables and secrets → New secret**:
   - **Name:** `GEMINI_API_KEY` → **Value:** your Gemini API key
   - *(Optional fallback)* **Name:** `GEMINI_FALLBACK_API_KEY` → **Value:** your second Gemini API key
7. Wait for the Space status to become **Running**.
8. Your backend URL will look like:
   `https://<your-username>-easyknow-backend.hf.space`
   Visit `https://<your-username>-easyknow-backend.hf.space/health` to confirm `"status": "healthy"` and `"gemini_configured": true`.

> **Note:** Free Hugging Face Spaces sleep after **48 hours** of inactivity and wake up automatically on the next request (~30–60s cold start).

---

### Option B: Deploy with Docker (VPS, Oracle Cloud Free Tier, Railway, Render, Fly.io, etc.)

> **RAM requirement:** Built-in Kokoro TTS loads PyTorch + Kokoro-82M in memory, so **1.5–2 GB+ RAM** is recommended (for example, Oracle Cloud Always Free ARM VM, Railway, or a standard VPS). Small 512 MB free instances are not enough for local Kokoro TTS.

#### On any Linux server / VPS with Docker:

```bash
git clone https://github.com/pranesh-revoleap/Easyknow.git
cd Easyknow/backend

docker build -t easyknow-backend .

docker run -d \
  --name easyknow-backend \
  --restart unless-stopped \
  -p 8000:7860 \
  -e GEMINI_API_KEY="your_primary_key" \
  -e GEMINI_FALLBACK_API_KEY="your_optional_fallback_key" \
  easyknow-backend
```

Put it behind HTTPS (e.g., Caddy, Nginx, or Cloudflare Tunnel) if connecting from `https://chatgpt.com`.

#### On PaaS platforms (Railway, Fly.io, Render, Cloud Run):
- Point the service root directory to `backend/` and choose **Dockerfile** deployment.
- `Dockerfile` automatically respects the platform's `$PORT` environment variable (defaulting to `7860`).
- Set `GEMINI_API_KEY` (and optionally `GEMINI_FALLBACK_API_KEY`) in the platform's **Environment Variables / Secrets**.

---

### Option C: Run Locally on Your Computer

#### 1. System dependency for Kokoro TTS
- **macOS:** `brew install espeak-ng`
- **Ubuntu/Debian:** `sudo apt-get update && sudo apt-get install -y espeak-ng libsndfile1`

#### 2. Python setup

```bash
git clone https://github.com/pranesh-revoleap/Easyknow.git
cd Easyknow/backend

python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate

pip install -r requirements.txt
cp .env.example .env
```

Edit `backend/.env` and add your `GEMINI_API_KEY` (and optional `GEMINI_FALLBACK_API_KEY`).

#### 3. Start the server

```bash
uvicorn main:app --host 127.0.0.1 --port 8000
```

*(If you already run a local **Voicebox** server on port `17493`, set `TTS_PROVIDER=voicebox`, `VOICEBOX_BASE_URL=http://127.0.0.1:17493`, and `EASYKNOW_VOICE_PROFILE_ID=...` in `backend/.env`.)*

---

## Part 2: Install & Connect the Chrome Extension

1. Download or clone this repository to your computer.
2. Open Chrome and go to `chrome://extensions`.
3. Turn **ON** **Developer mode** (top right).
4. Click **Load unpacked** and select the root `Easyknow` folder (the folder containing `manifest.json` and `content.js`).
5. Open [chatgpt.com](https://chatgpt.com) (refresh the page if it was already open).
6. Click the **Easyknow** icon in the toolbar below any ChatGPT response.
7. Click the **gear (`⚙`)** icon in the Easyknow panel:
   - Enter your deployed **Backend server URL** (for example `https://<your-username>-easyknow-backend.hf.space` or `http://127.0.0.1:8000`).
   - Click **Save URL**.
8. Click the Easyknow button again (or **Apply and regenerate**) to generate your explanation and audio!

---

## Environment Variables Reference

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Yes | — | Primary Google Gemini API key |
| `GEMINI_FALLBACK_API_KEY` | No | — | Backup key used automatically if primary hits quota/rate limit |
| `GEMINI_API_KEYS` | No | — | Extra comma-separated fallback Gemini API keys |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Gemini model ID |
| `TTS_PROVIDER` | No | `kokoro` *(or `voicebox` if profile ID set)* | `kokoro` (built-in) or `voicebox` |
| `KOKORO_LANG_CODE` | No | `a` | `a` (US English), `b` (UK English) |
| `KOKORO_VOICE` | No | `af_heart` | Kokoro voice name |
| `KOKORO_SPEED` | No | `1.0` | Speech speed multiplier |
| `KOKORO_DEVICE` | No | `cpu` | `cpu` or `cuda` |
