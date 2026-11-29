"""When a name may be public (the public radar copy, spec section 3).

The result of vetting is a CANONICAL string: the allowlist entry's own spelling, or an incident-database record's name
as written. Only that string is ever published or slugged into an id; the raw subject a headline gave never is.

Rule 0 (shape gate, both rules): the raw name holds none of ( ) [ ] { } @ / \\ # | : and equals its own canonical form
under textutil.norm_name (case and spacing only). core_name is never used here: it strips parentheticals, so
"Zentrix (Quorrin Vexley)" would vet as "zentrix" and publish the raw string.
Rule 1 (allowlist): the news gate's allowlist keys organisations, protocols, securityFirms and chains, plus members of
an aliases group that holds one of those. "A and B" / "A, B and C" vet only when every part vets. A missing or
unreadable allowlist vets nothing (fail closed).
Rule 2 (DefiLlama record, security incidents only): a structured member of defillama-hacks with a listed protocol id,
a positive target type, the incident's own name, one token or "<word> <org word>", no person signal in the name and
no person word in the record's text, and (f) no member of the incident at all (another DefiLlama or SlowMist record, a
news item) speaks of a person (text_speaks_of_person), nor is a person's tracker record or has person risk.
Personal risk always wins: a personRisk row never vets. A name on a never-vet list (blocked, officials, show, terms,
ambiguousNames) never vets by EITHER rule: rule 2 checks the whole name and its first token against those lists, and
every token against the person lists (blocked, officials). Without a readable allowlist rule 2 vets nothing either.
"""

import re

from . import classify, parsers, safety
from .textutil import norm_name

FORBIDDEN_CHARS = tuple("()[]{}@/\\#|:")
SUBJECT_KEYS = ("organisations", "protocols", "securityFirms", "chains")
NEVER_KEYS = ("blocked", "officials", "show", "terms", "ambiguousNames")
POSITIVE_TARGET_TYPES = ("DeFi Protocol", "CEX", "Chain", "Liquidity Pool", "NFTfi", "Prediction Market",
                         "Gambling Platform")
ORG_WORDS = ("protocol", "finance", "exchange", "network", "labs", "lab", "bridge", "dao", "swap", "dex", "defi",
             "perps", "lend", "lending", "chain", "capital", "markets", "market", "fund", "vault", "vaults", "pool",
             "pools", "v1", "v2", "v3", "v4")
BASES = ("allowlist", "record")
RECORD_SOURCE = "defillama-hacks"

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


def is_allowlist_string(subject, allowlist=None):
    """The validator's side of rule 1 (no record data): the string EQUALS an allowlist entry of the four keys, or a
    join of such entries."""
    if not isinstance(subject, str) or not subject:
        return False
    _canonical, _never, entries = _index(allowlist)
    if subject in entries:
        return True
    parts = _parts(subject)
    return len(parts) >= 2 and all(p in entries for p in parts)


PERSON_KEYS = ("blocked", "officials")


def _never_hit(name, allowlist=None):
    """True when the name may not vet by its never-vet lists: the whole name or its first token is on blocked,
    officials, show, terms or ambiguousNames, or any token (other than an organisation word) is a token of a blocked or
    official entry. True as well when there is no readable allowlist (fail closed)."""
    data = _allowlist(allowlist)
    if not data:
        return True
    _canonical, never, _entries = _index(allowlist)
    person_tokens = {t for key in PERSON_KEYS for entry in data.get(key) or () if isinstance(entry, str)
                     for t in norm_name(entry).split() if t not in ORG_WORDS}
    tokens = norm_name(name).split()
    if not tokens:
        return True
    if norm_name(name) in never or tokens[0] in never:
        return True
    return any(t in person_tokens for t in tokens)


def name_shape_ok(name, allowlist=None):
    """Rule 2 (c) and (d), the parts the validator can check without the record: one token or "<word> <org word>",
    no person signal, not on a never-vet list."""
    if not shape_ok(name):
        return False
    tokens = norm_name(name).split()
    if not (len(tokens) == 1 or (len(tokens) == 2 and tokens[-1] in ORG_WORDS)):
        return False
    if _never_hit(name, allowlist):
        return False
    if parsers.person_record(name):
        return False
    words = name.split()
    if any(safety.fold(w) in safety.FIRST_NAMES or w.lower() in safety.AI_PERSON_NAMES for w in words):
        return False
    # "<word> <org word>": the organisation word answers the two-plain-words test of subject_person_risk, so the
    # person test runs on the first word (a given name or an AI name a person can have is caught above)
    return not classify.subject_person_risk(name if len(tokens) == 1 else words[0], "news")


