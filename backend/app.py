import os
import spaces
import gradio as gr
import uvicorn

from main import app as fastapi_app, GEMINI_MODEL, KOKORO_VOICE, TTS_PROVIDER


@spaces.GPU
def gpu_status_check():
    return "ZeroGPU worker ready."


with gr.Blocks(title="Easyknow Backend") as demo:
    gr.Markdown(
        f"""
        # Easyknow Backend
        FastAPI + Gemini + Kokoro TTS backend is running.

        - **Model:** `{GEMINI_MODEL}`
        - **TTS Provider:** `{TTS_PROVIDER}`
        - **Voice:** `{KOKORO_VOICE}`
        - **API Health:** [`/health`](/health)
        """
    )
    status_btn = gr.Button("Check ZeroGPU Status")
    status_out = gr.Textbox(label="ZeroGPU Status")
    status_btn.click(fn=gpu_status_check, outputs=status_out)


if os.getenv("SPACES_ZERO_GPU", "").lower() in ("1", "true", "yes"):
    try:
        demo.launch(
            prevent_thread_lock=True,
            server_name="127.0.0.1",
            server_port=7899,
            quiet=True,
            show_error=False,
            ssr_mode=False,
        )
    except Exception as exc:
        print(f"ZeroGPU throwaway launch note: {exc}", flush=True)

app = gr.mount_gradio_app(fastapi_app, demo, path="/", ssr_mode=False)


if __name__ == "__main__":
    port = int(os.getenv("GRADIO_SERVER_PORT") or os.getenv("PORT") or "7860")
    print(
        f"Starting Easyknow server on 0.0.0.0:{port} "
        f"(GRADIO_SERVER_PORT={os.getenv('GRADIO_SERVER_PORT')}, "
        f"PORT={os.getenv('PORT')}, SPACES_ZERO_GPU={os.getenv('SPACES_ZERO_GPU')})",
        flush=True,
    )
    uvicorn.run(app, host="0.0.0.0", port=port)
