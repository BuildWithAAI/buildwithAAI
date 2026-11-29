"""When a name may be public (the public radar copy, spec section 3), and when a row is about a person (spec 2.2).

The result of vetting is a CANONICAL string: the allowlist entry's own spelling. Only that string is ever published or
slugged into an id; the raw subject a headline or a tracker record gave never is.

Rule 0 (shape gate): the raw name holds none of ( ) [ ] { } @ / \\ # | : and equals its own canonical form under
textutil.norm_name (case and spacing only). core_name is never used here: it strips parentheticals, so
"Zentrix (Quorrin Vexley)" would vet as "zentrix" and publish the raw string.
Rule 1 (allowlist), necessary but not enough since D6 below (repair round 3, P2): the news gate's allowlist keys organisations, protocols,
securityFirms and chains, plus members of an aliases group that holds one of those. "A and B" / "A, B and C" vet only
when every part vets. A missing or unreadable allowlist vets nothing (fail closed). A name on a never-vet list
(blocked, officials, show, terms, ambiguousNames) never vets. Personal risk always wins: a personRisk row never vets.
There is no rule that vets a name from a tracker record's shape: three review rounds each found another record-name
shape such a rule let through. A name becomes public only by a person adding it to the allowlist in a reviewed edit,
and then only for a row that a structured organisation record of that entry backs (D6).

Decision D6 (names only from a structured organisation record): being on the allowlist is necessary, not enough. A row
gets its canonical name (and a named id) only when (a) a member is a record of a tracker on ORGANISATION_TRACKERS whose
OWN record name vets (record_entry) to that same entry and whose OWN target category is on that tracker's closed list,
and (b) the D1 tie (tied_person_signal) fires on no member. Free text (titles, excerpts, facts, notes, carried texts)
never names a row, however it is phrased. record_vetted() is (a), public_subject() is (a) and (b); vet_incident, the
publish re-projection, the news lane (vet_actors) and the person-row path all go through them. A row without (a) takes
the path of an unvetted subject: any person signal omits it, else it is published by type with a neutral id.

Person rows (P4): a person signal never decides a name, it decides OMISSION. person_row() says when a row of the full
file is about a person; the public copy then leaves it out, counts it and keeps its refs out of seenRecordRefs.
"""

import re

from . import classify, parsers, safety
from .textutil import norm_name

FORBIDDEN_CHARS = tuple("()[]{}@/\\#|:")
SUBJECT_KEYS = ("organisations", "protocols", "securityFirms", "chains")
NEVER_KEYS = ("blocked", "officials", "show", "terms", "ambiguousNames")
# a tracker record's target type that is an individual, not an organisation (DefiLlama "Wallet", "Individual" ...)
PERSON_TARGET = re.compile(r"\b(?:wallets?|individuals?|persons?|people|users?|whales?|traders?|investors?|eoa)\b",
                           re.IGNORECASE)
# a record name with a handle's or an ENS name's shape (one token that starts lowercase or holds a digit, an underscore
# or a dot: "sablewick", "sablewick.eth", "qv_2"; an inner capital alone is not one: "CyberConnect", "PancakeSwap")
_HANDLE_SHAPE = re.compile(r"^[a-z]|[\d_.]")
_OWNS = r"['’]s\s+(?:(?:crypto|hot|cold|personal|ledger|metamask|phantom|trading|main)\s+)?(?:wallets?|accounts?|funds|savings|life savings|portfolio|keys|seed phrase)\b"
ORG_WORDS = ("protocol", "finance", "exchange", "network", "labs", "lab", "bridge", "dao", "swap", "dex", "defi",
             "perps", "lend", "lending", "chain", "capital", "markets", "market", "fund", "vault", "vaults", "pool",
             "pools", "v1", "v2", "v3", "v4")
# decision D6: the only basis of a published name, a structured organisation record (closed value)
BASES = ("structuredRecord",)
BASIS = BASES[0]

