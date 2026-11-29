"""Previous radar runs: novelty, newly surfaced records, and correction candidates."""

import datetime as dt
import os

from . import classify, safety, strictjson
from .cluster import (
    ROUNDUP_RE, Carried, _org_name_ok, aliases_for, article_ref, duplicate_refs, entry_keys, keys_known, lanes_compatible,
    names_match, record_ref, ref_ambiguous, ref_identity, ref_in, ref_seen, refs_equal, statement_by, url_key,
)


PUBLIC_SCHEMA = "zoora-security/radar-public@1"
# what a correction line is about (the prefix of each change string): the public copy keeps the kinds only
CHANGE_KINDS = ("status", "type", "figure-new", "figure-changed")
PUBLIC_STATUS_NOTE = "status compared on public history"


def omitted_person_rows(doc):
    """How many rows a public copy left out as about a person (counts.publicOmitted personRisk + personRecord; a held
    item, personHeld, was never a row of any history)."""
    if not is_public(doc):
        return 0
    omitted = (doc.get("counts") or {}).get("publicOmitted") or {}
    return sum(v for k, v in omitted.items() if k in ("personRisk", "personRecord") and isinstance(v, int))


def history_dirs(directories):
    """A list of directories from None, one path or a list (spec 4.1: --history-dir is repeatable)."""
    if not directories:
        return []
    if isinstance(directories, (str, bytes, os.PathLike)):
        return [directories]
    return [d for d in directories if d]


def is_public(doc):
    return isinstance(doc, dict) and str(doc.get("schema") or "").startswith(PUBLIC_SCHEMA)


def history_docs(directories, run_date, days=14):
    """[(day, file name, doc)] of the eligible radar files of the `days` before run_date (never an offline output),
    newest first. Per date the first directory with a readable eligible FULL file wins, else the first public one, so a
    machine with the full files reads them and a fresh clone reads the public copy."""
    dirs = history_dirs(directories)
    out = []
    for back in range(1, days + 1):
        day = run_date - dt.timedelta(days=back)
        found = []
        for directory in dirs:
            if not os.path.isdir(directory):
                continue
            path = os.path.join(directory, f"{day.isoformat()}.json")
            try:
                # D10: strict, so a public copy never feeds history from a value its committed bytes hide behind a
                # repeated key (a file that is not strict JSON is skipped, as an unreadable one is)
                doc = strictjson.load_file(path)
            except (OSError, ValueError):
                continue
            if not isinstance(doc, dict) or (doc.get("mode") != "live" and not doc.get("historyEligible")):
                continue
            found.append((is_public(doc), len(found), os.path.basename(path), doc))
        if found:
            _public, _order, name, doc = min(found, key=lambda f: (f[0], f[1]))
            out.append((day, name, doc))
    return out


def loss_key(entry):
    """The identity of a figure across runs: who states it and in which article or record (a record without its
    amount, so a changed figure of one record reads as a change, not as a new record)."""
    return ref_identity(article_ref(entry)) or url_key(entry)


def loss_keys(entry):
    """Every key a figure's article is known by: its ref without the amount and its link key."""
    return {k for k in (ref_identity(article_ref(entry)), url_key(entry)) if k}


def _with_refs(inc):
    """The incident's sources and losses, each with its ref (an older full file has none: computed from its fields; a
    loss takes the ref of the source entry with its link, with its own amount for a record)."""
    # an older full file's record entry has no amount: its own loss entry (same link) gives it, so the ref states
    # the amount ("$na" never makes two incidents one: cluster.refs_equal)
    loss_by_key = {}
    for e in inc.get("reportedLosses", []):
        if isinstance(e, dict) and url_key(e) and isinstance(e.get("amountUsd"), (int, float)):
            loss_by_key.setdefault(url_key(e), e["amountUsd"])
    sources = []
    for s in inc.get("sources", []):
        if not isinstance(s, dict):
            continue
        ref = article_ref(s)
        if ref and ref.endswith("$na") and not s.get("ref") and s.get("kind") == "structured" \
                and loss_by_key.get(url_key(s)) is not None:
            ref = record_ref(s.get("id"), s.get("eventDate"), loss_by_key[url_key(s)]) or ref
        s = dict(s, ref=ref) if ref and s.get("ref") != ref else s
        if url_key(s) or s.get("ref"):
            sources.append(s)
    by_key = {url_key(s): s for s in sources if url_key(s)}
    losses = []
    for e in inc.get("reportedLosses", []):
        if not isinstance(e, dict):
            continue
        if not e.get("ref"):
            src = by_key.get(url_key(e))
            if src is not None and src.get("kind") == "structured":
                ref = record_ref(src.get("id"), src.get("eventDate"), e.get("amountUsd"))
            else:
                ref = src.get("ref") if src is not None else None
            if ref:
                e = dict(e, ref=ref)
        if url_key(e) or e.get("ref"):
            losses.append(e)
    return sources, losses


