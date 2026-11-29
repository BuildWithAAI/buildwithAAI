"""Source parsers. Each takes (body: bytes, source: dict, ctx: dict) and returns
(items, warnings). Items are plain dicts holding only a title, a URL, dates, an
excerpt of at most 280 characters and a few structured fields. Parsers raise
ParseError when the page or feed has no recognisable structure; the caller then
skips the source with a warning, so a bad page never crashes a run.

Feed safety: XML is parsed with xml.etree.ElementTree (expat: no external entity
or network resolution). Before that, a structural pre-scan with expat itself refuses
any document with an internal DTD subset or an entity declaration, wherever it
appears and in any encoding (a long comment before the DOCTYPE or a UTF-16 body
cannot hide one). Feed text is only ever treated as data.

Caveats about the mechanism ("the exact mechanism remains under investigation",
"suspected compromise") are often past the first 280 characters, so each parser
reads them from the FULL text and stores the qualifying sentence (280 characters at
most) as its own field, with the mechanism status.
"""

import datetime as dt
import html
import json
import re
import urllib.parse
import xml.etree.ElementTree as ET
from xml.parsers import expat

from .classify import mechanism_qualifier, origin_of
from .htmldom import parse_html
from .textutil import (
    EXCERPT_MAX, MONEY_RE, clean_ws, format_usd_exact, html_to_text, iso_z, money_value,
    parse_any_date, parse_iso, parse_rfc822, truncate,
)

# 2026-11-25.1: invisible characters stripped (and counted), origins read from the summary and the title separately,
# AI Incident Database listing dates kept apart from publication dates
# 2026-11-25.2: a cue verb read as a passive or a result never names an origin ("Bybit Reported Hacked", "USDC Tied to")
# 2026-11-29.1: a tracker record that names a person ("Name (@handle)") keeps its facts and loses the name
PARSER_VERSION = "2026-11-29.1"
MAX_ITEMS = 200


class ParseError(Exception):
    pass


# A tracker record whose "protocol" is a person: the incident databases list a hacked individual as "Name (@handle)"
# or as a bare "@handle". The channel never names a person, so such a record keeps its facts (date, loss, method) and
# loses the name everywhere the radar writes: title, key, link fragment, excerpt, lead, qualifier, cited link. The
# names travel in the item's in-memory "withheldNames" only, so the run can also redact them in other sources' text;
# they are never exported.
PERSON_TEXT = "[named person]"
_PERSON_RECORD = re.compile(
    r"^\s*(?:(?P<nick>[^()@]{1,60}?)\s*[(（]\s*@(?P<handle>[A-Za-z0-9_]{2,30})\s*[)）]|@(?P<bare>[A-Za-z0-9_]{2,30}))\s*$")


def person_record(name):
    """The names to withhold when a tracker record's name is a person's ("Name (@handle)", "@handle"), else ()."""
    match = _PERSON_RECORD.match(name or "")
    if not match:
        return ()
    return tuple(n.strip() for n in (match.group("nick"), match.group("handle"), match.group("bare")) if n and n.strip())


def scrub_names(text, names):
    """text with every withheld name removed: the name as written (any case), and any word that contains a name of
    four or more characters ("$NAME", "namewallet1", "@name_x"); a shorter name only as a whole word. Over-redaction
    is the safe side here: this is one record's own description."""
    if not text or not names:
        return text
    for name in sorted({n for n in names if n}, key=len, reverse=True):
        core = re.escape(name)
        if len(name) >= 4:
            pattern = rf"[$@#]?[A-Za-z0-9_]*{core}[A-Za-z0-9_]*"
        else:
            pattern = rf"(?<![A-Za-z0-9_])[$@#]?{core}(?![A-Za-z0-9_])"
        text = re.sub(pattern, PERSON_TEXT, text, flags=re.IGNORECASE)
    text = re.sub(r"\[named person\](?:\s*[(（]\s*\[named person\]\s*[)）])+", PERSON_TEXT, text)
    return re.sub(r"(?:\[named person\]\s*){2,}", PERSON_TEXT + " ", text)


TRACKER_LABELS = {"defillama_hacks": ("defillama", "DefiLlama hacks"), "slowmist_hacked": ("slowmist", "SlowMist Hacked")}


