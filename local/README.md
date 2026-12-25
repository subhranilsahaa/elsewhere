# Elsewhere — local Qwen setup (Windows)
The public website and Neon data stay hosted. Your laptop can optionally run the inference model. This is **not** an Ollama-specific integration. The Python agent connects outward over authenticated TLS WebSockets to the Cloudflare Worker, and requests inference only from a loopback OpenAI-compatible API. No port forwarding, custom domain, inbound firewall exception, or publicly exposed model server.

## Recommended first model
For an RTX 4050 with 6 GB VRAM and 16 GB system RAM, begin with [Qwen3-4B-Instruct-2507](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507), Q4_K_M GGUF ([a quantized build](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF)). A 4-bit 4B model is a much better fit than the cloud Qwen3.8-27B. Start at 4,096 context tokens and increase to 8,192 if VRAM allows and longer prompts require it. Real speed and fidelity need testing. The 27B quantized file alone is around 19 GB; the model plus runtime/context cannot comfortably fit a 6 GB GPU and 16 GB RAM. You can experiment with CPU offload on a larger-memory machine.

## 1 — Start a local model server
**Simplest, without Ollama: LM Studio**
1. Install [LM Studio](https://lmstudio.ai/) from its official site. Download the Qwen3-4B-Instruct-2507 GGUF Q4_K_M variant, load it with GPU offload and a 4,096 or 8,192 token context.
2. Go to the Developer/local-server screen, start the server on port 1234, and keep it bound to localhost only. Do not enable "serve on local network."
3. Check PowerShell: `Invoke-RestMethod http://127.0.0.1:1234/v1/models`. The model should be listed. If you load more than one model, note the exact identifier.
   
**Alternative: llama.cpp** — obtain the official CUDA Windows package from the [llama.cpp releases](https://github.com/ggml-org/llama.cpp/releases), put the model GGUF file in a local directory, and run from its binary folder:
```powershell
.\llama-server.exe -m "C:\models\Qwen3-4B-Instruct-2507-Q4_K_M.gguf" --host 127.0.0.1 --port 8080 -ngl 99 -c 4096
```
Adjust paths, context or GPU layers if your GPU runs out of memory. The bridge accepts base URL `http://127.0.0.1:8080/v1`. Check its /v1/models endpoint. Ollama and other compatible local servers also work, if preferred.

## 2 — Pair the bridge once (distinct from the admin key)
1. Open the [Elsewhere Worker settings](https://dash.cloudflare.com/2c92823e1875df6fcf2e97fe86624145/workers/services/view/elsewhere/production/settings).
2. In **Variables and secrets → Production**, add a new **Secret** named `LOCAL_BRIDGE_KEY`. Generate a strong random value locally, e.g. PowerShell `py -c "import secrets; print(secrets.token_urlsafe(32))"`. Save the key in your password manager and paste it into the secret value. Do not send it in chat, commit it, or use the admin access key. Click Deploy. This is separate from the existing DATABASE_URL, SESSION_SECRET and ADMIN_KEY; don't modify those.
3. Optional: add a plain text variable `INFERENCE_MODE` with one of `auto`, `local`, or `cloud`. If it is unset, adding the bridge key enables auto fallback; without the bridge key, the default is cloud. Existing Dashboard variables are retained by future builds.

## 3 — Run the agent
Download/clone the private Elsewhere repository on your laptop (GitHub login may be necessary if cloning from a new device). Open PowerShell in its project folder. Run:
```powershell
py -m pip install -r local/requirements.txt
py local/bridge.py
```
The script first checks the model server and automatically selects its only loaded model. It prompts (without echo) for your **LOCAL_BRIDGE_KEY**. It should print "Connected to Elsewhere. Local inference online." Keep the terminal and model server running. For llama.cpp:
```powershell
py local/bridge.py --base-url http://127.0.0.1:8080/v1
```
If you have multiple loaded models, add `--model "exact-model-id-from-/v1/models"`. The terminal does not print prompts, replies or the bridge key. If your local model server requires an API key, use the `LOCAL_MODEL_API_KEY` environment variable, which is sent only to loopback.

## 4 — Choose or change providers/models
| Setting | Behavior |
|---|---|
| INFERENCE_MODE=cloud | Cloudflare only, regardless of laptop connection |
| INFERENCE_MODE=auto | Prefer cloud; use the connected local model if cloud hits application/provider quota or fails before sending reply text |
| INFERENCE_MODE=local | Use only the laptop; errors clearly when it is offline or busy |
| QWEN_MODEL | Cloudflare Workers AI model ID (default `@cf/qwen/qwen3.8-27b`) |
| local bridge --model | Exact model ID of a model loaded in your local API; restart the agent after switching |
Change Worker text variables in Production settings and Deploy. No code changes necessary. To change the local model, unload/load a new one on the laptop, then restart the bridge. It announces the active model automatically. Admin Studio shows configured mode, cloud model and local model status. Reload the website after changing settings. The chat identifies the actual provider when a response begins.

## Limits, privacy and troubleshooting
- The cloud app has a separate 60-generation daily global cap (midnight UTC). Local inference has separate protective limits (100 generations per anonymous session and 150 global per UTC day), and the single laptop serves one active generation at a time. No provider API payment is configured. Free Cloudflare Durable Object limits still apply.
- Auto fallback occurs for quota/availability failures before reply text is sent; it never switches models in the middle of a reply. When laptop is offline, use cloud or wait for its quota to reset. A closed laptop, sleep, stopped model server or stopped bridge interrupts local inference.
- All chats still persist in Neon. When using local mode, conversation context is sent to the paired laptop, as it is to a cloud inference provider in cloud mode. The agent does not log conversation text, but the local model server may keep its own logs. Review those settings before inviting public users. Disable the bridge/remove its secret if you no longer want the laptop to receive bot requests.
- If the local model errors on context size, set its context to 8192 or shorten persona packages; choose a smaller quantization if VRAM runs out. Local jobs time out after three minutes. If authorization fails, check the exact bridge key and Worker deployment.
- The bridge can be run on another computer with sufficient memory later without changing the website. Stop the previous agent before connecting another.
- This release includes automated relay protocol and local agent tests; a real laptop model connection must be tested after you pair the key and start a model.
