"""Rebuild the recorded fixtures of the crypto news lane ("general") from the radar's own cache.

Usage: python3 -I scripts/radar/tools/build_general_fixtures.py CACHE_SOURCES_DIR OUT_DIR [PROTOS_CACHE_JSON]

CACHE_SOURCES_DIR is .cache/radar/sources (gitignored: parsed feed items of a live run, here the run of 2026-11-24:
title, link, date, the feed description cut to 280 characters, category tags). PROTOS_CACHE_JSON is the parsed
Protos feed of the probe of 2026-11-28. Neither is committed. The committed fixtures are this script's output:

- only the selected items (by headline), each one a recorded feed item: its title, link, publication date, excerpt
  and tags exactly as the radar parsed them. Nothing is invented here; invented items live in
  fixtures/general/synthetic-*.xml and say so;
- no author field is written, a feed whose tags name people ("dropCategories") gets no tags, and the items in
  NO_EXCERPT are written without their excerpt (it is about people; the lane excludes these items by tag or headline);
- NO personal name: every title and excerpt goes through the radar's redactor (safety.redact_people; each
  redaction is printed so a reader can check the line), and an item is refused (the script stops) when its headline
  has a redacted name or a capitalised word the lane's own fail-closed check cannot place (general.read_names).
  Person cases are tested with invented names only. A person must still read the output before it is committed: a
  public repository keeps a missed name for good.
"""

import html
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from radarlib import general, safety  # noqa: E402
from radarlib.textutil import parse_iso  # noqa: E402

CACHE, OUT = sys.argv[1], sys.argv[2]
PROTOS = sys.argv[3] if len(sys.argv) > 3 else None
os.makedirs(os.path.join(OUT, "general"), exist_ok=True)

# outlet -> (channel title, site link, headline needles). Each needle picks the first cached item whose title holds it.
PICKS = {
    "coindesk": ("CoinDesk", "https://www.coindesk.com/", [
        "South Korea proposes ending 2017 ICO ban",
        "South Korea regulator backs bank-controlled stablecoins",
        "Anchorage Digital to unveil new asset-management subsidiary",
        "JPMorgan, HSBC and StoneX complete first digital gold trades",
        "U.S. seeks $1.1 billion seized in Binance hack",
        "Bitcoin hands back Monday's Nvidia-driven gains",
        "Bitcoin's 5-year return is nearly zero",
        "BTCS sells more than half its ether",
    ]),
    "decrypt": ("Decrypt", "https://decrypt.co/", [
        "South Korea Moves to Lift Its ICO Ban",
        "Europol Traces $28M in Crypto",
        "Czech Authorities Charge 15",
        "Justice Department Moves to Forfeit",
        "Signal Calls OS-Level AI",
        "Perps and Swaps: How to Trade the News",
    ]),
    "cointelegraph": ("Cointelegraph", "https://cointelegraph.com/", [
        "BlackRock launches tokenized money market fund",
        "Swiss central bank, UBS and SIX study ledger",
        "Ethereum Foundation doubles protocol security team ahead of overhaul",
        "what happened in crypto today",
        "Bitcoin dips back under $60K",
        "CFTC sets new prediction market rules",
        "Strategy buys 457 Bitcoin",
    ]),
    "theblock": ("The Block", "https://www.theblock.co/", [
        "California court terminates lawsuit against Coinbase",
        "BlackRock opens tokenized money market fund",
        "Ethereum Foundation doubles protocol security team, calls AI",
        "Robinhood co-leads $5 million seed round",
        "plans early 2027 launch of US credit cards with bitcoin cashback",
        "draft crypto bill sets path for domestic ICOs",
        "Entered Peak FEAR",
        "Crypto Market Structure Basics",
    ]),
    "thedefiant": ("The Defiant", "https://thedefiant.io/", [
        "Stellar's Bell Upgrade Goes Live",
        "BlackRock Opens Hong Kong Fund to Stablecoin Payments",
        "ECB Approves Wider Tokenized Collateral Access",
        "SEC Staff Give Molecule No-Action Relief",
        "Hong Kong Gazettes Bill to Expand Crypto Licensing",
        "Solana Testnet to Require SBPFv3",
        "Fidelity Crypto Adds AAVE, LINK and UNI",
        "USDC Supply Falls 84%",
        "CFTC Finalizes Reporting Rules for Event Contracts",
    ]),
    "dlnews": ("DL News", "https://www.dlnews.com/", [
        "CFTC approves Backpack to run derivatives exchange",
        "Binance obtains $6.5 billion freezing order",
        "Bank of Russia clears 17 crypto exchangers",
        "hits $124m revenue record",
    ]),
    "cryptonews": ("crypto.news", "https://crypto.news/", [
        "South Korea unveils crypto bill to lift ICO ban",
        "UniCredit opens €1,000 Bitcoin certificate",
        "Aston Martin",
        "Ethereum price falls below $1,700",
        "Where can Bitcoin count toward a US exchange",
    ]),
    "coinedition": ("Coin Edition", "https://coinedition.com/", [
        "Binance Blockchain Week 2026: Main Stage Agenda",
        "Terra Classic (LUNC) Price Prediction",
    ]),
}
PROTOS_PICKS = ("Protos", "https://protos.com/", [
    "Bitcoin falls below $60,000 after Nvidia chips found in China",
    "Ukrainian parliament gives green flag to legalized crypto trading",
    "Ripple was worth both $90.10 and $300 per share",
])
DROP_TAGS = {"protos"}
# Items committed WITHOUT their excerpt: the lane excludes them by their tag or headline alone, and their excerpts are
# about people (contestants' handles, a private matter) that redaction cannot make fit for a public repository.
NO_EXCERPT = ("Aston Martin", "Bitcoin falls below $60,000 after Nvidia chips")
# Words the lane's check cannot place in a selected headline, read and found to name nobody. Add nothing here
# without reading the headline.
ALLOW_UNRESOLVED = {}