# D6(a), as data. The trackers whose records can back a name, by sources.json id, each with the closed list of its own
# target-category values that are organisations (taken from the tracker's real values, verified on the cached feed of
# 2026-11-28: DefiLlama hacks "targetType"). Left out on purpose: "Wallet" (an individual's wallet as often as a wallet
# company), "Token" (a token can be one person's), an empty or unknown value (default-deny). SlowMist Hacked is not on
# the list: its records carry a name and an attack method, no organisation category, and they can list an individual.
ORGANISATION_TRACKERS = {
    "defillama-hacks": ("DeFi Protocol", "CEX", "Chain", "Liquidity Pool", "NFTfi", "Prediction Market",
                        "Gambling Platform", "Crypto Card", "Web Infrastructure", "Foundation", "Mining Infrastructure"),
}
# a tracker record names a product with a trailing type word ("Binance CEX", "Chainflip AMM", "Biswap V3"): the record's
# own name vets to an entry when it IS the entry, or the entry followed by these words only (closed list)
RECORD_NAME_SUFFIXES = ("cex", "dex", "amm", "perps", "perp", "protocol", "exchange", "finance", "network", "labs", "dao",
                        "swap", "bridge", "lend", "lending", "markets", "market", "chain", "v1", "v2", "v3", "v4")
# the parsers' title of a tracker record ("DefiLlama hacks: <record name> (<date>)", parsers.py), and the target type in
# the head of its excerpt ("... · target: <type> · ...") for a full file written before sources carried recordCategory
RECORD_TITLE = re.compile(r"^(?:DefiLlama hacks|SlowMist Hacked): (.*) \(\d{4}-\d{2}-\d{2}\)$")
TARGET_IN_EXCERPT = re.compile(r"(?:^|·)\s*target: ([^·]+)")
CHAINS_IN_EXCERPT = re.compile(r"(?:^|·)\s*chains: ([^·]+?)\s*(?:·|$)")

_INDEX = {}
_SAID = re.compile(r"\b(?:said|says|told|tells|wrote|tweeted|posted)\b")


def shape_ok(raw):
    """Rule 0: no forbidden character, and the name is its own canonical form up to case and spacing."""
    if not isinstance(raw, str) or not raw.strip():
        return False
    if any(ch in raw for ch in FORBIDDEN_CHARS):
        return False
    return norm_name(raw) == " ".join(raw.lower().split())


def _allowlist(allowlist=None):
    if allowlist is not None:
        return allowlist if isinstance(allowlist, dict) else {}
    if classify.allowlist_problem():
        return {}
    return classify._load_allowlist()


def _index(allowlist=None):
    """(norm name -> canonical spelling, norm names that never vet, the canonical strings) for an allowlist."""
    data = _allowlist(allowlist)
    key = id(data)
    if key in _INDEX and _INDEX[key][0] is data:
        return _INDEX[key][1]
    canonical, never = {}, set()
    for name in NEVER_KEYS:
        for entry in data.get(name) or ():
            if isinstance(entry, str):
                never.add(norm_name(entry))
    for name in SUBJECT_KEYS:
        for entry in data.get(name) or ():
            if isinstance(entry, str) and entry.strip():
                canonical.setdefault(norm_name(entry), entry)
    entries = set(canonical.values())
    for group in data.get("aliases") or ():
        if not isinstance(group, list):
            continue
        members = [m for m in group if isinstance(m, str) and m.strip()]
        # an alias names the group's own allowlist entry (of the four keys); the canonical string is that entry
        head = next((canonical[norm_name(m)] for m in members if norm_name(m) in canonical), None)
        if head is None:
            continue
        for member in members:
            canonical.setdefault(norm_name(member), head)
    for name in never:
        canonical.pop(name, None)
    built = (canonical, frozenset(never), frozenset(e for e in entries if norm_name(e) not in never))
    _INDEX[key] = (data, built)
    return built


def _parts(raw):
    """["A"] or the parts of "A and B" / "A, B and C"."""
    if " and " not in raw:
        return [raw]
    head, last = raw.rsplit(" and ", 1)
    return [p for p in head.split(", ")] + [last]


def _join(parts):
    return parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + " and " + parts[-1]


def vet_name(raw, allowlist=None):
    """Rule 0 and rule 1: the canonical allowlist spelling, or None."""
    if not isinstance(raw, str) or not raw.strip() or any(ch in raw for ch in FORBIDDEN_CHARS):
        return None
    canonical, _never, _entries = _index(allowlist)
    if shape_ok(raw) and norm_name(raw) in canonical:
        return canonical[norm_name(raw)]
    parts = _parts(raw)
    if len(parts) < 2:
        return None
    found = []
    for part in parts:
        if not shape_ok(part) or norm_name(part) not in canonical:
            return None
        found.append(canonical[norm_name(part)])
    return _join(found)