def load_history(directories, run_date, days=14):
    """Earlier live radar runs (full files, or the public copy where only it exists): incidents with their name-free
    refs, and the records already seen. directories: one path or a list."""
    history = {"files": [], "incidents": [], "seenKeys": set(), "seenRefs": set(), "ambiguousRefs": set(),
               "omittedPersonRows": 0}
    for day, name, doc in history_docs(directories, run_date, days):
        public = is_public(doc)
        history["files"].append(name)
        history["omittedPersonRows"] += omitted_person_rows(doc)
        # a ref on more than one source entry of the file (two rows, or one outlet's two items of one second) is
        # ambiguous: never used to match, carry or correct (repair round 3)
        history["ambiguousRefs"] |= duplicate_refs(
            article_ref(s) for group in ("top", "alsoSeen") for inc in doc.get(group, []) if isinstance(inc, dict)
            for s in _with_refs(inc)[0])
        history["seenKeys"].update(k for k in doc.get("seenRecordKeys", []) if isinstance(k, str))
        history["seenRefs"].update(k for k in doc.get("seenRecordRefs", []) if isinstance(k, str))
        for group, top in (("top", True), ("alsoSeen", False)):
            for inc in doc.get(group, []):
                if not isinstance(inc, dict):
                    continue
                protocol = inc.get("subject") if public else inc.get("protocol")
                sources, losses = _with_refs(inc)
                history["incidents"].append({
                    "radarDate": day.isoformat(),
                    "top": top,
                    "public": public,
                    "id": inc.get("id"),
                    "protocol": protocol,
                    # "Unknown subject" is no name: two such incidents never match by it (repair round 3)
                    "aliases": aliases_for(protocol or "") if protocol != "Unknown subject" else set(),
                    # radar files from before the AI lane carry no lane: they held crypto incidents only
                    "lane": inc.get("lane") or "crypto",
                    "dateUtc": inc.get("dateUtc"),
                    "firstSeenUtc": inc.get("firstSeenUtc"),
                    "status": inc.get("status"),
                    "type": inc.get("type"),
                    "losses": {(e.get("by"), loss_key(e), round(float(e.get("amountUsd") or 0))) for e in losses},
                    # each figure with every key its article is known by (its ref and its link key)
                    "lossKeys": [(e.get("by"), frozenset(loss_keys(e)), round(float(e.get("amountUsd") or 0)))
                                 for e in losses],
                    # every key a source is known by across runs: its ref and, in a full file, its link key
                    "urls": {k for s in sources for k in entry_keys(s)},
                    "refs": {s["ref"] for s in sources if s.get("ref")},
                    "sources": sources,
                    "lossEntries": losses,
                    # the full file's own person-row mark: a row that continues it stays omitted (repair round 7)
                    "publicOmit": None if public else inc.get("publicOmit"),
                })
    return history


def _public_relay_drop(incident, previous):
    """Spec 4.2: the earlier entry came from a public file and today's status is lower only because carried entries
    that relayed an origin no longer vote (the public copy cannot tell their origins apart). No status change is
    reported; the full file notes it."""
    if not previous.get("public") or not (previous.get("status") == "confirmed" and incident["status"] == "developing"):
        return False
    if "walks the report back" in (incident.get("statusReason") or ""):
        return False
    if not any(s.get("carried") and s.get("textMissing") and s.get("vote") == "relays-origin"
               for s in incident.get("sources", [])):
        return False
    if PUBLIC_STATUS_NOTE not in incident.setdefault("notes", []):
        incident["notes"].append(PUBLIC_STATUS_NOTE)
    return True


def type_family(kind):
    """'ai' for an AI type, 'crypto' for a specific crypto mechanism, None for a type that fits either (a generic
    exploit, "other", or none)."""
    if kind in classify.AI_TYPES:
        return "ai"
    if kind in (None, "exploit", "other"):
        return None
    return "crypto"


def families_compatible(a, b):
    fa, fb = type_family(a), type_family(b)
    return fa is None or fb is None or fa == fb


