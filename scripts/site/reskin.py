"""Build the Hexus landing page (site/landing) from a static Next.js export.

Source: ~/soak/app/static/landing (or the path in argv[1]). The page keeps its layout, classes,
animations and runtime. Every word, link, number and picture changes. Text is replaced in BOTH
the server-rendered index.html and the JS chunks, otherwise hydration puts the old words back.
Pictures come from site/art (scripts/site/make_art.py, scripts/site/capture.py).

Exit codes: 1 = a key in the map was not found in the source, 2 = the old-product guard matched,
3 = an emoji is left in the output.

Run: python3 scripts/site/reskin.py [source-dir]
"""
from __future__ import annotations

import html
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(sys.argv[1]).expanduser() if len(sys.argv) > 1 else Path.home() / "soak" / "app" / "static" / "landing"
OUT = ROOT / "site" / "landing"
ART = ROOT / "site" / "art"

# ------------------------------------------------------------------ links
DASH = "/dashboard/"
DEMO = "/dashboard/#/posts/deposit-rules-mxirkhub"
VERIFY = "/dashboard/#/verify"
REPO = "https://github.com/subheeksh5599/hexus"
API_DOC = REPO + "/blob/main/docs/API.md"
CONTRACT = "https://explorer.testnet.arc.io/address/0xB7dEB83fEF4E09D27B346D3EfC3058A1815b51bd"
SILENT_BLOB = "https://aggregator.walrus-testnet.walrus.space/v1/blobs/lpe3ZXejhrtpvbALzxG9COgoHgEXgw-jUpJcE_H5Hq4"
KNUTH = "https://www.grep.tips/articles/knuth-error-bounty-moratorium"

OLD_BRIEF = "https://www.dataspace2.eu/post/ds2-hackathon-build-an-ai-agent-that-makes-data-speak-plainly"
OLD_GOV = ("https://www.government.gov.gr/wp-content/uploads/2023/11/"
           "HVA-Fact-Finding-Mission-Report-on-Thessaly-Post-Disaster-Remediation.pdf")
OLD_OSU = ("https://extension.okstate.edu/fact-sheets/"
           "soil-moisture-sensing-systems-for-improving-irrigation-scheduling")

LINKS: list[tuple[str, str]] = [
    (OLD_GOV, KNUTH),
    (OLD_OSU, KNUTH),
    (OLD_BRIEF, API_DOC),
    ("https://www.dataspace2.eu/precision-agriculture", REPO),
    ("https://www.dataspace2.eu/", SILENT_BLOB),
    ("/dashboard/#/fields", DEMO),
    ("/dashboard/#/seasons", VERIFY),
    ("/dashboard/#/data", CONTRACT),
    ("/dashboard/#/ask", KNUTH),
]

# ------------------------------------------------------------------ structural swaps
# (html_old, html_new, js_old, js_new): one slot that needs its own words, or a non-text fix that
# must be the same on both sides so hydration matches. Applied before LINKS and TEXT.
CTX: list[tuple[str, str, str, str]] = [
    # the quote that cited the brief now cites the Knuth article (the brief URL elsewhere -> API docs)
    (f'href="{OLD_BRIEF}"><img alt="DS2 hackathon brief"', f'href="{KNUTH}"><img alt="DS2 hackathon brief"',
     f'link:"{OLD_BRIEF}"', f'link:"{KNUTH}"'),
    # feature badge
    ('tracking-wide">Reached the roots</span>', 'tracking-wide">Paid</span>',
     'tracking-wide",children:"Reached the roots"', 'tracking-wide",children:"Paid"'),
    # feature tab and feature title share one old word
    ('<span class="truncate leading-normal">Check</span>', '<span class="truncate leading-normal">Rejected</span>',
     'variant:"flat",children:"Check"', 'variant:"flat",children:"Rejected"'),
    ('<p class="text-base font-medium">Check</p>', '<p class="text-base font-medium">Reject</p>',
     'className:"text-base font-medium",children:"Check"', 'className:"text-base font-medium",children:"Reject"'),
    # the silent row's badge: red-orange (brand) instead of green
    ('uppercase bg-green-500 dark:bg-green-900/50 text-white dark:text-green-400 mr-2"><p class="font-semibold '
     'text-[10px] text-inherit flex-none leading-none">No sign in the soil</p>',
     'uppercase bg-brand-primary dark:bg-brand-primary/20 text-white dark:text-orange-300 mr-2"><p class="font-semibold '
     'text-[10px] text-inherit flex-none leading-none">silent</p>',
     'className:"mr-2",color:"green",children:"No sign in the soil"',
     'className:"mr-2",color:"brand",children:"silent"'),
    # post card: check number instead of a comment count, label instead of a crop chip
    ('dark:bg-white/10">11</span>', 'dark:bg-white/10">0x01</span>', "comments:11}", 'comments:"0x01"}'),
    ('>🍎 Apples<', '>paid<', '"🍎 Apples"', '"paid"'),
    # reaction counts: one paid, one dodged, one silent revision on the demo post
    ('👍</span><span class="font-mono leading-none">3<', '👍</span><span class="font-mono leading-none">1<',
     '{emoji:"\\uD83D\\uDC4D",reactions_count:3}', '{emoji:"\\uD83D\\uDC4D",reactions_count:1}'),
    # avatar pile: five roles, not 32 people
    ('>+</span>29<', '>+</span>2<', "totalUserCount:32", "totalUserCount:5"),
]