def record_person_names(item, parser):
    """Section 9 of the public-copy spec (finding 2): a tracker record whose name is a person's although it has no
    "(@handle)": a bare full name ("Quorrin Vexley": classify.subject_person_risk) or a given name alone. The names
    to withhold, else (). A DefiLlama record of a listed
    protocol (a protocol id and a protocol-like target type) is the protocol's own record and keeps its name here (the
    public copy vets it separately)."""
    if parser not in TRACKER_LABELS or item.get("kind") != "structured" or item.get("withheldNames"):
        return ()
    record = item.get("record") or {}
    name = record.get("name")
    if not isinstance(name, str) or not name.strip():
        return ()
    if parser == "defillama_hacks" and (record.get("defillamaId") or record.get("parentProtocolId")) and \
            record.get("targetType") in LISTED_PROTOCOL_TYPES:
        return ()
    from . import classify   # the shared person tests (vet.person_shaped uses the same)
    # a one-word name is a person's only when it is a given name (a pronoun in the record's text may be about someone
    # else: "Acmepen disclosed ... a trader had his wallet compromised"); the public copy withholds any record whose
    # text speaks of a person anyway (vet.person_row, member_speaks_of_person)
    if not (classify.subject_person_risk(name, "news")
            or (len(name.split()) == 1 and classify.subject_is_person(name, "news", ""))):
        return ()
    return (name.strip(),)


# the target types of a DefiLlama record that a listed protocol can have (the public copy names no record: vet.py)
LISTED_PROTOCOL_TYPES = ("DeFi Protocol", "CEX", "Chain", "Liquidity Pool", "NFTfi", "Prediction Market",
                         "Gambling Platform")


def as_person_record(item, names, parser, seen):
    """A parsed tracker record rewritten as the parser writes a person's record: the name out of the title, key, link
    fragment, excerpt, lead, qualifier and record, the cited link dropped, the names in withheldNames (in memory only).
    seen: the per-source counter of _person_ident."""
    prefix, label = TRACKER_LABELS[parser]
    out = dict(item)
    day = item.get("eventDate") or ""
    record = dict(item.get("record") or {})
    ident = _person_ident(day, record.get("amount"), seen)
    # the record's own text loses the name and each of its words (four letters or more); the run learns the full name
    # only (safety.person_tokens adds the surname itself, never a common or organisation word)
    from .safety import ORG_WORDS
    scrub = list(names) + [w for n in names for w in re.findall(r"[A-Za-z][A-Za-z'’-]{3,}", n)
                           if w.lower() not in ORG_WORDS]
    for field in ("excerpt", "lead", "qualifier"):
        if isinstance(out.get(field), str):
            out[field] = scrub_names(out[field], scrub)
    url = item.get("url") or ""
    out.update(withheldNames=list(names), key=f"{prefix}:{ident}", title=f"{label}: {PERSON_TEXT} ({day})",
               url=url.split("#", 1)[0] + "#" + urllib.parse.quote(ident), referenceUrl=None)
    if out.get("categories"):
        out["categories"] = [scrub_names(c, scrub) for c in out["categories"]]
    record["name"] = None
    out["record"] = record
    return out


def _person_ident(day_iso, amount, seen):
    """A stable identity for a person's record with nothing of the name in it: the date, the reported loss and, for a
    second such record on one day, its order."""
    base = f"person-{day_iso}-{int(amount or 0)}"
    seen[base] = seen.get(base, 0) + 1
    return base if seen[base] == 1 else f"{base}-{seen[base]}"



def first_sentence(text, limit=200):
    text = clean_ws(text)
    match = re.search(r"(?<=[.!?])\s+(?=[A-Z0-9“\"(])", text)
    sentence = text[: match.start()] if match else text
    return truncate(sentence, limit)


def _qualify(item, full_text, publisher="", parts=None, title=None):
    """Adds the mechanism status and qualifying sentence read from the full text, and the organisation the item
    relays (its origin), to a parsed item. parts: the texts to read the origin from, one at a time (the summary), then
    the title (read as a headline), so a name never runs from a headline into the summary."""
    status, sentence = mechanism_qualifier(full_text)
    if status:
        item["mechanismStatus"] = status
        item["qualifier"] = truncate(sentence, EXCERPT_MAX)
    texts = [(text, False) for text in parts or (full_text,)] + ([(title, True)] if title else [])
    for text, headline in texts:
        origin = origin_of(text, publisher, headline=headline)
        if origin:
            item["origin"] = origin
            break
    return item


