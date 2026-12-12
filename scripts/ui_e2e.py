"""Real-browser e2e of the dashboard with real Arc testnet transactions.

Needs the API on :8787 and `bun --env-file=.env scripts/ui-signer.ts` on 127.0.0.1:8799.
A small EIP-1193 provider is injected into the page; every request goes to the local signer.
Flow: author writes and backs a post (Write) -> reader reports a quote (Post) -> author fixes
and pays (Desk) -> the post page shows revision 1 as paid. Exits non-zero on any failed step.
"""
import json, sys, time, urllib.request
from playwright.sync_api import sync_playwright

import os
ORIGIN = os.environ.get("HEXUS_URL", "http://localhost:8787").rstrip("/")
BASE = ORIGIN + "/dashboard/"
SIGNER = "http://127.0.0.1:8799"
SHOTS = "/Users/subheeksh/.hermes/cache/scratch/hexus-ui-e2e"
slug = sys.argv[2] if len(sys.argv) > 2 and sys.argv[1] == "--pay" else f"tenancy-notice-{int(time.time()) % 10**7:x}"
RESUME = len(sys.argv) > 2 and sys.argv[1] == "--pay"
quote = "one week of notice"

def role(r):
    return json.load(urllib.request.urlopen(f"{SIGNER}/role?as={r}"))

def relay(payload):
    req = urllib.request.Request(SIGNER, data=payload.encode(), headers={"content-type": "application/json"})
    return urllib.request.urlopen(req, timeout=120).read().decode()

PROVIDER = """
window.ethereum = {
  isMetaMask: false,
  _l: {},
  on(e, f) { (this._l[e] ||= []).push(f) },
  removeListener() {},
  async request({ method, params }) {
    const r = JSON.parse(await window.__relay(JSON.stringify({ method, params })));
    if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; throw e }
    return r.result;
  },
};
"""

errors = []
def step(msg): print("•", msg, flush=True)

with sync_playwright() as p:
    import os; os.makedirs(SHOTS, exist_ok=True)
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1440, "height": 900})
    page.expose_function("__relay", relay)
    page.add_init_script(PROVIDER)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errors.append(m.text))

    def connect():
        btn = page.get_by_role("button", name="Connect wallet")
        if btn.count():
            btn.first.click()
            pick = page.get_by_text("Browser wallet")
            if pick.count(): pick.first.click()
        page.wait_for_function("!document.body.innerText.includes('Connect wallet')", timeout=20000)

    def go(route):
        page.goto(ORIGIN + "/")
        page.goto(BASE + route)
        page.wait_for_load_state("networkidle")

    if not RESUME:
        # 1. author writes and backs a post
        a = role("author"); step(f"author {a['address']}")
        go("#/write"); connect()
        page.fill("#w-title", "How much notice a landlord must give")
        page.fill("#w-slug", slug)
        page.fill("#w-body", "Before a rent increase the landlord must give one week of notice in writing.\nThe notice has to state the new rent and the date it starts.")
        page.fill("#w-fund", "2.56")
        page.get_by_role("button", name="Sign backPost").click()
        page.wait_for_function("document.body.innerText.includes('backPost mined')", timeout=120000)
        page.wait_for_function("/Morse entry|Stored|Open the post/.test(document.body.innerText)", timeout=180000)
        page.screenshot(path=f"{SHOTS}/1-write.png"); step(f"backed and stored {slug}")

        # 2. reader reports the quote
        r = role("reader"); step(f"reader {r['address']}")
        go(f"#/posts/{slug}")
        page.wait_for_function("document.body.innerText.includes('Current text')", timeout=60000)
        page.get_by_role("button", name="Report words").click()
        page.fill("#r-quote", quote)
        page.fill("#r-what", "The usual minimum is thirty days of written notice.")
        page.fill("#r-fix", "thirty days of notice")
        page.get_by_role("button", name="File report with").click()
        page.wait_for_function("/Report \\d+ (filed|stored)|stored on Walrus|Filed/.test(document.body.innerText)", timeout=180000)
        page.screenshot(path=f"{SHOTS}/2-report.png"); step("report filed and stored")

    # 3. author fixes and pays from the desk
    role("author")
    go("#/desk"); connect()
    page.get_by_role("button", name="Fix and pay").first.wait_for(state="visible", timeout=60000)
    page.wait_for_function(f"document.body.innerText.includes({json.dumps(quote)})", timeout=60000)
    page.get_by_role("button", name="Fix and pay").first.click()
    use = page.get_by_role("button", name="Use the suggested fix")
    if use.count(): use.first.click()
    else:
        body = page.input_value("#e-body"); page.fill("#e-body", body.replace(quote, "thirty days of notice"))
    page.screenshot(path=f"{SHOTS}/3-editor.png")
    page.get_by_role("button", name="USDC and publish").click()
    for _ in range(80):
        v = json.load(urllib.request.urlopen(f"{ORIGIN}/api/posts/{slug}"))
        if len(v["revisions"]) >= 2: break
        page.wait_for_timeout(3000)
    else:
        page.screenshot(path=f"{SHOTS}/3-fail.png")
        print(page.inner_text("body")[-2500:])
        raise SystemExit("revision 1 never reached Walrus")
    page.screenshot(path=f"{SHOTS}/3-pay.png"); step("check paid and revision published")

    # 4. the post page shows it
    go(f"#/posts/{slug}")
    page.wait_for_function("document.body.innerText.includes('Revision 1') && !document.body.innerText.includes('Reading')", timeout=90000)
    page.screenshot(path=f"{SHOTS}/4-post.png", full_page=False)
    b.close()

view = json.load(urllib.request.urlopen(f"{ORIGIN}/api/posts/{slug}"))
labels = [x["label"] for x in view["revisions"]]
print("labels", labels, "reports", [(x["reportId"], x["status"]) for x in view["reports"]])
bad = [e for e in errors if "favicon" not in e]
if bad: print("console errors:", bad[:5])
ok = labels == ["original", "paid"] and view["reports"][0]["status"] == "paid" and not bad
print("PASS" if ok else "FAIL", slug)
sys.exit(0 if ok else 1)