# emoji -> plain text (reactions become labels, list icons become a dot). Same in HTML and JS.
EMOJI_HTML: list[tuple[str, str]] = [
    ('<span class="mt-0.5 font-[&quot;emoji&quot;] text-xs leading-none">👍</span>',
     '<span class="mt-0.5 text-xs leading-none">paid</span>'),
    ('<span class="mt-0.5 font-[&quot;emoji&quot;] text-xs leading-none">🎉</span>',
     '<span class="mt-0.5 text-xs leading-none">dodged</span>'),
    ('<span class="mt-0.5 font-[&quot;emoji&quot;] text-xs leading-none">🔥</span>',
     '<span class="mt-0.5 text-xs leading-none">silent</span>'),
    ('<span class="mt-0.5 font-[&quot;emoji&quot;] text-sm leading-none">👍</span>',
     '<span class="mt-0.5 text-sm leading-none">paid</span>'),
    ('>🍑<', '>●<'), ('>📈<', '>●<'), ('>🫒<', '>●<'), ('>🍅<', '>●<'), ('>🍒<', '>●<'), ('>🍐<', '>●<'),
]
EMOJI_JS: list[tuple[str, str]] = [
    ('font-["emoji"] ', ""),
    ('emoji:"\\uD83D\\uDC4D"', 'emoji:"paid"'),
    ('emoji:"\\uD83C\\uDF89"', 'emoji:"dodged"'),
    ('emoji:"\\uD83D\\uDD25"', 'emoji:"silent"'),
    ('children:"🍑"', 'children:"●"'), ('children:"🫒"', 'children:"●"'), ('children:"🍅"', 'children:"●"'),
    ('children:"🍒"', 'children:"●"'), ('children:"🍐"', 'children:"●"'),
]