# Characters that hide text from a reader: Unicode tag characters ("ASCII smuggling") and bidi controls. clean_ws drops
# them (and every other invisible character); a feed that carries them gets a warning, because hidden text in a feed
# is an attempt to instruct an AI that reads it.
_HIDING = re.compile("[\U000E0000-\U000E007F\u202A-\u202E\u2066-\u2069]")


def hidden_characters(*fragments):
    """How many hiding characters the raw fragments carry (entities decoded)."""
    return sum(len(_HIDING.findall(html.unescape(f or ""))) for f in fragments)


def clean_url(url, base=None):
    if not url:
        return None
    url = url.strip()
    if base:
        url = urllib.parse.urljoin(base, url)
    parts = urllib.parse.urlsplit(url)
    if parts.scheme not in ("http", "https"):
        return None
    query = [(k, v) for k, v in urllib.parse.parse_qsl(parts.query, keep_blank_values=True)
             if not k.lower().startswith("utm_")]
    return urllib.parse.urlunsplit((parts.scheme, parts.netloc, parts.path, urllib.parse.urlencode(query), ""))


# ------------------------------------------------------------------ DefiLlama

DEFILLAMA_FIELDS = {
    # field: (expected types, meaning) -- verified against the live API on 2026-11-24
    "date": "int: Unix seconds at 00:00 UTC of the incident day",
    "name": "str: protocol / target name, sometimes with a parenthetical (e.g. 'Wagyu (XMR1)')",
    "classification": "str|null: one of 13 classes (Access Control, Protocol Logic, Key Compromise, ...)",
    "technique": "str|null: one of ~80 techniques (Private Key Compromised, DNS Hijack, Phishing, ...)",
    "amount": "int|float|null: USD loss as recorded by DefiLlama",
    "chain": "list[str]|null: affected chains",
    "bridgeHack": "bool",
    "targetType": "str: DeFi Protocol, CEX, Wallet, Token, Chain, ...",
    "source": "str: reference URL; empty for every record on 2026-11-24",
    "returnedFunds": "int|float|null: USD returned",
    "defillamaId": "str|null: DefiLlama protocol id or 'chain#<slug>'",
    "parentProtocolId": "str|null (optional key): 'parent#<slug>'",
    "language": "str|null: contract language (Solidity, Rust, ...)",
    "description": "str|null: free-text summary (stored truncated to 280 chars)",
}


def _num(value):
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value) if value == value else None
    return None


