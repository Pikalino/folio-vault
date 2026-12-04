"""Owner-only Windows utility. This file is never served by Pages."""
import json
import re
import tkinter as tk
from tkinter import ttk
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

AUTH = "https://jmakolerxpfnhaxclvrr.supabase.co/auth/v1"
SITE = "https://folio-vault-pikalino.pages.dev"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def request_json(path, key, payload=None):
    request = Request(AUTH + path, headers={
        "apikey": key, "Content-Type": "application/json", "User-Agent": "Folio-Windows/1.0",
    }, data=json.dumps(payload).encode() if payload is not None else None)
    try:
        with build_opener(NoRedirect()).open(request, timeout=12) as response:
            return json.load(response)
    except HTTPError as error:
        status = error.code
        error.close()
        if status in (401, 403):
            raise ValueError("Төслийн админ түлхүүр болон эрхээ шалгана уу.") from None
        if status == 429:
            raise ValueError("Хүсэлтийн хязгаарт хүрлээ. Түр хүлээнэ үү.") from None
        raise ValueError(f"Supabase хүсэлтийг хүлээж авсангүй (HTTP {status}). Имэйл, холбоосын зориулалтаа шалгана уу.") from None
    except (URLError, TimeoutError, OSError, ValueError):
        raise ValueError("Хүсэлтийн үр дүнг баталгаажуулж чадсангүй. Холболтоо шалгана уу.") from None


def create_link(kind, email, key, send=request_json):
    email = email.strip()
    if kind not in ("invite", "recovery") or len(email) > 254 or not re.fullmatch(r"[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+", email):
        raise ValueError("Имэйл хаяг болон холбоосын зориулалтаа шалгана уу.")
    if not re.fullmatch(r"sb_secret_[a-zA-Z0-9_-]+", key):
        raise ValueError("Supabase → Settings → API Keys хэсгээс энэ төслийн sb_secret_ түлхүүрийг оруулна уу.")
    settings = send("/settings", key)
    if settings.get("disable_signup") is not True or settings.get("external", {}).get("anonymous_users"):
        raise ValueError("Эхлээд Supabase-ийн нийтийн болон зочин бүртгэлийг хаана уу.")
    data = send("/admin/generate_link", key, {"type": kind, "email": email})
    token = data.get("hashed_token")
    if (data.get("verification_type") != kind or str(data.get("email")).casefold() != email.casefold()
            or not isinstance(token, str) or not re.fullmatch(r"[0-9a-f]{56,64}", token)):
        raise ValueError("Серверийн хариу тохирсонгүй. Холбоосыг харуулах боломжгүй.")
    return f"{SITE}/#setup={kind}&token_hash={token}"


def build_window(root):
    root.title("Хувийн сан · Админы холбоос")
    frame = ttk.Frame(root, padding=18)
    frame.pack(fill="both", expand=True)
    frame.columnconfigure(0, weight=1)
    email = tk.StringVar(master=root)
    kind = tk.StringVar(master=root, value="Шинэ найз урих")
    key = tk.StringVar(master=root)
    link = tk.StringVar(master=root)
    notice = tk.StringVar(master=root, value="Хүлээн авагчийн хаягийг хувийн сувгаар баталгаажуулна уу.")

    def label(row, text):
        ttk.Label(frame, text=text).grid(row=row, column=0, sticky="w", pady=(8, 3))

    label(0, "Зөвшөөрсөн хүний имэйл хаяг")
    address = ttk.Entry(frame, textvariable=email, width=56)
    address.grid(row=1, column=0, sticky="ew")
    label(2, "Холбоосын зориулалт")
    choice = ttk.Combobox(frame, state="readonly", textvariable=kind,
                          values=("Шинэ найз урих", "Бүртгэлийн нууц үг сэргээх"))
    choice.grid(row=3, column=0, sticky="ew")
    label(4, "Supabase → Settings → API Keys → Secret key")
    ttk.Entry(frame, textvariable=key, show="•").grid(row=5, column=0, sticky="ew")
    box = ttk.Entry(frame, state="readonly", textvariable=link)

    def generate():
        link.set("")
        notice.set("Supabase-тэй холбогдож байна…")
        button.state(["disabled"])
        frame.update_idletasks()
        try:
            action = "invite" if choice.current() == 0 else "recovery"
            link.set(create_link(action, email.get(), key.get().strip()))
            notice.set("Холбоосыг Ctrl+C дарж хуулаад зөвхөн тухайн хүнд өгнө үү.")
            box.focus_set()
            box.selection_range(0, "end")
        except ValueError as error:
            notice.set(str(error))
        finally:
            key.set("")
            button.state(["!disabled"])

    button = ttk.Button(frame, text="Хувийн холбоос үүсгэх", command=generate)
    button.grid(row=6, column=0, sticky="ew", pady=(14, 8))
    ttk.Label(frame, textvariable=notice, wraplength=400).grid(row=7, column=0, sticky="w", pady=6)
    box.grid(row=8, column=0, sticky="ew")
    for var in (email, kind):
        var.trace_add("write", lambda *_: link.set(""))
    address.focus_set()


if __name__ == "__main__":
    window = tk.Tk()
    build_window(window)
    window.mainloop()