# ------------------------------------------------------------------ words
TEXT: list[tuple[str, str]] = [
    # page meta
    ("Soak — did the watering work?", "Hexus · mistakes get paid, silent edits show"),
    ("Soak checks every planned watering on the Greek DS2 pilot farms against the soil sensors and says, in plain "
     "words, whether the water reached the roots.",
     "Back a post with USDC on Arc. A reader who quotes a mistake gets a $2.56 check when it is fixed, and any "
     "edit made without one shows in red."),
    # hero
    ("New", "Testnet"),
    ("Live on the Greek pilot data", "Open the dashboard"),
    ("Built on the DS2 data space", "Stored on Walrus, paid on Arc"),
    ("Did the watering work?", "Mistakes get paid. Silent edits show."),
    ("Soak checks every planned watering on the Greek pilot farms against the soil sensors, and tells the farmer in "
     "plain words whether the water reached the roots.",
     "Back a post with USDC on Arc. When a reader quotes a mistake and you fix it, they get a $2.56 check. "
     "An edit made without one shows up in red, for anyone to see."),
    ("Soak dashboard on the Greek pilot data", "Hexus dashboard showing the four revisions of the demo post"),
    # section: one label per revision
    ("One plain answer next to every watering", "Every revision of a post gets a label"),
    ("Field O1.2 · 5 Jul 2023 · reached the roots", "What a landlord can keep from your deposit · rev 1 · paid"),
    ("Soak: soil tension fell from 19.0 to 0.3 cbar after the 2,214 m³ watering.",
     "Check #0x01 paid: “3 months of rent” became “2 months of rent”."),
    # section: report, pay, reject
    ("Every verdict shows the soil readings it came from", "Report, pay or reject: one Arc transaction each"),
    ("Show the evidence", "Quote the wrong words"),
    ("before → after, rain", "“3 months of rent” · 0.32 USDC deposit"),
    ("Explain", "Report"),
    ("One sentence per watering, worded from the computed readings",
     "A reader quotes the exact words and files a report with a 0.32 USDC deposit. Only the first finder of a "
     "quote can file it."),
    ("Field O1.2 · 19 Jun 2024", "Check #0x01 · 2.88 USDC sent"),
    ("Judge", "Pay"),
    ("Reached the roots, not needed, no sign in the soil, or can't judge",
     "The author fixes the line and pays the reader $2.56 plus the deposit, in the transaction that commits the "
     "fixed text."),
    ("Fix list", "Reports"),
    ("Check the valve", "Not an error"),
    ("Field A57.1 · 9 waterings in 2021, no sign in the soil", "“within 60 days” · burned"),
    ("A fix list for the agronomist: where water leaves no trace",
     "Rejecting burns the reader’s deposit. The author gains nothing, and the reason is public."),
    # quote 1 -> Knuth on duplicate reports
    ("The agricultural sector uses more than 90% of the total water in Thessaly.",
     "The vast majority of errors that have been reported in recent weeks are repeats of issues already "
     "submitted by others."),
    (" The annual overexploitation of groundwater is estimated at 300 million m³.",
     " The amount of available time is now less than zero."),
    ("Greek government report on Thessaly, 2023", "Donald Knuth, November 2026, quoted by grep.tips"),
    # section: dodged
    ("Every season, the water allocated against what the crop needed",
     "A rejected line that changes anyway shows as dodged"),
    ("linked this watering to", "reported"),
    ("Season 2024 water budget", "“within 60 days”, rejected as not an error"),
    ("Open the evidence", "Rev 2 changed it to 30 days anyway: dodged"),
    ("Verdicts", "Labels"),
    ("Fix list · field A57.1", "paid"),
    ("Season card 2025", "dodged"),
    ("Sensor at its limit", "silent"),
    ("Roles", "People"),
    # quote 2 -> the $2.56 amount
    ("A farmer doesn’t want a soil-moisture time series.",
     "Knuth pays $2.56 to the first person to find each error in his books, whether technical, typographical, "
     "or historical."),
    ("They want to know whether to irrigate tomorrow.", "256 cents is one hexadecimal dollar."),
    ("DS2 hackathon brief", "grep.tips, on the $2.56 reward"),
    # section: every revision in one place
    ("Every field and every crop in one place", "Every post and every revision in one place"),
    ("Peaches", "paid"),
    ("Olives", "original"),
    ("Tomatoes", "own-fix"),
    ("Cherries", "dodged"),
    ("Pears", "silent"),
    ("Open field", "Open post"),
    ("Latest verdicts", "Latest revisions"),
    ("Reached the roots", "Paid: 3 months became 2 months"),
    ("Not needed: soil already wet", "Dodged: 60 days became 30 days"),
    ("No sign in the soil", "Silent: “dated photos” removed"),
    # quote 3 -> why paper checks ended
    ("The raw data collected and transmitted by soil moisture-sensing systems are usually",
     "The real checks ended in 2008, for a reason that had nothing to do with the books."),
    ("difficult to be used directly in irrigation scheduling.",
     "Criminals used the account and routing numbers printed on Knuth’s checks to attack his accounts."),
    ("Oklahoma State University Extension", "grep.tips, on why paper checks ended"),
    # section: four revisions
    ("The same answer in four languages", "One post, four revisions, four labels"),
    ("Ελληνικά · Slovenščina · Română · English", "original · paid · dodged · silent"),
    ("Morning! Everything going okay this morning with copywriting?", "Check #0x01 went to the reader."),
    ("Should we all jam on this together for a bit?", "Revision 3 has no record on Arc."),
    ("Full-stack team communication", "Revision history"),
    ("Asked in Greek", "Revision history"),
    ("Answered", "Checked"),
    ("Open the sentence", "Open the revision"),
    ("Same verdict in four languages", "A revision of the demo post with its label"),
    # section: both chains
    ("Soak reading the pilot data through the DS2 Connector", "Hexus overview read from Arc and Walrus"),
    # memo card
    ("How Soak decides", "How Hexus labels a revision"),
    ("Greek pilot · DS2 hackathon 2026", "Arc testnet · Walrus testnet"),
    ("It reads the planned watering, the soil sensor and the crop yield for the same field through the DS2 "
     "Connector.",
     "It downloads every revision of the post from Walrus through Morse and hashes the exact bytes."),
    ("It compares soil water tension before and after the watering, using hourly readings.",
     "It reads the Hexus events on Arc and matches each hash to one commitment."),
    ("It says one of: reached the roots, not needed, no sign in the soil, or can’t judge.",
     "It says one of: original, paid, own-fix, dodged, silent, or unreadable when Walrus cannot return the bytes."),
    ("Every number comes from the data; the wording never adds a number.",
     "Every revision on Walrus minus every revision committed on Arc equals the silent edits."),
    ("DS2 Hackathon 2026", "Contract 0xB7dE…51bd on Arc"),
    # header / footer / 404
    ("Open dashboard", "Open dashboard"),
    ("Season card", "Verify"),
    ("Pilot page", "GitHub"),
    ("Hackathon brief", "API docs"),
    ("Data & checks", "Contract on Arc"),
    ("dataspace2.eu", "Silent revision on Walrus"),
    ("Contact us", "GitHub"),
    # people in mock UIs -> roles
    ("Avatar image of Agronomist", "Avatar image of Author"),
    ("Avatar image of Alexandru", "Avatar image of Author"),
    ("Avatar image of Pilot team", "Avatar image of Publisher"),
    ("Avatar image of Farmer", "Avatar image of Reader"),
    ("Avatar image of Data user", "Avatar image of Verifier"),
    ("Pilot team", "Publisher"),
    ("Agronomist", "Author"),
    ("Data user", "Verifier"),
    ("Farmer", "Reader"),
    ("Fields", "Demo post"),
    ("Pilot", "Author"),
    ("Soak", "Hexus"),
    ("DS2", "Sources"),
    ("Ask", "Knuth’s pause"),
    ("2m", "rev 2"),
]