def parse_defillama_hacks(body, source, ctx):
    try:
        data = json.loads(body.decode("utf-8") if isinstance(body, bytes) else body)
    except (ValueError, UnicodeDecodeError) as err:
        raise ParseError(f"not JSON: {err}") from None
    if not isinstance(data, list):
        raise ParseError("expected a JSON array of hack records")
    run_date = ctx["runDate"]
    max_age = int(ctx.get("maxAgeDays", 120))
    items, warnings, bad = [], [], 0
    person_seen = {}
    api_url = source["url"]
    for record in data:
        try:
            if not isinstance(record, dict) or not isinstance(record.get("name"), str):
                raise ValueError("missing name")
            stamp = record.get("date")
            if isinstance(stamp, bool) or not isinstance(stamp, (int, float)):
                raise ValueError("missing date")
            day = dt.datetime.fromtimestamp(int(stamp), dt.timezone.utc).date()
        except (ValueError, OverflowError, OSError):
            bad += 1
            continue
        if day > run_date + dt.timedelta(days=1) or (run_date - day).days > max_age:
            continue
        name = clean_ws(record["name"])
        chains = record.get("chain") if isinstance(record.get("chain"), list) else []
        chains = [clean_ws(c) for c in chains if isinstance(c, str) and c.strip()]
        amount = _num(record.get("amount"))
        returned = _num(record.get("returnedFunds"))
        classification = clean_ws(record.get("classification") or "") or None
        technique = clean_ws(record.get("technique") or "") or None
        target = clean_ws(record.get("targetType") or "") or None
        description = clean_ws(record.get("description") or "")
        withheld = person_record(name)
        if withheld:
            description = scrub_names(description, withheld)
            shown, ident = PERSON_TEXT, _person_ident(day.isoformat(), amount, person_seen)
        else:
            shown, ident = name, f"{name}@{day.isoformat()}"
        head = [shown, day.isoformat()]
        head.append(f"reported loss {format_usd_exact(amount)}" if amount else "loss not stated")
        if returned:
            head.append(f"returned {format_usd_exact(returned)}")
        if classification or technique:
            head.append(f"{classification or 'Unclassified'} / {technique or 'Unknown'}")
        if target:
            head.append(f"target: {target}")
        if chains:
            head.append("chains: " + ", ".join(chains))
        if record.get("bridgeHack") is True:
            head.append("bridge hack: yes")
        excerpt = truncate(" · ".join(head) + (" · " + description if description else ""), EXCERPT_MAX)
        reference = record.get("source") if isinstance(record.get("source"), str) else ""
        if withheld:
            reference = ""  # the cited link is the person's own post or an article about them
        qualified = {}
        _qualify(qualified, description)
        if technique == "Unknown" and "mechanismStatus" not in qualified:
            qualified.update(mechanismStatus="unknown", qualifier=f"{classification or 'Unclassified'} / Unknown")
        items.append({**qualified,
            "kind": "structured",
            **({"withheldNames": list(withheld)} if withheld else {}),
            "key": f"defillama:{ident}",
            "title": f"DefiLlama hacks: {shown} ({day.isoformat()})",
            "url": api_url + "#" + urllib.parse.quote(ident),
            "publishedUtc": None,
            "eventDate": day.isoformat(),
            "excerpt": excerpt,
            "lead": first_sentence(description) if description else "",
            "categories": [c for c in (classification, technique) if c],
            "referenceUrl": clean_url(reference) if reference else None,
            "record": {
                "name": None if withheld else name,
                "classification": classification,
                "technique": technique,
                "amount": amount,
                "returnedFunds": returned,
                "chains": chains,
                "bridgeHack": record.get("bridgeHack") is True,
                "targetType": target,
                "defillamaId": record.get("defillamaId") if isinstance(record.get("defillamaId"), str) else None,
                "parentProtocolId": record.get("parentProtocolId") if isinstance(record.get("parentProtocolId"), str) else None,
            },
        })
    if bad:
        warnings.append(f"{bad} malformed DefiLlama record(s) skipped")
    if not items and data and not bad:
        warnings.append(f"no DefiLlama records within {max_age} days of {run_date}")
    return items, warnings


# ------------------------------------------------------------------ RSS / Atom

def _refuse_dtd(body):
    """Structural pre-scan with expat: refuse an internal DTD subset or any entity declaration, wherever it is and in
    any encoding. External DTDs are never fetched (parameter entity parsing is off)."""
    scanner = expat.ParserCreate()
    scanner.SetParamEntityParsing(expat.XML_PARAM_ENTITY_PARSING_NEVER)

    def doctype(_name, _sysid, _pubid, has_internal_subset):
        if has_internal_subset:
            raise ParseError("feed declares an internal DTD subset (entities); refused")

    def entity(*_args):
        raise ParseError("feed declares XML entities; refused")

    scanner.StartDoctypeDeclHandler = doctype
    scanner.EntityDeclHandler = entity
    scanner.UnparsedEntityDeclHandler = entity
    try:
        scanner.Parse(body, True)
    except expat.ExpatError as err:
        raise ParseError(f"XML parse error: {err}") from None


def _local(tag):
    return tag.rsplit("}", 1)[-1] if isinstance(tag, str) else ""


def _child(elem, *names):
    for child in elem:
        if _local(child.tag) in names:
            return child
    return None


def _children(elem, *names):
    return [child for child in elem if _local(child.tag) in names]


def _elem_text(elem):
    if elem is None:
        return ""
    kind = (elem.get("type") or "").lower()
    if kind == "xhtml" or len(elem):
        return clean_ws(" ".join(elem.itertext()))
    return elem.text or ""


