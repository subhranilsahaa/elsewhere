# Elsewhere — laptop connector (Windows)

1. Install [LM Studio](https://lmstudio.ai/) and download a small instruct GGUF model (for a 6 GB GPU, try Qwen3-4B-Instruct-2507 Q4_K_M). Load it, open Developer, start the local API server (port 1234; leave network exposure off).
2. Open [Admin Studio](https://elsewhere.subhranilsaha.workers.dev/admin) and sign in with your admin key. Download the Windows connector and extract the ZIP.
3. Double-click **Start Elsewhere.cmd**. If Python is missing, the launcher offers the official download page. On the first run it asks to install a small dependency into its own virtual environment.
4. Click **Pair laptop** in Studio and copy the one-time code into the connector window. The code is hidden while pasting; press Enter. Do not enter your admin password. It expires after 10 minutes.
5. The connector detects the local server and loaded model, then reports “Connected to Elsewhere.” Refresh Studio to see the status. Keep the launcher and LM Studio running.

Pairing automatically selects Auto mode (cloud first, laptop fallback). In Studio choose Local only to test your laptop, or Cloud only to disable local inference. The connector remembers its credential in Windows user-scoped encrypted storage; reopen it next time and it reconnects. Disconnect laptop in Studio to revoke its credential.

Changing models: stop the connector (Ctrl+C), load a different model, restart the connector. If more than one is loaded, pick a model by number.

Advanced: from a terminal, run `bridge.py --base-url http://127.0.0.1:1234/v1 --model your-model-id` in the connector environment, or pass `--pair` to the launcher to pair again. Automatic discovery also checks loopback llama.cpp and Ollama ports. Never expose the local model API to the public internet. The connector makes outbound authenticated TLS connections only. Windows encrypted credential storage and the launcher must be tested on a real Windows computer; Linux unit tests do not exercise Windows APIs.
