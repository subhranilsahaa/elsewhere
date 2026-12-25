"""Windows user-scoped encrypted credential storage; no plaintext fallback."""
import hashlib
import os
import re
from pathlib import Path

def valid_token(value):
    return isinstance(value, str) and re.fullmatch(r"ew1_[0-9a-f]{64}", value) is not None

def path_for(site):
    return Path(os.environ["LOCALAPPDATA"]) / "Elsewhere" / ("paired-" + hashlib.sha256(site.encode()).hexdigest()[:24] + ".bin")

def crypt(data, decrypt=False):
    import ctypes as c
    from ctypes import wintypes as w
    class Blob(c.Structure):
        _fields_ = [("cbData", w.DWORD), ("pbData", c.POINTER(c.c_ubyte))]
    buf = (c.c_ubyte * len(data)).from_buffer_copy(data)
    incoming, outgoing = Blob(len(data), buf), Blob()
    dll = c.WinDLL("crypt32", use_last_error=True)
    function = dll.CryptUnprotectData if decrypt else dll.CryptProtectData
    function.argtypes = [c.POINTER(Blob), c.c_void_p, c.c_void_p, c.c_void_p, c.c_void_p, w.DWORD, c.POINTER(Blob)]
    function.restype = w.BOOL
    if not function(c.byref(incoming), None, None, None, None, 1, c.byref(outgoing)):
        raise c.WinError(c.get_last_error())
    free = c.WinDLL("kernel32").LocalFree
    free.argtypes, free.restype = [c.c_void_p], c.c_void_p
    try:
        return c.string_at(outgoing.pbData, outgoing.cbData)
    finally:
        free(c.cast(outgoing.pbData, c.c_void_p))

def load(site):
    if os.name != "nt":
        return None
    try:
        token = crypt(path_for(site).read_bytes(), True).decode("ascii")
        return token if valid_token(token) else None
    except (OSError, ValueError, KeyError):
        return None

def save(site, token):
    if os.name != "nt" or not valid_token(token):
        return False
    try:
        path = path_for(site)
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".tmp")
        temporary.write_bytes(crypt(token.encode("ascii")))
        os.replace(temporary, path)
        return True
    except (OSError, ValueError, KeyError):
        return False

def forget(site):
    if os.name == "nt":
        try:
            path_for(site).unlink(missing_ok=True)
        except (OSError, KeyError):
            pass