# ---------------------------------------------------------------- decision D6: the structured organisation record

def record_entry(name, allowlist=None):
    """The allowlist entry a tracker record's OWN name vets to: the name itself, or the name without trailing
    RECORD_NAME_SUFFIXES words ("Chainflip AMM" -> "Chainflip"); vet_name applies rule 0 to each. None otherwise."""
    if not isinstance(name, str):
        return None
    words = name.split()
    while words:
        found = vet_name(" ".join(words), allowlist)
        if found:
            return found
        if len(words) < 2 or words[-1].lower() not in RECORD_NAME_SUFFIXES:
            return None
        words.pop()
    return None


def record_of(x):
    """{tracker, name, category, chains} of a tracker record, read the same way from a run's member (kind
    "structured": its source id, its record's own name, targetType and chain list) and from a stored source entry of a
    full file (its id, the name in its parser title, its recordCategory and recordChains; a file written before those
    fields: the "target:" and "chains:" fields of its excerpt's head, which the parser builds from the same record
    fields). None for anything that is not a structured record. Only the tracker's own fields are read, never an
    article."""
    if isinstance(x, dict):
        if x.get("kind") != "structured":
            return None
        tracker, title = x.get("id"), x.get("title")
        excerpt = str(x.get("excerpt") or "")
        if "recordCategory" in x:
            category = x.get("recordCategory")
        else:
            match = TARGET_IN_EXCERPT.search(excerpt)
            category = match.group(1).strip() if match else None
        if "recordChains" in x:
            chains = x.get("recordChains")
        else:
            match = CHAINS_IN_EXCERPT.search(excerpt)
            chains = match.group(1).split(", ") if match else []
    else:
        if getattr(x, "kind", None) != "structured":
            return None
        record = getattr(x, "record", None) or {}
        tracker, title, category = getattr(x, "sid", None), getattr(x, "title", None), record.get("targetType")
        chains = record.get("chains")
        if isinstance(record.get("name"), str):
            return {"tracker": tracker, "name": record["name"].strip() or None,
                    "category": category.strip() if isinstance(category, str) else None, "chains": _chains(chains)}
    match = RECORD_TITLE.match(str(title or ""))
    return {"tracker": tracker, "name": match.group(1).strip() if match else None,
            "category": category.strip() if isinstance(category, str) else None, "chains": _chains(chains)}


def _chains(value):
    return [classify.normalize_chain(c.strip()) for c in value if isinstance(c, str) and c.strip()] \
        if isinstance(value, list) else []


def record_chains(recs):
    """The chains the row's records of a tracker on ORGANISATION_TRACKERS list in their OWN chain field (the public
    row's chains, P1: a chain an article names is never published). The record's category is not needed here: a
    chain field names a network, never a victim."""
    out = []
    for r in recs or ():
        if r.get("tracker") in ORGANISATION_TRACKERS:
            out += [c for c in r.get("chains") or () if c not in out]
    return out


def records(row=None, members=()):
    """The tracker records of a row: its stored source entries and, in a run, its members."""
    found = [record_of(s) for s in ((row or {}).get("sources") or ()) if isinstance(s, dict)]
    found += [record_of(m) for m in members or ()]
    return [r for r in found if r]


def organisation_entries(recs, allowlist=None):
    """The allowlist entries that D6(a) backs: each record of a tracker on ORGANISATION_TRACKERS whose own category is
    on that tracker's closed list, by the entry its own name vets to (default-deny: an empty or unknown category, an
    unlisted tracker, a name that does not vet give nothing)."""
    out = set()
    for r in recs or ():
        categories = ORGANISATION_TRACKERS.get(r.get("tracker"))
        if not categories or r.get("category") not in categories:
            continue
        entry = record_entry(r.get("name"), allowlist)
        if entry:
            out.add(entry)
    return out