# short or common words: only as whole visible text (>word< in HTML, "word" in JS, alt="word")
WORDY = {"New", "Explain", "Judge", "Peaches", "Olives", "Tomatoes", "Cherries", "Pears", "Verdicts", "Roles",
         "Fields", "Pilot", "Soak", "DS2", "Ask", "2m", "Farmer", "Agronomist", "Data user", "Pilot team",
         "Fix list", "Season card", "Reached the roots", "No sign in the soil", "Open dashboard"}

# picture renames: old path -> new path (the new files come from site/art)
RENAME = {
    "img/soak-icon.png": "img/hexus-icon.png",
    "img/team/soak.jpeg": "img/team/hexus.jpeg",
    "img/team/farmer.jpg": "img/team/reader.jpg",
    "img/team/pilot.jpg": "img/team/publisher.jpg",
    "img/team/data-user.jpeg": "img/team/verifier.jpeg",
    "img/team/agronomist.png": "img/team/author.png",
    "img/home/source-gr.jpg": "img/home/source-knuth.jpg",
    "img/home/source-ds2.jpg": "img/home/source-hex.jpg",
    "img/home/source-osu.jpg": "img/home/source-checks.jpg",
    "img/home/lang-el.jpeg": "img/home/rev-original.jpeg",
    "img/home/lang-sl.jpeg": "img/home/rev-paid.jpeg",
    "img/home/lang-ro.jpeg": "img/home/rev-dodged.jpeg",
    "img/home/lang-en.jpeg": "img/home/rev-silent.jpeg",
    "img/home/coffee-talk.png": "img/home/group.png",
}
KEEP_FROM_SOURCE = ["img/home/watercolor-2.webp"]  # abstract paint splash, no product in it

# footer / mobile logo: one path in a 45x25 box -> hex ring (outer clockwise, inner counter-clockwise) + tick
OLD_LOGO = "M12 0.6C8.2 6.4 4.2 10.4 4.2 15.6a7.8 7.8 0 0 0 15.6 0c0-5.2-4-9.2-7.8-15Z"


def _hex(cx: float, cy: float, r: float, ccw: bool = False) -> str:
    import math
    angles = (-90, -30, 30, 90, 150, 210)
    pts = [(cx + r * math.cos(math.radians(a)), cy + r * math.sin(math.radians(a))) for a in angles]
    if ccw:
        pts = pts[::-1]
    return "M" + " L".join(f"{x:.2f} {y:.2f}" for x, y in pts) + " Z"


