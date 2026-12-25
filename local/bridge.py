#!/usr/bin/env python3
"""Outbound Elsewhere inference agent. No inbound listener; no conversation logging."""
import argparse
import getpass
import json
import os
import ssl
import threading
import sys
import webbrowser
import token_store
import urllib.request
import urllib.parse
import urllib.error

SITE = "https://elsewhere.subhranilsaha.workers.dev"

def local_base(value):
    parsed = urllib.parse.urlsplit(value.rstrip("/"))
    if parsed.scheme not in ("http", "https") or parsed.hostname not in ("127.0.0.1", "localhost", "::1") or parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ValueError("The model API must be on loopback (localhost or 127.0.0.1).")
    return value.rstrip("/")

def endpoint_url(site):
    parsed = urllib.parse.urlsplit(site.rstrip("/"))
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment:
        raise ValueError("The website must be an HTTPS origin.")
    return "wss://" + parsed.netloc + "/api/local/connect"

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

# Never send local API prompts or credentials through a system HTTP proxy/redirect.
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())

def headers():
    h = {"Content-Type": "application/json"}
    if os.environ.get("LOCAL_MODEL_API_KEY"):
        h["Authorization"] = "Bearer " + os.environ["LOCAL_MODEL_API_KEY"]
    return h

def discover_model(base, requested=None):
    with OPENER.open(urllib.request.Request(base + "/models", headers=headers()), timeout=5) as res:
        models = json.load(res).get("data", [])
    ids = [m["id"] for m in models if isinstance(m, dict) and isinstance(m.get("id"), str)]
    if not ids:
        raise RuntimeError("No loaded models. Start the local server and load a model first.")
    if requested:
        if requested not in ids:
            raise RuntimeError("Requested model is not loaded. Available IDs: " + ", ".join(ids))
        return requested
    if len(ids) > 1:
        if not sys.stdin.isatty():
            raise RuntimeError("Multiple models are loaded. Use --model with one of: " + ", ".join(ids))
        for i, name in enumerate(ids, 1):
            print(f"{i}. {name}")
        while True:
            choice = input("Choose a model number: ").strip()
            if choice.isdigit() and 1 <= int(choice) <= len(ids):
                return ids[int(choice)-1]
    return ids[0]

def sse_deltas(response):
    for raw in response:
        line = raw.decode("utf-8").strip()
        if not line.startswith("data:"):
            continue
        data = line[5:].strip()
        if data == "[DONE]":
            return
        if not data:
            continue
        payload = json.loads(data)
        if payload.get("error"):
            raise RuntimeError("The local model server returned an error.")
        delta = (payload.get("choices") or [{}])[0].get("delta", {}).get("content")
        if isinstance(delta, str) and delta:
            yield delta

def request_pair(site, code):
    endpoint_url(site)
    data = json.dumps({"code": code.strip()}).encode()
    req = urllib.request.Request(site.rstrip("/") + "/api/local/pair", data=data,
                                 headers={"Content-Type": "application/json"}, method="POST")
    opener = urllib.request.build_opener(NoRedirect())
    try:
        with opener.open(req, timeout=20) as response:
            token = json.load(response).get("token")
        if not token_store.valid_token(token):
            raise RuntimeError("Unexpected pairing response. Try again.")
        return token
    except urllib.error.HTTPError as error:
        messages = {400: "Enter the complete pairing code.", 401: "Incorrect code.",
                    410: "Code expired or used. Create a new code in Admin Studio.",
                    429: "Too many attempts. Create a new code in Admin Studio."}
        raise RuntimeError(messages.get(error.code, "Pairing service unavailable. Try again.")) from None

def pair(site):
    if not sys.stdin.isatty():
        raise RuntimeError("Run the connector interactively to pair.")
    print("First-time setup: pair this laptop with Elsewhere.")
    print("In Admin Studio, select Pair laptop. Enter the 10-character code here.")
    if input("Open Admin Studio now? [Y/n] ").strip().lower() != "n":
        webbrowser.open(site + "/admin")
    while True:
        code = getpass.getpass("Pairing code (hidden; Enter submits, blank cancels): ")
        if not code.strip():
            raise RuntimeError("Pairing cancelled.")
        try:
            token = request_pair(site, code)
            print("Paired successfully.")
            if token_store.save(site, token):
                print("Credential saved securely in your Windows profile. Next time it reconnects automatically.")
            else:
                print("Secure storage unavailable. You may need to pair again next time.")
            return token
        except RuntimeError as error:
            print(error)
        except (OSError, ValueError):
            print("Could not reach Elsewhere. Check your internet connection and retry.")