def record_vetted(raw, recs, allowlist=None):
    """Decision D6(a): the canonical allowlist spelling of raw when a structured organisation record backs it (for
    "A and B", every part), else None. The name published is the entry the record vets to; a name the text gives
    (a headline's "B" beside a record of "A") is never backed by A's record."""
    canonical = vet_name(raw, allowlist)
    if not canonical:
        return None
    backed = organisation_entries(recs, allowlist)
    if canonical in backed or all(p in backed for p in _parts(canonical)):
        return canonical
    return None


def stored_texts(row):
    """Every stored text of a row's source entries, one by one (member_texts read from a full file)."""
    return [s.get(k) for s in (row or {}).get("sources") or () if isinstance(s, dict)
            for k in ("title", "excerpt", "lead", "quote", "qualifier") if isinstance(s.get(k), str)]


def public_subject(row, members=(), allowlist=None):
    """Decision D6, the ONE rule for a row's public name: (a) record_vetted, and (b) the D1 tie on no member (the
    members' texts in a run, the stored texts of a full file). The canonical string, or None. Person risk names
    nothing."""
    if row.get("personRisk"):
        return None
    raw = row.get("protocol")
    if not raw or raw == "Unknown subject":
        return None
    canonical = record_vetted(raw, records(row, members), allowlist)
    if not canonical:
        return None
    texts = stored_texts(row) + [t for m in members or () for t in member_texts(m)]
    if tied_person_signal(texts, raw, allowlist):
        return None
    return canonical


def is_allowlist_string(subject, allowlist=None):
    """The validator's side of rule 1 (no record data): the string EQUALS an allowlist entry of the four keys, or a
    join of such entries. An entry holding a rule 0 character never passes (parity with the daily subjectOk)."""
    if not isinstance(subject, str) or not subject or any(ch in subject for ch in FORBIDDEN_CHARS):
        return False
    _canonical, _never, entries = _index(allowlist)
    if subject in entries:
        return True
    parts = _parts(subject)
    return len(parts) >= 2 and all(p in entries for p in parts)


def person_shaped(name, title=""):
    """classify.subject_person_risk with these organisation words: "<word> <org word>" is tested on its first word,
    any other name as a whole."""
    if not isinstance(name, str) or not name.strip():
        return False
    words = name.split()
    if len(words) == 2 and words[-1].lower() in ORG_WORDS:
        return classify.subject_person_risk(words[0], "news", title or "")
    return classify.subject_person_risk(name.strip(), "news", title or "")


def person_shaped_record(m):
    """A tracker record (structured member) whose own name has a person's shape ("Talvo Brenning": two plain
    capitalised words, a given name ...) although the parser did not withhold it. Its row is a person row: the public
    copy omits it (counted as personRecord), since its record ref would resolve online to the name (repair round 2)."""
    if getattr(m, "kind", None) != "structured":
        return False
    name = (getattr(m, "record", None) or {}).get("name")
    return person_shaped(name)


def handle_shaped(name):
    """A one-token record name with a handle's or an ENS name's shape: "sablewick", "sablewick.eth", "qv_2"."""
    return isinstance(name, str) and len(name.split()) == 1 and bool(_HANDLE_SHAPE.search(name.strip()))


def record_name(m):
    """The name a tracker record (structured member) gives its target, or None (a person's record has none)."""
    if getattr(m, "kind", None) != "structured":
        return None
    record = getattr(m, "record", None) or {}
    name = record.get("name") or record.get("target")
    return name.strip() if isinstance(name, str) and name.strip() else None


def record_person_signal(m, allowlist=None):
    """Does a tracker record say its target is an individual (repair round 3, P4)? Its target type is an individual's
    (Wallet, Individual, a user, a whale ...), its name has a handle's or an ENS name's shape, or its own text says
    "<its name>'s wallet". An individual's target type marks the row WHATEVER the name (repair round 5: a person or a
    nickname can share a short allowlist word such as "Sky" or "Drift"); only the handle shape and the "<name>'s
    wallet" text are not tested on a name the allowlist vets (an entry may start lowercase, an exchange has wallets)."""
    if getattr(m, "kind", None) != "structured":
        return False
    target = (getattr(m, "record", None) or {}).get("targetType")
    if isinstance(target, str) and PERSON_TARGET.search(target):
        return True
    name = record_name(m)
    if name and vet_name(name, allowlist):
        return False
    if not name:
        return False
    if handle_shaped(name):
        return True
    return bool(re.search(re.escape(name) + _OWNS, _member_text(m), re.IGNORECASE))


