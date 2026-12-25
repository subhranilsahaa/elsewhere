#!/usr/bin/env python3
"""Outbound Elsewhere inference agent. No inbound listener; no conversation logging."""
import argparse
import getpass
import json
import os
import ssl
import threading
import time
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
    with OPENER.open(urllib.request.Request(base + "/models", headers=headers()), timeout=15) as res:
        models = json.load(res).get("data", [])
    ids = [m["id"] for m in models if isinstance(m, dict) and isinstance(m.get("id"), str)]
    if not ids:
        raise RuntimeError("No loaded models. Start the local server and load a model first.")
    if requested:
        if requested not in ids:
            raise RuntimeError("Requested model is not loaded. Available IDs: " + ", ".join(ids))
        return requested
    if len(ids) > 1:
        raise RuntimeError("Multiple models are loaded. Use --model with one of: " + ", ".join(ids))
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

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--base-url", default="http://127.0.0.1:1234/v1", help="Loopback OpenAI-compatible API (e.g. LM Studio, llama.cpp, Ollama)")
    ap.add_argument("--model", help="Loaded server model identifier; autoselect if exactly one is loaded")
    ap.add_argument("--site", default=SITE, help="HTTPS Elsewhere origin")
    args = ap.parse_args()
    base, wss = local_base(args.base_url), endpoint_url(args.site)
    try:
        import websocket
    except ImportError:
        ap.error("Install the dependency: py -m pip install websocket-client")
    try:
        model = discover_model(base, args.model)
    except Exception as exc:
        print("Local model is not ready:", str(exc) if isinstance(exc, RuntimeError) else type(exc).__name__)
        return 1
    token = os.environ.get("ELSEWHERE_BRIDGE_KEY") or getpass.getpass("Elsewhere LOCAL_BRIDGE_KEY (not your admin key): ")
    if len(token) < 32:
        print("Use a bridge key of at least 32 characters.")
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
            print("Bridge disabled or authorization rejected. Check LOCAL_BRIDGE_KEY and deployment.")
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