# "Sponsored by RapidFort" in an item's author line (BleepingComputer): only this flag is kept, never the name
_SPONSORED_BYLINE = re.compile(r"\b(?:sponsored|partner content|brought to you by|paid (?:post|content)|advertorial)\b", re.IGNORECASE)
# WordPress feeds end every summary with "The post <title> appeared first on <site>." (opt-in per source: stripFeedFooter)
_FEED_FOOTER = re.compile(r"\s*The post\s.{1,400}?\sappeared first on\s[^.]{1,80}?\s?\.?\s*(?:…)?\s*$", re.DOTALL)
# a byline check is skipped when most of a feed (more than half) has no author line at all: the feed changed, not every
# post is a release. Above a fifth without one, the check still runs but says how many items it drops.
BYLINE_MIN_SHARE = 0.5
BYLINE_WARN_SHARE = 0.2


def _byline_text(entry):
    """The author line of an entry (dc:creator, RSS author, Atom author/name), for flags only: never stored."""
    parts = []
    for el in _children(entry, "creator", "author"):
        parts.append(clean_ws(" ".join(el.itertext())))
    return " ".join(p for p in parts if p)


def parse_feed(body, source, ctx, on_summary=None):
    """RSS/Atom items. on_summary(summary) -> (summary, extra fields) lets a source-specific parser read the FULL
    summary before it is cut to an excerpt (the AI Incident Database's citation link sits at its very end)."""
    if isinstance(body, str):
        body = body.encode("utf-8")
    _refuse_dtd(body)
    try:
        root = ET.fromstring(body)
    except ET.ParseError as err:
        raise ParseError(f"XML parse error: {err}") from None
    root_name = _local(root.tag)
    if root_name not in ("rss", "feed", "RDF"):
        raise ParseError(f"not an RSS/Atom document (root <{root_name}>)")
    entries = [e for e in root.iter() if _local(e.tag) in ("item", "entry")]
    if not entries and root_name != "feed" and _child(root, "channel") is None:
        raise ParseError("no channel or entries")
    items, warnings, skipped, hidden_items = [], [], 0, 0
    base = source.get("siteUrl") or source["url"]
    for entry in entries[:MAX_ITEMS]:
        try:
            raw_title = _elem_text(_child(entry, "title"))
            title = html_to_text(raw_title)
            link = None
            for link_el in _children(entry, "link"):
                href = link_el.get("href")
                rel = (link_el.get("rel") or "alternate").lower()
                if href and rel == "alternate":
                    link = href
                    break
                if not href and (link_el.text or "").strip():
                    link = link_el.text.strip()
                    break
            if not link:
                guid = _child(entry, "guid", "id")
                if guid is not None and (guid.text or "").startswith("http") and guid.get("isPermaLink", "true") != "false":
                    link = guid.text.strip()
            url = clean_url(link, base)
            if not title or not url:
                skipped += 1
                continue
            published = None
            for name in ("pubDate", "published", "date", "issued", "updated"):
                el = _child(entry, name)
                if el is not None and (el.text or "").strip():
                    published = parse_rfc822(el.text) if name == "pubDate" else parse_any_date(el.text)
                    if published:
                        break
            summary_el = _child(entry, "description", "summary")
            raw_summary = _elem_text(summary_el)
            summary = html_to_text(raw_summary)
            if not summary:
                content_el = _child(entry, "encoded", "content")
                raw_summary = _elem_text(content_el)
                summary = html_to_text(raw_summary)
            hidden = hidden_characters(raw_title, raw_summary)
            if source.get("stripFeedFooter"):
                summary = _FEED_FOOTER.sub("", summary).strip()
            extra = {}
            if on_summary is not None:
                summary, extra = on_summary(summary)
            categories = []
            if not source.get("dropCategories"):  # a feed whose tags name people keeps none (nothing to cache)
                for cat in _children(entry, "category", "subject"):
                    label = clean_ws(cat.get("term") or cat.text or "")
                    if label and label not in categories:
                        categories.append(label)
            item = _qualify({
                "kind": "news",
                "key": f"{source['id']}:{url}",
                "title": truncate(title, 300),
                "url": url,
                "publishedUtc": iso_z(published),
                "eventDate": None,
                "excerpt": truncate(summary, EXCERPT_MAX),
                "lead": first_sentence(summary) if summary else "",
                "categories": categories[:12],
            }, f"{title}. {summary}", source.get("publisher") or source.get("name") or "", parts=(summary,), title=title)
            if hidden:
                item["hiddenCharacters"] = hidden
                hidden_items += 1
            byline = _byline_text(entry)
            if byline and _SPONSORED_BYLINE.search(byline):
                item["sponsored"] = True
            if source.get("bylineRequired"):
                item["byline"] = bool(byline)
            item.update(extra)
            items.append(item)
        except Exception as err:  # one bad entry must not lose the feed
            skipped += 1
            warnings.append(f"entry skipped: {type(err).__name__}")
    if skipped:
        warnings.append(f"{skipped} entr(y/ies) without title or link skipped")
    if hidden_items:
        warnings.append(f"hidden characters removed from {hidden_items} item(s) (possible prompt injection)")
    if source.get("bylineRequired") and items:
        with_byline = sum(1 for it in items if it.get("byline"))
        if with_byline < BYLINE_MIN_SHARE * len(items):
            # most items have no author line: the feed changed, so the press-release check would drop everything
            for it in items:
                it.pop("byline", None)
            warnings.append(f"byline check skipped: only {with_byline} of {len(items)} items have an author line")
        elif len(items) - with_byline > BYLINE_WARN_SHARE * len(items):
            warnings.append(f"byline check: {len(items) - with_byline} of {len(items)} items have no author line and are "
                            "excluded as wire press releases")
    return items, warnings