def record_vets(name, record, text, subject, allowlist=None):
    """Rule 2 for one DefiLlama record: (a) listed protocol id and a positive target type, (b) rule 0 and the
    incident's own name, (c) and (d) name_shape_ok, (e) no person word in the record's text."""
    record = record or {}
    if not (record.get("defillamaId") or record.get("parentProtocolId")):
        return False
    if record.get("targetType") not in POSITIVE_TARGET_TYPES:
        return False
    if not isinstance(name, str) or not shape_ok(name) or norm_name(name) != norm_name(subject or ""):
        return False
    if not name_shape_ok(name, allowlist):
        return False
    return not classify._speaks_of_person(text or "")


def person_shaped(name, title=""):
    """classify.subject_person_risk with rule 2's organisation words: "<word> <org word>" is tested on its first
    word (as name_shape_ok does), any other name as a whole."""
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


def person_row_member(m):
    """A member that makes its row a person row in the public copy: a person's tracker record, withheld by the parser
    or person-shaped."""
    return bool((getattr(m, "kind", None) == "structured" and (getattr(m, "item", None) or {}).get("withheldNames"))
                or person_shaped_record(m))


def _record_member(m):
    return (getattr(m, "kind", None) == "structured" and getattr(m, "sid", None) == RECORD_SOURCE
            and not (getattr(m, "item", None) or {}).get("withheldNames"))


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


def member_speaks_of_person(m, subject):
    """Does a member of the incident say the subject may be a person (rule 2 (f), repair round 2, finding 1)? Its
    person-risk mark, a person's tracker record, or text_speaks_of_person on all its text and its title."""
    if getattr(m, "person_risk", None) or (getattr(m, "item", None) or {}).get("withheldNames"):
        return True
    return text_speaks_of_person(_member_text(m), subject, getattr(m, "title", None) or "")


def vet_incident(incident, members=(), allowlist=None):
    """{subjectVetted, subjectCanonical, subjectBasis} for an incident or a listed lead of the full file.

    Rule 2 also needs (f): no member of the incident (another DefiLlama record, a SlowMist record, a news item) speaks
    of a person; the vetting record's own text is not enough ("a record named after a person on two trackers")."""
    withheld = {"subjectVetted": False, "subjectCanonical": None, "subjectBasis": None}
    if incident.get("personRisk"):
        return withheld
    raw = incident.get("protocol")
    if not raw or raw == "Unknown subject":
        return withheld
    canonical = vet_name(raw, allowlist)
    if canonical:
        return {"subjectVetted": True, "subjectCanonical": canonical, "subjectBasis": "allowlist"}
    if incident.get("lane") == "ai":
        return withheld   # rule 2 is for the crypto security incidents a DefiLlama record seeds
    members = list(members)
    if any(member_speaks_of_person(m, raw) for m in members):
        return withheld
    for m in members:
        if not _record_member(m):
            continue
        record = m.record or {}
        item = m.item or {}
        text = f"{item.get('lead') or ''} {item.get('excerpt') or ''}"
        if record_vets(record.get("name"), record, text, raw, allowlist):
            return {"subjectVetted": True, "subjectCanonical": record.get("name"), "subjectBasis": "record"}
    return withheld


def legacy_vet(incident, allowlist=None):
    """A full file written before vetting (no subjectVetted): rules 0 and 1 only."""
    if "subjectVetted" in incident:
        return {k: incident.get(k) for k in ("subjectVetted", "subjectCanonical", "subjectBasis")}
    return vet_incident({k: v for k, v in incident.items() if k != "lane"} | {"lane": "ai"}, (), allowlist)


def vet_actors(actors, person_risk=False, allowlist=None):
    """(every actor vets, their canonical strings). Published only when every actor vets."""
    if person_risk or not actors:
        return False, []
    out = []
    for actor in actors:
        canonical = vet_name(actor, allowlist)
        if not canonical:
            return False, []
        out.append(canonical)
    return True, out


def subject_ok(subject, basis, allowlist=None):
    """The validator's check of a published subject (no record data: rule 2 (a) and (e) hold only at write time)."""
    if basis == "allowlist":
        return is_allowlist_string(subject, allowlist)
    if basis == "record":
        return name_shape_ok(subject, allowlist)
    return False


_NEUTRAL_INCIDENT = re.compile(r"^(?:\d{4}-\d{2}-\d{2}|undated)-w\d{8}-\d+$")