def match_previous(incident, history):
    """Most recent previous radar entry for the same incident, or None. A crypto incident never continues an AI one or
    the reverse: the lanes must be compatible and the types of one family ("DeepSeek" the token rug pull is not
    "DeepSeek" the chatbot's data exposure)."""
    aliases = aliases_for(incident["protocol"]) if incident.get("protocol") != "Unknown subject" else set()
    when = incident.get("dateUtc") or incident.get("firstSeenUtc")
    if not when:
        return None
    date = dt.date.fromisoformat(when)
    # an ambiguous ref (cluster.ref_ambiguous) never matches: midnight, or on two items of today's run or two rows of a
    # history file
    ambiguous = history.get("ambiguousRefs", ())
    refs = {r for r in (article_ref(s) for s in incident.get("sources", [])) if r and not ref_ambiguous(r, ambiguous)}
    best = None
    for prev in history["incidents"]:
        try:
            prev_date = dt.date.fromisoformat(prev["dateUtc"] or prev.get("firstSeenUtc") or "")
        except (TypeError, ValueError):
            continue
        if abs((prev_date - date).days) > 3:
            continue
        # the same name, a shared article or record (ref), or, for an earlier entry whose name the public copy
        # withheld, the fallback key (spec 4.3). A shared ref counts only when nothing contradicts it: never when both
        # sides have names and the names differ (repair round 3)
        named = bool(prev["aliases"]) and names_match(aliases, prev["aliases"])
        contradicted = bool(aliases) and bool(prev["aliases"]) and not named
        shared = not contradicted and any(ref_in(ref, prev.get("refs", ())) for ref in refs)
        if not (named or shared or (not prev["aliases"] and fallback_match(incident, prev))):
            continue
        if not lanes_compatible(incident.get("lane"), prev.get("lane")) or not families_compatible(incident.get("type"), prev.get("type")):
            continue
        if best is None or (prev["radarDate"], prev["top"]) > (best["radarDate"], best["top"]):
            best = prev
    return best


def ambiguous_sharers(incident, history):
    """Decision D5: the earlier entries that share a ref with today's row only through an ambiguous ref (a midnight
    ref, or one on two items or rows). Used for wording and for a mark a person checks, never to match, carry or
    correct."""
    ambiguous = history.get("ambiguousRefs", ())
    refs = {r for r in (article_ref(s) for s in incident.get("sources", [])) if r and ref_ambiguous(r, ambiguous)}
    return [prev for prev in history["incidents"] if refs & set(prev.get("refs", ()))] if refs else []


def possibly_same(incident, sharers):
    """The id of the ONE earlier withheld entry (no name in the history) among the ambiguous sharers whose lane, type
    and date (the incident date, else the first coverage; within 1 day) agree with today's row, else None. Only a mark in the local full file for a person to
    check: never a match."""
    try:
        date = dt.date.fromisoformat((incident.get("dateUtc") or incident.get("firstSeenUtc") or "")[:10])
    except (TypeError, ValueError):
        return None
    ids = set()
    for prev in sharers:
        try:
            prev_date = dt.date.fromisoformat((prev.get("dateUtc") or prev.get("firstSeenUtc") or "")[:10])
        except (TypeError, ValueError):
            continue
        if (not prev["aliases"] and prev.get("id") and (prev.get("lane") or "crypto") == (incident.get("lane") or "crypto")
                and prev.get("type") == incident.get("type") and abs((prev_date - date).days) <= 1):
            ids.add(prev["id"])
    return ids.pop() if len(ids) == 1 else None


def _amounts(x):
    rows = x.get("reportedLosses")
    if rows is None:
        rows = x.get("lossEntries")
    found = [float(e.get("amountUsd") or 0) for e in rows or () if isinstance(e, dict)]
    if not found and x.get("losses"):
        found = [float(a) for _, _, a in x["losses"]]
    return [a for a in found if a > 0]


def fallback_match(a, b):
    """The name-free key of spec 4.3 for an incident whose name the public copy withheld and that shares no ref: the
    same lane, compatible type families, dateUtc within 1 day, and a reported loss within 5% on both sides (from any
    source). Used only when no ref matches and one side has no name."""
    if not lanes_compatible(a.get("lane"), b.get("lane")) or not families_compatible(a.get("type"), b.get("type")):
        return False
    try:
        da, db = dt.date.fromisoformat(a.get("dateUtc") or ""), dt.date.fromisoformat(b.get("dateUtc") or "")
    except (TypeError, ValueError):
        return False
    if abs((da - db).days) > 1:
        return False
    return any(abs(x - y) <= 0.05 * max(x, y) for x in _amounts(a) for y in _amounts(b))