def person_row_member(m, allowlist=None):
    """A member that makes its row a person row in the public copy, whatever the row's subject: a person's tracker
    record (withheld by the parser, person-shaped, or a record_person_signal), or a tracker record whose own text the
    redaction marked "[named person]" (repair round 4: a person's loss recorded under an organisation's name; the
    redaction found the person, so its record ref would lead to the name)."""
    structured = getattr(m, "kind", None) == "structured"
    return bool((structured and (getattr(m, "item", None) or {}).get("withheldNames"))
                or (structured and parsers.PERSON_TEXT in _member_text(m))
                or person_shaped_record(m) or record_person_signal(m, allowlist))


def _member_text(m):
    """Every text a member carries (its own title, lead and excerpt, and its item's)."""
    item = getattr(m, "item", None) or {}
    parts = (getattr(m, "title", None), getattr(m, "lead", None), getattr(m, "excerpt", None),
             item.get("title"), item.get("lead"), item.get("excerpt"), item.get("description"))
    return " ".join(p for p in parts if isinstance(p, str))


def text_speaks_of_person(text, subject, title=""):
    """Does a text (or a title) say the subject may be a person? A "[named person]" mark, a person word or pronoun
    (classify._speaks_of_person), a one-token subject that speaks ("Kelvane said ..."), or the person shape of the
    subject in the title (person_shaped)."""
    text = text or ""
    if parsers.PERSON_TEXT in text or classify._speaks_of_person(text):
        return True
    if subject and len(subject.split()) == 1 and _SAID.search(text) and re.search(
            r"(?<![\w-])" + re.escape(subject) + r"\s+(?:said|says|told|tells|wrote|tweeted|posted)\b", text):
        return True
    return bool(subject and person_shaped(subject, title or ""))


# decision D1 (repair round 6): a person signal TIED TO an allowlisted subject. The allowlist vets organisations, but a
# person or a nickname can share a short entry ("Drift", "Sherlock"); a generic person word elsewhere in an
# organisation's coverage (an executive quoted, a user who lost his funds ON the exchange) is not tied to it.
# Repair round 8: D1's forms are read in their ordinary variants (a word or three between the subject and the verb, an
# appositive with any short modifier, first-person quotes, any brand before "account"), still only TIED to the subject.
_PERSON_WORD = (r"(?:traders?|investors?|users?|developers?|devs?|founders?|co-founders?|influencers?|holders?|victims?|"
                r"whales?|collectors?|streamers?|youtubers?|podcasters?|artists?|musicians?|rappers?|celebrit(?:y|ies)|"
                r"entrepreneurs?|enthusiasts?|man|woman|men|women|persons?|individuals?|residents?|retirees?|"
                r"pensioners?|students?|grandmother|grandfather|widow|widower|fathers?|mothers?|parents?|dads?|moms?|"
                r"mums?|husband|wife|sons?|daughters?|brothers?|sisters?)")
_FAMILY_WORD = r"(?:fathers?|mothers?|parents?|dads?|moms?|mums?)"
_PRONOUN = re.compile(r"\b(?:he|she|his|her|him|himself|herself)\b", re.IGNORECASE)
# the speech form also counts the first person of a quote the subject is said to have made ('"I lost my savings,"
# <subject> said'); "I" only as a capital letter (case-sensitive), so a stray "i" is not read as one
_SPEECH_PRONOUN = re.compile(r"(?i:\b(?:he|she|his|her|him|himself|herself|my|me|mine|myself)\b)|\bI\b")
# an organisation's own people named between the subject and the pronoun: the pronoun is theirs ("<exchange> said its
# CEO told the board he ..."). Repair round 7: ONLY these roles untie. An attacker, a scammer, a victim or a user does
# not: "<subject> said the attacker drained his wallet" is D1's own "<subject> said ... his" form. Repair round 8: staff
# and employees untie only as the organisation's own ("its staff"): "<subject> told support staff he lost" is tied.
_OTHER_PERSON = re.compile(
    r"\b(?:ceo|cto|cfo|coo|chief|executives?|founders?|co-founders?|spokesperson|spokesman|spokeswoman|president|"
    r"director|head|officer)\b|\b(?:its|their)\s+(?:\w+\s+)?(?:staff|employees?|engineers?)\b",
    re.IGNORECASE)