# ------------------------------------------------------------------ AI Incident Database (RSS)

# every report's description ends with " ... (https://incidentdatabase.ai/cite/<incident>#<report>)", or with
# "(report_number: <n>)" while the report is not yet attached to an incident
_AIID_CITE = re.compile(r"\s*(?:\.\.\.|…)?\s*\((https://incidentdatabase\.ai/cite/(\d{1,7})(?:#\d{1,9})?)\)\s*$")
_AIID_REPORT_NO = re.compile(r"\s*(?:\.\.\.|…)?\s*\(report_number:\s*\d{1,9}\)\s*$")
# a publication date in the original report's URL path: /2026/10/28/ or 2026-10-28
_URL_DATE = re.compile(r"(?<!\d)(20\d{2})(?:/(\d{2})/(\d{2})(?=/|$)|-(\d{2})-(\d{2})(?!\d))")


def url_date(url, not_after=None):
    """The date a URL's path states (/2026/10/28/, 2026-10-28), or None."""
    path = urllib.parse.urlsplit(url or "").path
    for match in _URL_DATE.finditer(path):
        year = int(match.group(1))
        month, day = (match.group(2), match.group(3)) if match.group(2) else (match.group(4), match.group(5))
        try:
            value = dt.datetime(year, int(month), int(day), tzinfo=dt.timezone.utc)
        except ValueError:
            continue
        if not_after is None or value <= not_after:
            return value
    return None


def parse_aiid_feed(body, source, ctx):
    """The AI Incident Database's feed: every item is a report from ANOTHER outlet (its link is that original article).
    The citation link at the end of the description becomes the item's incident reference ("aiid:<n>": reports of one
    incident share it) and its trackerUrl; it is never fetched. Discovery only: facts come from the original report."""

    def on_summary(summary):
        extra = {}
        match = _AIID_CITE.search(summary)
        if match:
            extra = {"trackerUrl": match.group(1), "incidentRef": f"aiid:{int(match.group(2))}"}
        else:
            match = _AIID_REPORT_NO.search(summary)
        if match:
            cut = match.group(0)
            summary = summary[: match.start()].rstrip()
            if re.match(r"\s*(?:\.\.\.|…)", cut):
                summary += "…"  # the database cut the report's text: keep the sign that it is cut
        return summary, extra

    items, warnings = parse_feed(body, source, ctx, on_summary=on_summary)
    for item in items:
        item["listedReport"] = True  # the title and excerpt are the original outlet's, listed by the database
        # the feed's date is when the database ADDED the report, never when the outlet published it: kept apart as
        # listedUtc; the publication date is only the one the original link's path states, else unknown
        listed = parse_iso(item.get("publishedUtc")) if item.get("publishedUtc") else None
        item["listedUtc"] = item.get("publishedUtc")
        item["publishedUtc"] = iso_z(url_date(item.get("url"), listed))
    return items, warnings