def esc(text):
    return html.escape(text or "", quote=False)


def cdata(text):
    return "<![CDATA[" + (text or "").replace("]]>", "]]]]><![CDATA[>") + "]]>"


def rfc822(iso):
    return parse_iso(iso).strftime("%a, %d %b %Y %H:%M:%S +0000")


def check(sid, item):
    """The item as it is committed: names redacted with the radar's own rules (safety.redact_people), and refused when
    the lane's fail-closed check still cannot place a word of its headline."""
    out = dict(item)
    if any(needle in (item.get("title") or "") for needle in NO_EXCERPT):
        item = dict(item, excerpt="")
        print(f"  excerpt left out of {sid}: {item['title'][:70]!r}")
    for field in ("title", "excerpt"):
        text, count = safety.redact_people(item.get(field) or "")
        if count:
            print(f"  redacted {count} name(s) in the {field} of {sid}: {text[:90]!r}  <- read this one")
        out[field] = text
    names = general.read_names(out["title"], out.get("excerpt") or "")
    unresolved = [n for n in names.unresolved if n not in ALLOW_UNRESOLVED.get(sid, ())]
    if unresolved or names.placeholder:
        raise SystemExit(f"{sid}: {out['title'][:70]!r}: a name in the headline ({unresolved or 'redacted'}): pick another item")
    return out


def write(path, sid, channel, link, items):
    parts = ['<?xml version="1.0" encoding="UTF-8"?>\n',
             f"<!-- RECORDED feed items ({sid}), built by scripts/radar/tools/build_general_fixtures.py from the radar's cache:\n"
             "     title, link, date, excerpt (at most 280 characters) and tags as parsed. No author fields. Selected so that\n"
             "     no item names a person. Used by the crypto news lane's tests only (general.fixture). -->\n",
             '<rss version="2.0">\n<channel>\n',
             f"  <title>{esc(channel)}</title>\n  <link>{esc(link)}</link>\n",
             "  <description>Trimmed fixture for the crypto news lane: selected recorded items.</description>\n"]
    for item in items:
        parts.append("  <item>\n")
        parts.append(f"    <title>{cdata(item['title'])}</title>\n")
        parts.append(f"    <link>{esc(item['url'])}</link>\n")
        parts.append(f"    <pubDate>{rfc822(item['publishedUtc'])}</pubDate>\n")
        if sid not in DROP_TAGS:
            for tag in item.get("categories") or []:
                parts.append(f"    <category>{cdata(tag)}</category>\n")
        parts.append(f"    <description>{cdata(item.get('excerpt') or '')}</description>\n")
        parts.append("  </item>\n")
    parts.append("</channel>\n</rss>\n")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("".join(parts))
    print(f"wrote {path}: {len(items)} items")


def pick(sid, items, needles):
    chosen = []
    for needle in needles:
        hit = next((it for it in items if needle.lower() in (it.get("title") or "").replace("’", "'").lower()), None)
        if hit is None:
            raise SystemExit(f"{sid}: no cached item with {needle!r}")
        chosen.append(check(sid, hit))
    return chosen


for sid, (channel, link, needles) in PICKS.items():
    with open(os.path.join(CACHE, sid + ".json"), encoding="utf-8") as fh:
        items = json.load(fh)["items"]
    write(os.path.join(OUT, "general", sid + ".xml"), sid, channel, link, pick(sid, items, needles))
if PROTOS:
    with open(PROTOS, encoding="utf-8") as fh:
        items = json.load(fh)["items"]
    channel, link, needles = PROTOS_PICKS
    write(os.path.join(OUT, "protos.xml"), "protos", channel, link, pick("protos", items, needles))