NEW_LOGO = (_hex(12.5, 12.5, 12.2) + " " + _hex(12.5, 12.5, 9.7, ccw=True) +
            " M7.6 12.9 L9.1 11.4 L11.3 13.6 L16.1 8.8 L17.6 10.3 L11.3 16.6 Z")

GUARD = re.compile(r"soak|watering|farm|soil|irrigat|DS2|dataspace|Thessaly|Greek|pilot|agronom|crop|cbar|"
                   r"campsite|Notion|hackathon", re.I)
EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]|\\\\uD83[C-E]", re.I)

# the handwritten "automatic backlinks" note is outlined lettering from the source; hide it (CSS keeps hydration intact)
HIDE_CSS = '<style id="hx-hide">.-left-29.absolute.-top-8{display:none!important}</style>'

LIVE_SCRIPT = """<script id="hx-live-script">
(function(){
  var SLUG='deposit-rules-mxirkhub';
  function n(x){return x==null?'\\u2014':Number(x).toLocaleString('en-US');}
  function plural(k,w){return n(k)+' '+w+(k===1?'':'s');}
  function heroLine(){
    var box=document.getElementById('hx-live');
    if(box) return box;
    var h1=document.querySelector('h1'); if(!h1) return null;
    var sub=h1.nextElementSibling||h1;
    box=document.createElement('p'); box.id='hx-live';
    box.className='text-tertiary';
    box.style.cssText='margin-top:14px;font-size:15px;line-height:1.5;font-variant-numeric:tabular-nums';
    sub.parentNode.insertBefore(box, sub.nextSibling);
    return box;
  }
  function memoLine(){
    var box=document.getElementById('hx-formula');
    if(box) return box;
    var ps=document.querySelectorAll('p'), last=null;
    for(var i=0;i<ps.length;i++){ if(/^Every revision on Walrus minus/.test(ps[i].textContent)) last=ps[i]; }
    if(!last) return null;
    box=document.createElement('p'); box.id='hx-formula';
    box.className=last.className; box.style.fontVariantNumeric='tabular-nums';
    last.parentNode.insertBefore(box, last.nextSibling);
    return box;
  }
  function say(t1,t2){ var a=heroLine(), b=memoLine(); if(a) a.textContent=t1; if(b) b.textContent=t2; }
  function run(){
    say('Reading Arc and Walrus\\u2026','Demo post right now: reading\\u2026');
    Promise.all([
      fetch('/api/health').then(function(r){ if(!r.ok) throw r; return r.json(); }),
      fetch('/api/posts/'+SLUG).then(function(r){ if(!r.ok) throw r; return r.json(); })
    ]).then(function(v){
      var h=v[0], p=v[1], revs=p.revisions||[];
      var onArc=revs.filter(function(r){return !!r.arc;}).length;
      var silent=revs.filter(function(r){return r.label==='silent';}).length;
      var dodged=revs.filter(function(r){return r.label==='dodged';}).length;
      say('Live now: '+plural(h.arc.events,'event')+' on Arc, '+plural(h.arc.checks,'check')+' paid. '+
          'Demo post: '+plural(revs.length,'revision')+' on Walrus, '+n(dodged)+' dodged, '+n(silent)+' silent.',
          'Demo post right now: '+plural(revs.length,'revision')+' on Walrus \\u2212 '+n(onArc)+
          ' committed on Arc = '+plural(silent,'silent edit')+'.');
    }).catch(function(){
      say('Live numbers are unavailable: the Hexus API did not answer.',
          'Demo post right now: unavailable, the Hexus API did not answer.');
    });
  }
  function start(){ setTimeout(run, 400); }
  if(document.readyState==='complete') start(); else window.addEventListener('load', start);
})();
</script>"""


def js_escape(s: str) -> str:
    return s.replace("\\", "\\\\").replace('"', '\\"')


def html_escape(s: str) -> str:
    return html.escape(s, quote=False).replace("'", "&#x27;")


def variants(s: str, is_js: bool) -> list[str]:
    if is_js:
        v = {s, s.replace("’", "\\u2019"), s.replace("·", "\\xb7"), s.replace("&", "&amp;")}
    else:
        v = {s, html.escape(s, quote=False), html.escape(s, quote=False).replace("'", "&#x27;"),
             html.escape(s, quote=False).replace("’", "&#x27;")}
    return [x for x in v if x]