def _withhold(entry, names, field="url"):
    """Withhold a link that spells one of today's person names: the outlet's address, a stable key and the reason."""
    url = entry.get(field)
    if not url or entry.get("urlRef") or not safety.url_names_person(url, names):
        return entry
    return dict(entry, **{field: safety.url_origin(url), "urlWithheld": "names a person", "urlRef": safety.url_ref(url)})


def rescrub(entry, people=None, known=frozenset()):
    """A stored source entry read under today's rules: its title, excerpt and qualifier redacted again with today's
    person tokens (an older run may have missed a name today's run knows), its link withheld when it spells one, its
    cited link dropped likewise, and an origin or statement that is not an organisation's name dropped."""
    if people is None:
        return dict(entry)
    entry = dict(entry)
    found = []
    for field in ("title", "excerpt", "qualifier"):
        if isinstance(entry.get(field), str) and entry[field]:
            entry[field] = safety.sanitize(entry[field], known, people, found=found)[0]
    names = set(people.tokens) | {name for name, _ in found}
    entry = _withhold(entry, names)
    if entry.get("referenceUrl") and safety.url_names_person(entry["referenceUrl"], names):
        entry.pop("referenceUrl")
        entry["referenceNote"] = "the source cites a link that names a person; withheld"
    for field in ("origin", "statement"):
        if entry.get(field) and not _org_name_ok(entry[field], people, known):
            entry.pop(field)
    return entry


def carried_sources(previous, incident, no_solo=frozenset(), people=None, known=frozenset(), ambiguous=()):
    """The previous run's sources for this incident that are no longer in today's feeds (feeds keep about a day of
    items): they still count for the status, because a source rotating out of a feed is not a retraction. people and
    known: today's run's person tokens and known names, so a carried entry is redacted and its link withheld under
    today's rules (rescrub), never copied as an older run wrote it."""
    if not previous:
        return []
    now = {url_key(s) for s in incident["sources"]}
    now_refs = {article_ref(s) for s in incident["sources"]} - {None}
    own = aliases_for(incident.get("protocol") or "")
    if previous.get("public"):
        return _public_carried(previous, incident, now_refs, own, ambiguous)
    out = []
    for s in previous.get("sources", []):
        key = url_key(s)
        if s.get("ref") and ref_seen(s["ref"], now_refs):
            continue  # the same article or record is in today's feeds
        if s.get("roundup") or ROUNDUP_RE.search(s.get("url") or "") or ROUNDUP_RE.search(s.get("title") or ""):
            continue  # a newsletter or a recap is never an incident's source, today or carried (2026-11-29)
        if key in now or (s.get("url") and not s.get("urlRef") and safety.url_ref(s["url"]) in now):
            continue  # still in today's feeds (today withholds its link, an older run may not have)
        publisher = s.get("publisher") or ""
        tracker = bool(s.get("tracker")) or s.get("id") in ("defillama-hacks", "slowmist-hacked") or s.get("kind") == "structured"
        raw_origin = (s.get("origin") or classify.origin_of(s.get("excerpt") or "", publisher)
                      or classify.origin_of(s.get("title") or "", publisher, headline=True))
        entry = rescrub(s, people, known)
        entry["carried"] = True
        entry.setdefault("carriedFrom", previous.get("radarDate"))
        # radar files from before the AI lane only held crypto sources
        entry.setdefault("lane", "crypto")
        # the project's own statement is read again from the stored text under today's rules (an older file's origin
        # may come from a Title Case or passive headline, which never confirms)
        statement = statement_by(s.get("title") or "", s.get("excerpt") or "", publisher, people, known, own)
        losses = []
        for e in previous.get("lossEntries", []):
            if url_key(e) != key and not (s.get("ref") and not ref_ambiguous(s["ref"], ambiguous)
                                          and e.get("by") == s.get("id")
                                          and ref_identity(e.get("ref")) == ref_identity(s["ref"])):
                continue
            if people is not None:
                e = _withhold(dict(e, quote=safety.sanitize(e.get("quote") or "", known, people)[0]), set(people.tokens))
            losses.append(dict(e))
        out.append(Carried(sid=s.get("id"), url=url_key(entry), tier=s.get("tier"), publisher=publisher or s.get("id"),
                           hedge=s.get("hedge"), tracker=tracker, origin=raw_origin, retraction=False,
                           roundup=bool(s.get("roundup")), entry=entry, losses=losses, listed=bool(s.get("listedReport")),
                           statement=statement))
    return out