# words between the subject and its verb that make another person the speaker or the loser ("a <subject> user said
# he", "<subject> CEO <name> said he", "<subject>'s founder lost his"): such a gap unties
_GAP_OTHER = re.compile(
    r"['’]s?\b|\b" + _PERSON_WORD + r"\b|\b(?:ceo|cto|cfo|coo|chief|executives?|spokesperson|spokesman|spokeswoman|"
    r"president|director|head|officer|staff|employees?|engineers?|team|customers?|clients?|followers?|members?|"
    r"attackers?|hackers?|exploiters?|scammers?|thie(?:f|ves)|police|officials?|authorities|investigators?|analysts?|"
    r"researchers?|lawyers?|attorneys?|prosecutors?|regulators?|people|someone|community)\b", re.IGNORECASE)
_GAP = (r"((?:\s*\([^()]{1,80}\)|\s*,[^,.;!?()\"“”]{1,80},)?(?:\s+[\w’'-]+){0,3}?)\s+")    # "(...)" or ", ... ," then <= 3 words
# a naming cue before the subject: "<someone>, known as <subject>, said ..." names a person by the entry
_NAMED_AS = (r"(?<!formerly\s)(?<!previously\s)\b(?:known\s+as|aka|a\.k\.a\.?|alias|nicknamed|dubbed|goes\s+by|"
             r"going\s+by|username|user\s+name|handle|pseudonym)\s+[\"“'‘]?")
# "<subject>'s" + a thing a person owns: up to three closed-list words ("personal crypto trading account") or one
# capitalised brand before an account or a wallet ("<subject>'s Coinbase account"); an organisation's own wallets (hot,
# cold, treasury ...) are not on the list and are never the brand
_OWN_MOD = (r"(?:own|private|personal|crypto|bitcoin|ledger|metamask|phantom|trading|main|x|twitter|telegram|discord|"
            r"instagram|youtube|tiktok|social|media|bank|brokerage|retirement|savings|life|family|old)")
_ORG_BRAND = r"(?:web3|treasury|hot|cold|exchange|corporate|funding|spot|futures|earn|margin|business|institutional|vip|custody|reserve|official|multisig|safe)"
_OWNED = (r"(?:wallets?|accounts?|funds|savings|portfolio|keys?|seed phrase|recovery phrase|ledger|trezor|metamask|"
          r"phone|laptop|computer|sim card|2fa codes?|wife|husband|girlfriend|boyfriend|sons?|daughters?|children|kids|"
          r"parents|mother|father|mom|dad|brother|sister|family(?!\s+of))\b")
_OWNS_TIED = (r"['’]s\s+(?:(?:" + _OWN_MOD + r"\s+){0,3}"
              r"|(?!" + _ORG_BRAND + r"\b)(?-i:[A-Z][\w.-]*)\s+(?=(?i:accounts?|wallets?)\b))" + _OWNED)
# an appositive opened by ',', '(' or a dash after the subject, whose head is a person word: up to four words of any
# kind before it ("an early bitcoin investor", "a Texas-based trader", "crypto trader and influencer"), none of them a
# preposition or a clause word (so "the exchange with the most users" is not one); the person word closes the span or
# goes on with "and", "or", "who", "from", "based" ("trader and influencer"); a parent word may take "of" ("a father of
# two"). "<subject>, 34, a crypto trader" keeps its age.
_APPOS_SKIP = r"(?:by|with|for|of|to|in|on|at|from|among|about|like|including|such|as|than|via|per|whose|which|that|who|said|says|and|or)"
_APPOSITIVE = (r"\s*(?:,\s*\d{1,3}\s*)?(?:,|\(|\s*[-–—]{1,2})\s*"
               r"(?:(?!" + _APPOS_SKIP + r"\b)[\w’'.-]+\s+){0,4}"
               r"(?:" + _FAMILY_WORD + r"\s+of\b|" + _PERSON_WORD +
               r"(?=\s*(?:[,)\-–—.;:!?\"”]|$)|\s+(?:and|or|who|whose|from|based)\b))")