# ------------------------------------------------------------------ rekt.news

_REKT_SUFFIX = re.compile(r"\s*-\s*rekt\s*$", re.IGNORECASE)


def parse_rekt(body, source, ctx):
    text = body.decode("utf-8", errors="replace") if isinstance(body, bytes) else body
    root = parse_html(text)
    articles = root.find_all("article")
    if not articles:
        raise ParseError("no <article> elements (page layout changed?)")
    base = source.get("siteUrl") or source["url"]
    items, warnings, skipped = [], [], 0
    for article in articles[:MAX_ITEMS]:
        heading = article.find(pred=lambda n: n.tag in ("h1", "h2", "h3", "h4", "h5", "h6") and n.class_contains("title"))
        heading = heading or article.find(pred=lambda n: n.tag in ("h1", "h2", "h3", "h4", "h5", "h6"))
        anchor = heading.find("a") if heading is not None else None
        if anchor is None or not anchor.get("href"):
            skipped += 1
            continue
        title = clean_ws(anchor.text())
        url = clean_url(anchor.get("href"), base)
        time_el = article.find("time")
        published = None
        if time_el is not None:
            published = parse_iso(time_el.get("datetime") or "") or _parse_long_date(time_el.text())
        excerpt_el = article.find(pred=lambda n: n.tag in ("section", "div") and n.class_contains("excerpt"))
        excerpt = ""
        if excerpt_el is not None:
            paragraphs = [p for p in excerpt_el.find_all("p") if not p.class_contains("more")]
            excerpt = paragraphs[0].text() if paragraphs else excerpt_el.text()
        tags = []
        for a in article.find_all("a"):
            href = a.get("href") or ""
            if "?tag=" in href:
                label = clean_ws(a.text())
                if label and label not in tags:
                    tags.append(label)
        if not title or not url:
            skipped += 1
            continue
        subject = _REKT_SUFFIX.sub("", title) if _REKT_SUFFIX.search(title) else None
        items.append(_qualify({
            "kind": "postmortem",
            "key": f"{source['id']}:{url}",
            "title": title,
            "url": url,
            "publishedUtc": iso_z(published),
            "eventDate": None,
            "excerpt": truncate(excerpt, EXCERPT_MAX),
            "lead": first_sentence(excerpt) if excerpt else "",
            "categories": tags[:8],
            "subject": clean_ws(subject) if subject else None,
        }, excerpt))
    if not items:
        raise ParseError("articles found but none had a title link")
    if skipped:
        warnings.append(f"{skipped} article(s) without a title link skipped")
    return items, warnings


def _parse_long_date(text):
    text = clean_ws(text)
    for fmt in ("%A, %B %d, %Y", "%B %d, %Y", "%b %d, %Y", "%d %B %Y", "%Y-%m-%d"):
        try:
            return dt.datetime.strptime(text, fmt).replace(tzinfo=dt.timezone.utc)
        except ValueError:
            continue
    return None


# ------------------------------------------------------------------ SlowMist Hacked