# a public file's source entry carries no text: its vote says how it counted (spec 4.2). A public carry never confirms
# what the full carry would not: "relays-origin" and "none" are listed but never vote.
def _public_carried(previous, incident, now_refs, own, ambiguous=()):
    out = []
    # a public ref has no link, so an article an outlet republished with a new time is a new ref: an outlet that
    # already has a source in today's row is never carried as well (one outlet, one report; repair round 5)
    today_outlets = {s.get("id") for s in incident.get("sources", []) if s.get("id") and not s.get("carried")}
    for s in previous.get("sources", []):
        ref = s.get("ref")
        vote = s.get("vote")
        # an ambiguous ref (repair round 3) is never carried: it may be today's article, or another one
        if not ref or ref_ambiguous(ref, ambiguous) or ref_seen(ref, now_refs) or vote == "roundup" or s.get("roundup"):
            continue
        if s.get("id") in today_outlets:
            continue
        entry = dict(s)
        entry["carried"] = True
        entry["textMissing"] = True
        entry.setdefault("carriedFrom", previous.get("radarDate"))
        entry.setdefault("lane", previous.get("lane") or "crypto")
        tier = s.get("tier")
        hedge, tracker, listed, statement, novote = None, bool(s.get("tracker")), bool(s.get("listedReport")), None, False
        if vote == "primary":
            tier, tracker = "A", False
        elif vote == "own-statement":
            statement = sorted(own)[0] if own else None
            novote = statement is None
        elif vote == "own-reporting":
            pass
        elif vote == "tracker":
            tracker = True
        elif vote == "hedged":
            hedge = "hedged"
        elif vote == "listed":
            listed = True
        else:   # relays-origin, retraction, none, missing: listed, never a vote
            novote = True
        losses = [dict(e, quote=None, textMissing=True, carried=True) for e in previous.get("lossEntries", [])
                  if e.get("by") == s.get("id") and ref_identity(e.get("ref")) == ref_identity(ref)]
        out.append(Carried(sid=s.get("id"), url=ref, tier=tier, publisher=s.get("publisher") or s.get("id"),
                           hedge=hedge, tracker=tracker, origin=None, retraction=False, roundup=False, entry=entry,
                           losses=losses, listed=listed, statement=statement, novote=novote))
    return out


def corrections(incident, previous, ambiguous=()):
    """Changes since the previous radar run (candidates for a pinned correction). A status change counts only when it
    survives the carried-over sources (a feed rotating is not a change); a figure change only when the SAME source
    (the same article) now states a different figure. A new source repeating a known figure is not a change."""
    if not previous:
        return []
    changes = []
    if previous["status"] != incident["status"] and not _public_relay_drop(incident, previous):
        changes.append(f"status {previous['status']} -> {incident['status']}")
    if previous["type"] != incident["type"]:
        changes.append(f"type {previous['type']} -> {incident['type']}")
    rows = previous.get("lossKeys")
    if rows is None:
        rows = [(by, frozenset({key}), amount) for by, key, amount in previous["losses"]]
    known = {amount for _, _, amount in rows}
    # an ambiguous ref (repair round 3) never says two figures are the same article's: today's keys leave it out, so
    # no earlier key can meet it in the intersection below
    now = {}
    for entry in incident["reportedLosses"]:
        keys = {k for k in loss_keys(entry) if not ref_ambiguous(k, ambiguous)}
        group = now.setdefault((entry["by"], loss_key(entry) if keys else f"ambiguous:{len(now)}"), [set(), set()])
        group[0].update(keys)
        group[1].add(round(entry["amountUsd"]))
    for key in sorted(now, key=lambda k: (k[0] or "", k[1] or "")):
        keys, amounts = now[key]
        before = {amount for by, prev_keys, amount in rows if by == key[0] and prev_keys & keys}
        if not before:
            # a new article: only a figure nobody stated before is worth a look
            fresh = sorted(a for a in amounts if not any(abs(a - k) <= 0.05 * max(a, k) for k in known))
            if fresh:
                changes.append(f"new figure from {key[0]}: {', '.join(f'{a:,}' for a in fresh)} USD")
            continue
        added = sorted(amounts - before)
        if added:
            old = ", ".join(f"{a:,}" for a in sorted(before))
            changes.append(f"{key[0]} now states {', '.join(f'{a:,}' for a in added)} USD (previously {old} USD)")
    return changes