_SPEECH = (r"(?:said|says|told|tells|wrote|writes|tweeted|tweets|posted|posts|claimed|claims|confirmed|confirms|"
           r"admitted|admits|explained|explains|stated|states|reported|reports|added|adds)\b")
_LOSS = r"(?:lost|loses|losing)\b"


def _tied_in(text, name):
    s = r"(?<![\w-])" + re.escape(name) + r"(?![\w-])"
    flags = re.IGNORECASE
    if re.search(s + _APPOSITIVE, text, flags):
        return True                                              # "<subject>, a crypto trader", "<subject> (a trader)"
    if re.search(s + _OWNS_TIED, text, flags):
        return True                                              # "<subject>'s seed phrase", "<subject>'s Coinbase account"
    if re.search(_NAMED_AS + s, text, flags):
        return True                                              # "Quorrin Vexley, known as <subject>, said"
    if re.search(s + r"\s*,\s+whose\s+(?:[\w-]+\s+){0,2}?" + _OWNED, text, flags):
        return True                                              # "<subject>, whose seed phrase leaked"
    if re.search(s + r"\s+and\s+(?:his|her)\b", text, flags):
        return True                                              # "<subject> and his wife lost"
    if re.search(s + r"\s*,\s+who\b[^,.;!?]*" + _PRONOUN.pattern, text, flags):
        return True                                              # "<subject>, who lost his savings"
    for sentence in re.split(r"(?<=[.!?])\s+", text):
        for verb, pronouns in ((_SPEECH, _SPEECH_PRONOUN), (_LOSS, _PRONOUN)):
            for match in re.finditer(s + _GAP + verb, sentence, flags):
                if _GAP_OTHER.search(match.group(1)):
                    continue                                     # "a <subject> user said he", "<subject> CEO ... said"
                rest = sentence[match.end():]
                pronoun = pronouns.search(rest)
                if pronoun and not _OTHER_PERSON.search(rest[:pronoun.start()]):
                    return True                                  # "<subject> later said he lost", "<subject> has lost his"
                if verb is _SPEECH:
                    # the pronoun before the subject: "His wallet was drained, <subject> said.", '"I lost it," <subject> said'
                    before = [p for p in pronouns.finditer(sentence[:match.start()])]
                    if before and not _OTHER_PERSON.search(sentence[before[-1].end():match.start()]):
                        return True
    return False


def tied_person_signal(texts, raw, allowlist=None):
    """Decision D1: does any text tie a person signal to the subject itself? "<subject>, a/an <person noun>" (also
    "<subject>, 34, a ..." and "<subject> - a ..."), "<subject> said/told/wrote/posted/claimed/confirmed ..." in a
    sentence with he/she/his/her, "<subject>'s" + an owned thing (vet._OWNS without an organisation's hot or cold
    wallet, with up to two words such as "private" or "X" before it), "<subject> lost/loses ... his/her". Tested on the
    raw subject, its parts ("A and B") and its canonical spelling; only an organisation's own role (CEO, founder, staff
    ...) named between the subject and the pronoun unties it (repair round 7).
    The ONE helper behind person_row (members) and publish.stored_person_row (stored sources)."""
    if not isinstance(raw, str) or not raw.strip():
        return False
    names = {raw.strip(), *(p.strip() for p in _parts(raw.strip()))}
    canonical = vet_name(raw, allowlist)
    if canonical:
        names |= {canonical, *_parts(canonical)}
    names = {n for n in names if n}
    # a redaction placeholder may stand where the subject was ("[named person] told followers he lost ...", "[code]"
    # for an entry that starts lowercase): it is read as the subject too (repair round 7 in publish, here since round
    # 8 so the members, the stored rows and the news lane read the same texts)
    return any(_tied_in(t, n) or ((parsers.PERSON_TEXT in t or safety.CODE in t)
                                  and _tied_in(t.replace(parsers.PERSON_TEXT, n).replace(safety.CODE, n), n))
               for t in texts if isinstance(t, str) and t for n in names)


def member_texts(m):
    """A member's texts, one by one (so a title and an excerpt never make one sentence)."""
    item = getattr(m, "item", None) or {}
    return [p for p in (getattr(m, "title", None), getattr(m, "lead", None), getattr(m, "excerpt", None),
                        item.get("title"), item.get("lead"), item.get("excerpt"), item.get("description"))
            if isinstance(p, str)]