def build_table(is_js: bool) -> tuple[re.Pattern, dict[str, tuple[str, str]]]:
    """One regex over every key (longest first), so no replacement is replaced again."""
    table: dict[str, tuple[str, str]] = {}
    for old, new in TEXT:
        enc = js_escape(new) if is_js else html_escape(new)
        for va in variants(old, is_js):
            if old in WORDY:
                if is_js:
                    table[f'"{va}"'] = (f'"{enc}"', old)
                else:
                    table[f">{va}<"] = (f">{enc}<", old)
                    table[f'alt="{va}"'] = (f'alt="{html.escape(new)}"', old)
            else:
                table[va] = (enc, old)
    keys = sorted(table, key=len, reverse=True)
    return re.compile("|".join(re.escape(k) for k in keys)), table


def apply_text(text: str, is_js: bool, found: dict[str, int]) -> str:
    pat, table = build_table(is_js)

    def sub(m: re.Match) -> str:
        new, old = table[m.group(0)]
        found[old] = found.get(old, 0) + 1
        return new
    if not is_js:
        # whitespace inside >  word  < around short words
        text = re.sub(r">\s+([^<>]*?)\s+<", lambda m: f">{m.group(1)}<" if m.group(1) in WORDY else m.group(0), text)
    return pat.sub(sub, text)


def manifest_chunks(src: Path, pages: tuple[str, ...]) -> set[str]:
    """Chunk paths that _buildManifest.js lists for `pages` (the runtime fetches them on navigation/errors)."""
    out: set[str] = set()
    for mf in src.glob("_next/static/*/_buildManifest.js"):
        t = mf.read_text()
        params = re.match(r"self\.__BUILD_MANIFEST=function\(([^)]*)\)", t)
        call = re.search(r"\}\}\((.*)\),self\.__BUILD_MANIFEST_CB", t, re.S)
        env: dict[str, str] = {}
        if params and call:
            args = re.findall(r'"(?:\\.|[^"\\])*"|void 0|[^,]+', call.group(1))
            for name, val in zip(params.group(1).split(","), args):
                if val.startswith('"'):
                    env[name.strip()] = val[1:-1]
        for page in pages:
            m = re.search(r'"' + re.escape(page) + r'":\[([^\]]*)\]', t)
            if not m:
                continue
            for item in m.group(1).split(","):
                item = item.strip()
                path = item[1:-1] if item.startswith('"') else env.get(item, "")
                if path.startswith("static/chunks/"):
                    out.add(path[len("static/chunks/"):])
    return out


def text_files(out: Path) -> list[Path]:
    return [out / "index.html", *sorted(out.glob("_next/static/chunks/**/*.js"))]