def find_model(base, model):
    bases = [local_base(base)] if base else ["http://127.0.0.1:1234/v1", "http://127.0.0.1:8080/v1", "http://127.0.0.1:9931/v1", "http://127.0.0.1:11434/v1"]
    while True:
        for candidate in bases:
            try:
                return candidate, discover_model(candidate, model)
            except (OSError, ValueError, RuntimeError):
                continue
        print("No running local model found. In LM Studio, load your model, open Developer, and start the local server (port 1234).")
        if not sys.stdin.isatty() or input("Press Enter to retry, or Q to quit: ").strip().lower() == "q":
            raise RuntimeError("Local model is offline.")

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--base-url", help="Loopback OpenAI-compatible API (e.g. LM Studio, llama.cpp, Ollama)")
    ap.add_argument("--model", help="Loaded server model identifier; autoselect if exactly one is loaded")
    ap.add_argument("--site", default=SITE, help="HTTPS Elsewhere origin")
    ap.add_argument("--pair", action="store_true", help="Forget the saved credential and pair again")
    args = ap.parse_args()
    site = args.site.rstrip("/")
    wss = endpoint_url(site)
    try:
        import websocket
    except ImportError:
        ap.error("Install the dependency: py -m pip install websocket-client")
    try:
        if args.pair:
            token_store.forget(site)
        token = (None if args.pair else os.environ.get("ELSEWHERE_BRIDGE_KEY") or token_store.load(site)) or pair(site)
        base, model = find_model(args.base_url, args.model)
    except (RuntimeError, KeyboardInterrupt, EOFError) as exc:
        print(str(exc) or "Setup cancelled.")
        return 1
    print("Local model ready:", model)
    stop = threading.Event()
    gate = threading.Lock()
    current = {"id": None, "cancel": None}
    def send(ws, obj):
        try:
            ws.send(json.dumps(obj, ensure_ascii=False))
        except Exception:
            pass
    def job(ws, d, cancelled):
        jid = d["id"]
        try:
            messages = d["messages"]
            if not isinstance(messages, list) or len(messages) > 64:
                raise ValueError("Invalid message list")
            body = json.dumps({"model": model, "messages": messages, "stream": True, "max_tokens": min(900, max(32, int(d.get("maxTokens", 700)))), "temperature": 0.75, "top_p": 0.9}).encode()
            req = urllib.request.Request(base + "/chat/completions", data=body, headers=headers(), method="POST")
            with OPENER.open(req, timeout=180) as res:
                for part in sse_deltas(res):
                    if cancelled.is_set():
                        return
                    # Limit each relay packet size; send content only, never hidden reasoning.
                    for pos in range(0, len(part), 2000):
                        send(ws, {"type": "delta", "id": jid, "text": part[pos:pos+2000]})
            if not cancelled.is_set():
                send(ws, {"type": "done", "id": jid})
        except Exception as exc:
            if not cancelled.is_set():
                print("Local generation failed:", type(exc).__name__)
                send(ws, {"type": "error", "id": jid})
        finally:
            with gate:
                if current["id"] == jid:
                    current.update(id=None, cancel=None)
    def on_open(ws):
        send(ws, {"type":"hello","model":model})
        print("Connected to Elsewhere. Local inference online.")
    def on_message(ws, raw):
        try: d=json.loads(raw)
        except (ValueError,TypeError): return
        if not isinstance(d, dict) or not isinstance(d.get("id"), str): return
        with gate:
            if d.get("type")=="cancel" and current["id"]==d["id"]:
                current["cancel"].set()
            elif d.get("type")=="generate":
                if current["id"] is not None:
                    send(ws, {"type":"error","id":d["id"]})
                    return
                cancelled=threading.Event()
                current.update(id=d["id"],cancel=cancelled)
                threading.Thread(target=job,args=(ws,d,cancelled),daemon=True).start()
    def on_close(ws, *_):
        with gate:
            if current["cancel"] is not None: current["cancel"].set()
        print("Disconnected.")
    def on_error(ws, err):
        code = getattr(err, "status_code", None)
        if code in (401,403,503):
            if code in (401, 403):
                token_store.forget(site)
                print("Pairing revoked or expired. Close and reopen this launcher to pair again.")
            else:
                print("Elsewhere is temporarily unavailable. Try again later.")
            stop.set()
        else:
            print("Connection issue:", type(err).__name__)
    try:
        while not stop.is_set():
            ws=websocket.WebSocketApp(wss,header=["Authorization: Bearer "+token],on_open=on_open,on_message=on_message,on_close=on_close,on_error=on_error)
            ws.run_forever(ping_interval=25,ping_timeout=10,sslopt={"cert_reqs":ssl.CERT_REQUIRED})
            if not stop.is_set():
                print("Reconnecting in 8 seconds...")
                stop.wait(8)
    except KeyboardInterrupt:
        stop.set()
        try: ws.close()
        except Exception:pass
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