def subject_may_be_person(incident, members=(), allowlist=None):
    """The row's subject itself may be a person: no structured organisation record backs it (D6(a)), or a member ties
    a person signal to it (D1). Such a row loses every ref from seenRecordRefs, not only its person's records."""
    raw = incident.get("protocol")
    if not (raw and record_vetted(raw, records(incident, members), allowlist)):
        return True
    return any(tied_person_signal(member_texts(m), raw, allowlist) for m in members)


def member_speaks_of_person(m, subject):
    """Does a member of the incident say the subject may be a person (repair round 2, finding 1)? Its person-risk mark,
    a person's tracker record, or text_speaks_of_person on all its text and its title."""
    if getattr(m, "person_risk", None) or (getattr(m, "item", None) or {}).get("withheldNames"):
        return True
    return text_speaks_of_person(_member_text(m), subject, getattr(m, "title", None) or "")


def person_row(incident, members=(), allowlist=None):
    """Why the public copy must leave a row of the full file out (P4), or None: "personRisk" for the radar's person
    risk; "personRecord" when a member is a person's tracker record (person_row_member, any subject), when a member
    ties a person signal to an allowlisted subject (D1), or when no structured organisation record backs the subject
    (D6(a): an allowlisted name without one is an unvetted subject here) and a member speaks of a person (his, her,
    wife, trader ...). A missed signal then costs a name-free ref, never a name."""
    if incident.get("personRisk"):
        return "personRisk"
    members = list(members)
    if any(person_row_member(m, allowlist) for m in members):
        return "personRecord"
    raw = incident.get("protocol")
    if raw and vet_name(raw, allowlist):
        if any(tied_person_signal(member_texts(m), raw, allowlist) for m in members):
            return "personRecord"                                  # D1, kept as the second layer of D6
        if record_vetted(raw, records(incident, members), allowlist):
            # a record-backed organisation: generic person words in its coverage do not count
            return None
    subject = raw if raw and raw != "Unknown subject" else ""
    if any(member_speaks_of_person(m, subject) for m in members):
        return "personRecord"
    return None


def vet_incident(incident, allowlist=None, members=()):
    """{subjectVetted, subjectCanonical, subjectBasis} for an incident or a listed lead of the full file: decision
    D6(a) (record_vetted on its stored source entries and, in a run, its members). The run's ids and the full file's
    vetting use it; the public copy recomputes it from the stored row (public_subject), never trusting a stored value."""
    withheld = {"subjectVetted": False, "subjectCanonical": None, "subjectBasis": None}
    if incident.get("personRisk"):
        return withheld
    raw = incident.get("protocol")
    if not raw or raw == "Unknown subject":
        return withheld
    canonical = record_vetted(raw, records(incident, members), allowlist)
    if canonical:
        return {"subjectVetted": True, "subjectCanonical": canonical, "subjectBasis": BASIS}
    return withheld


def vet_actors(actors, person_risk=False, allowlist=None, recs=()):
    """(every actor is backed, their canonical strings): each actor needs a structured organisation record (D6(a),
    record_vetted on recs). Published only when every actor is backed. The news lane's stories carry no tracker
    record, so their actors are never public."""
    if person_risk or not actors:
        return False, []
    out = []
    for actor in actors:
        canonical = record_vetted(actor, recs, allowlist)
        if not canonical:
            return False, []
        out.append(canonical)
    return True, out


def allowlisted_actors(actors, allowlist=None):
    """Every actor is an allowlist entry (rule 1 alone): the D1 tie's test of a news story (never a public name)."""
    return bool(actors) and all(vet_name(a, allowlist) for a in actors)


def subject_ok(subject, basis, allowlist=None):
    """The validator's check of a published subject: an exact allowlist string, basis "structuredRecord" (D6)."""
    return basis == BASIS and is_allowlist_string(subject, allowlist)


# a neutral incident id of an earlier run that pipeline.public_incident_id keeps (no "-<n>" suffix: the run numbers them)
_NEUTRAL_INCIDENT = re.compile(r"^(?:\d{4}-\d{2}-\d{2}|undated)-w\d{8}-\d+$")