def build() -> int:
    if not SRC.is_dir():
        sys.exit(f"missing source landing: {SRC}")
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(SRC, OUT, ignore=shutil.ignore_patterns(".DS_Store", "*.md", "img", "favicon.*", "meta"))

    # only the home page ships: keep chunks index.html loads plus those the manifest names for /, /404, /_error
    used = set(re.findall(r'src="/_next/static/chunks/([^"]+)"', (OUT / "index.html").read_text()))
    used |= manifest_chunks(OUT, ("/", "/_error", "/404"))
    for js in OUT.glob("_next/static/chunks/**/*.js"):
        if js.relative_to(OUT / "_next/static/chunks").as_posix() not in used:
            js.unlink()

    found: dict[str, int] = {}
    ctx_hits = [0] * len(CTX)
    emoji_hits: dict[str, int] = {}
    link_hits = {a: 0 for a, _ in LINKS}
    for p in text_files(OUT):
        is_js = p.suffix == ".js"
        t = p.read_text()
        n = t
        for i, (ho, hn, jo, jn) in enumerate(CTX):
            o, nw = (jo, jn) if is_js else (ho, hn)
            if o in n:
                ctx_hits[i] += n.count(o)
                n = n.replace(o, nw)
        for o, nw in (EMOJI_JS if is_js else EMOJI_HTML):
            if o in n:
                emoji_hits[o] = emoji_hits.get(o, 0) + n.count(o)
                n = n.replace(o, nw)
        for a, b in LINKS:
            if a in n:
                link_hits[a] += n.count(a)
                n = n.replace(a, b)
        if not is_js or "/pages/" in p.as_posix() or p.name.startswith("889-"):
            n = apply_text(n, is_js, found)
        # file names, then any leftover product name in template config strings
        for a, b in RENAME.items():
            n = n.replace("/" + a, "/" + b)
        n = n.replace(OLD_LOGO, NEW_LOGO)
        n = n.replace("SOAK", "HEXUS").replace("Soak", "Hexus").replace("soak", "hexus")
        # social preview image
        n = n.replace('content="//og/default.png"', 'content="/meta/og.png"').replace('"/og/default.png"', '"/meta/og.png"')
        if p.name == "index.html":
            n = n.replace('<link rel="icon" href="/favicon.ico" sizes="any"/>', '<link rel="icon" href="/favicon.ico" sizes="32x32"/>')
            n = n.replace("</head>", HIDE_CSS + "</head>", 1)
            n = n.replace("</body>", LIVE_SCRIPT + "</body>", 1)
        if n != t:
            p.write_text(n)

    # pictures: generated art + the one abstract image kept from the source
    (OUT / "img").mkdir()
    for rel in KEEP_FROM_SOURCE:
        dst = OUT / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(SRC / rel, dst)
    for a in ART.rglob("*"):
        if not a.is_file() or a.name == ".DS_Store":
            continue
        rel = a.relative_to(ART)
        if rel.parts[0] == "meta" or rel.name.startswith("favicon"):
            dst = OUT / rel
        else:
            dst = OUT / "img" / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(a, dst)
    (OUT / "meta" / "manifest.webmanifest").write_text(
        '{\n  "name": "Hexus",\n  "short_name": "Hexus",\n  "icons": [\n'
        '    {"src": "/meta/android-chrome-192x192.png", "sizes": "192x192", "type": "image/png"},\n'
        '    {"src": "/meta/android-chrome-512x512.png", "sizes": "512x512", "type": "image/png"}\n  ]\n}\n')

    # every picture the page references must exist; drop the ones nothing references
    alltext = "".join(p.read_text() for p in text_files(OUT))
    missing_img = sorted(set(re.findall(r'/(img/[A-Za-z0-9_./-]+\.(?:png|jpe?g|webp|svg))', alltext))
                         - {p.relative_to(OUT).as_posix() for p in OUT.glob("img/**/*") if p.is_file()})
    for img in OUT.glob("img/**/*"):
        if img.is_file() and "/" + img.relative_to(OUT).as_posix() not in alltext:
            img.unlink()

    code = 0
    missing = [old for old, _ in TEXT if old not in found]
    missing += [f"CTX[{i}] {CTX[i][0][:60]}" for i, c in enumerate(ctx_hits) if c == 0]
    missing += [o for o, _ in EMOJI_HTML + EMOJI_JS if o not in emoji_hits]
    missing += [a for a, c in link_hits.items() if c == 0]
    if missing:
        print("keys not found in the source:", *missing, sep="\n  ")
        code = 1
    if missing_img:
        print("pictures referenced but not generated:", *missing_img, sep="\n  ")
        code = code or 1

    # guard: no old-product words and no emoji anywhere in the output
    hits = []
    emo = []
    for p in sorted(OUT.rglob("*")):
        if p.suffix not in (".html", ".js", ".css", ".svg", ".webmanifest", ".json"):
            continue
        t = p.read_text(errors="ignore")
        for m in GUARD.finditer(t):
            hits.append(f"{p.relative_to(OUT)}: …{t[max(0, m.start() - 40):m.end() + 40]}…")
        if p.suffix in (".html", ".svg", ".webmanifest") or "chunks/889-" in p.as_posix() or "/pages/" in p.as_posix():
            for m in EMOJI.finditer(t):
                emo.append(f"{p.relative_to(OUT)}: {t[max(0, m.start() - 40):m.end() + 10]!r}")
    if hits:
        print(f"guard: {len(hits)} old-product word(s) left:", *hits[:40], sep="\n  ")
        code = 2
    if emo:
        print(f"guard: {len(emo)} emoji left:", *emo[:20], sep="\n  ")
        code = code or 3
    print("landing ->", OUT)
    print("keys replaced:", sum(found.values()), "| guard:", "clean" if not hits else "FAILED",
          "| emoji:", "none" if not emo else "FOUND")
    return code


if __name__ == "__main__":
    sys.exit(build())
