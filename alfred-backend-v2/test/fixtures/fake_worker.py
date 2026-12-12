import json, sys, time
for line in sys.stdin:
    r = json.loads(line)
    if r.get("op") == "crash":
        sys.exit(3)
    if r.get("op") == "sleep":
        time.sleep(5)
    if r.get("op") == "fail":
        print(json.dumps({"id": r["id"], "ok": False, "error": "boom"}), flush=True)
        continue
    print("stray debug output that is not JSON", flush=True)
    if "out" in r:
        open(r["out"], "wb").write(b"FAKEAUDIO")
    print(json.dumps({"id": r["id"], "ok": True, "text": "امروز ۵۰۰ هزار تومان خرید کردم", "echo": r.get("text")}, ensure_ascii=False), flush=True)