def parse_slowmist(body, source, ctx):
    text = body.decode("utf-8", errors="replace") if isinstance(body, bytes) else body
    root = parse_html(text)
    container = root.find("div", pred=lambda n: n.has_class("case-content"))
    if container is None:
        raise ParseError("no div.case-content (page layout changed?)")
    cases = container.find_all("li")
    if not cases:
        raise ParseError("case list is empty")
    base = source.get("siteUrl") or source["url"]
    items, warnings, skipped = [], [], 0
    person_seen = {}
    for case in cases[:MAX_ITEMS]:
        fields = {}
        for em in case.find_all("em"):
            label = clean_ws(em.text()).rstrip(":").strip().lower()
            parent = em.parent
            if parent is None or not label:
                continue
            value = parent.text()
            em_text = em.text()
            if value.startswith(em_text):
                value = value[len(em_text):]
            fields[label] = clean_ws(value)
        time_el = case.find("span", pred=lambda n: n.has_class("time"))
        day = parse_iso(time_el.text()) if time_el is not None else None
        target = fields.get("hacked target")
        if not target or day is None:
            skipped += 1
            continue
        description = fields.get("description of the event", "")
        withheld = person_record(target)
        if withheld:
            description = scrub_names(description, withheld)
        amount = None
        loss_text = fields.get("amount of loss", "")
        money = MONEY_RE.search(loss_text)
        if money:
            amount = money_value(money)
        method = fields.get("attack method") or None
        ref = case.find("a", pred=lambda n: (n.parent is not None and n.parent.class_contains("reference")))
        reference = clean_url(ref.get("href"), base) if ref is not None else None
        if withheld:
            reference = None  # the cited link is the person's own post or an article about them
            shown, ident = PERSON_TEXT, _person_ident(day.date().isoformat(), amount, person_seen)
        else:
            shown, ident = target, f"{target}@{day.date().isoformat()}"
        head = [shown, day.date().isoformat()]
        head.append(f"reported loss {format_usd_exact(amount)}" if amount else "loss not stated")
        if method:
            head.append(f"attack method: {method}")
        excerpt = truncate(" · ".join(head) + (" · " + description if description else ""), EXCERPT_MAX)
        items.append({
            **_qualify({}, description),
            "kind": "structured",
            **({"withheldNames": list(withheld)} if withheld else {}),
            "key": f"slowmist:{ident}",
            "title": f"SlowMist Hacked: {shown} ({day.date().isoformat()})",
            "url": source["url"] + "#" + urllib.parse.quote(ident),
            "publishedUtc": None,
            "eventDate": day.date().isoformat(),
            "excerpt": excerpt,
            "lead": first_sentence(description) if description else "",
            "categories": [method] if method else [],
            "referenceUrl": reference,
            "record": {"name": None if withheld else target, "amount": amount, "method": method},
        })
    if not items:
        raise ParseError("no case had a target and a date")
    if skipped:
        warnings.append(f"{skipped} case(s) without target/date skipped")
    return items, warnings


# ------------------------------------------------------------------ blog index cards (CertiK, TRM Labs)

def parse_blog_cards(body, source, ctx):
    text = body.decode("utf-8", errors="replace") if isinstance(body, bytes) else body
    root = parse_html(text)
    prefix = source.get("cardPathPrefix") or "/blog/"
    base = source.get("siteUrl") or source["url"]
    host = urllib.parse.urlsplit(base).netloc
    items, seen = [], set()
    for anchor in root.find_all("a"):
        href = anchor.get("href") or ""
        parts = urllib.parse.urlsplit(urllib.parse.urljoin(base, href))
        if parts.netloc != host or not parts.path.startswith(prefix) or parts.path.rstrip("/") == prefix.rstrip("/"):
            continue
        time_el = anchor.find("time")
        if time_el is None:
            continue  # category or navigation link, not a dated card
        url = clean_url(parts.geturl())
        if url in seen:
            continue
        heading = anchor.find(pred=lambda n: n.tag in ("h1", "h2", "h3", "h4") or n.class_contains("heading"))
        if heading is None:
            continue
        title = heading.text()
        published = parse_iso(time_el.get("datetime") or "") or _parse_long_date(time_el.text())
        desc_el = anchor.find(pred=lambda n: n is not heading and n.class_contains("line-clamp"))
        description = desc_el.text() if desc_el is not None else ""
        category = ""
        if time_el.parent is not None:
            category = time_el.parent.text().replace(time_el.text(), "")
            category = clean_ws(category.replace("·", " ")).strip(" -|")
        if not title:
            continue
        seen.add(url)
        items.append(_qualify({
            "kind": "blog",
            "key": f"{source['id']}:{url}",
            "title": truncate(title, 300),
            "url": url,
            "publishedUtc": iso_z(published),
            "eventDate": None,
            "excerpt": truncate(description, EXCERPT_MAX),
            "lead": first_sentence(description) if description else "",
            "categories": [category] if category else [],
        }, description))
        if len(items) >= MAX_ITEMS:
            break
    if not items:
        raise ParseError(f"no dated cards linking under {prefix} (page layout changed?)")
    return items, []


PARSERS = {
    "defillama_hacks": parse_defillama_hacks,
    "rss": parse_feed,
    "atom": parse_feed,
    "aiid_rss": parse_aiid_feed,
    "rekt_news": parse_rekt,
    "slowmist_hacked": parse_slowmist,
    "blog_cards": parse_blog_cards,
}
