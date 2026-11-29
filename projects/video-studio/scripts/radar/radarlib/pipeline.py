"""collect: fetch (or read fixtures) -> parse -> mentions -> incidents -> rank -> write."""

import datetime as dt
import json
import os
import re
import urllib.parse

from . import SCHEMA, VERSION, classify, cluster, fetch, general, history as history_mod, publish, score as score_mod, safety, vet
from .parsers import PARSER_VERSION, PARSERS, ParseError
from .render import render_markdown
from .textutil import day_start, iso_z

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))          # scripts/radar
PROJECT = os.path.dirname(os.path.dirname(HERE))                            # projects/video-studio
DEFAULT_SOURCES = os.path.join(HERE, "sources.json")
DEFAULT_FIXTURES = os.path.join(HERE, "fixtures")
DEFAULT_CACHE = os.path.join(PROJECT, ".cache", "radar")
# spec "public copy" 4.1: the FULL file (titles, excerpts, links) stays on the machine in the gitignored cache; the
# PUBLIC copy (radarlib/publish.py, no source text) is the only radar file under content/
DEFAULT_FULL = os.path.join(DEFAULT_CACHE, "full")
DEFAULT_PUBLIC = os.path.join(PROJECT, "content", "zoora-security", "radar")
DEFAULT_OUT = DEFAULT_FULL          # the default --out-dir of a live run (the full file)
DEFAULT_OFFLINE_OUT = os.path.join(DEFAULT_CACHE, "offline-out")
CONTENT_DIR = os.path.join(PROJECT, "content")
FULL_UNDER_CONTENT = "the full radar file never goes under content/"
TOP_N = 5


def _inside(path, parent):
    path, parent = os.path.realpath(path), os.path.realpath(parent)
    return path == parent or path.startswith(parent.rstrip(os.sep) + os.sep)


def guard_full_dir(out_dir):
    """Refuse a full-file directory under content/ (spec 4.1): the full file holds source text and content/ is committed.
    Also refused: any directory whose path has the components content/zoora-security (a scratch or second checkout of
    the studio), so a copy of the project cannot be pointed at its own committed tree either."""
    if _inside(out_dir, CONTENT_DIR):
        raise ValueError(FULL_UNDER_CONTENT)
    parts = os.path.realpath(out_dir).split(os.sep)
    if any(a == "content" and b == "zoora-security" for a, b in zip(parts, parts[1:])):
        raise ValueError(FULL_UNDER_CONTENT)


def load_sources(path=DEFAULT_SOURCES):
    with open(path, encoding="utf-8") as fh:
        config = json.load(fh)
    seen = set()
    for source in config["sources"]:
        for key in ("id", "name", "kind", "url", "parser", "tier"):
            if not source.get(key):
                raise ValueError(f"source {source.get('id')!r} is missing {key!r}")
        if source["id"] in seen:
            raise ValueError(f"duplicate source id {source['id']!r}")
        if source["parser"] not in PARSERS:
            raise ValueError(f"source {source['id']!r} has unknown parser {source['parser']!r}")
        if source["tier"] not in ("A", "B", "C"):
            raise ValueError(f"source {source['id']!r} has invalid tier {source['tier']!r}")
        if source["kind"] not in ("json-api", "rss", "atom", "html"):
            raise ValueError(f"source {source['id']!r} has invalid kind {source['kind']!r}")
        if source.get("lane", "crypto") not in ("crypto", "ai", "both"):
            raise ValueError(f"source {source['id']!r} has invalid lane {source.get('lane')!r} (crypto, ai or both)")
        # the crypto news lane: an optional "general" block, and "securityLanes": false for a general-only source
        general.check_config(source)
        seen.add(source["id"])
    return config


def _parse_with(source, ctx):
    parser = PARSERS[source["parser"]]
    return lambda body, src: parser(body, src, ctx)


def gather(config, run_date, offline, fixtures_dir, cache_dir, now, user_agent, only=None,
           log=print, client=None, max_age_days=120):
    ctx = {"runDate": run_date, "maxAgeDays": max_age_days}
    results = {}
    sources = [s for s in config["sources"] if s.get("enabled", True) and (not only or s["id"] in only)]
    if offline:
        for source in sources:
            result = {"status": None, "httpStatus": None, "fetchedUtc": None, "items": [], "warnings": [], "error": None}
            fixture = source.get("fixture")
            path = os.path.join(fixtures_dir, fixture) if fixture else None
            if not path or not os.path.exists(path):
                result.update(status="skipped", error="no fixture")
                result["warnings"].append("no fixture for offline mode")
                results[source["id"]] = result
                continue
            with open(path, "rb") as fh:
                body = fh.read()
            try:
                items, warnings = _parse_with(source, ctx)(body, source)
                result.update(status="ok", items=items, warnings=list(warnings), fetchedUtc=iso_z(now))
            except Exception as err:  # a parser failure must never crash the run, offline or live
                why = str(err) if isinstance(err, ParseError) else f"{type(err).__name__}: {err}"
                result.update(status="error", error=f"parse failed: {why}")
                result["warnings"].append(f"parse failed: {why}")
                log(f"[radar] {source['id']}: parse failed: {why}")
            results[source["id"]] = result
        # the crypto news lane's own recorded items (general.fixture): read by that lane only, so the security
        # lanes see exactly the fixture items they always saw. A live run has no such key: both paths read "items".
        for source in sources:
            extra = (source.get("general") or {}).get("fixture") if general.enabled(source) else None
            path = os.path.join(fixtures_dir, extra) if extra else None
            if not path or not os.path.exists(path) or source["id"] not in results:
                continue
            with open(path, "rb") as fh:
                body = fh.read()
            try:
                items, _warnings = _parse_with(source, ctx)(body, source)
                results[source["id"]]["generalOnlyItems"] = items
            except Exception as err:
                why = str(err) if isinstance(err, ParseError) else f"{type(err).__name__}: {err}"
                log(f"[radar] {source['id']}: general fixture parse failed: {why}")
        return results, 0

    store = fetch.JsonStore(cache_dir) if cache_dir else None
    policy = config.get("policy", {})
    listed = {(urllib.parse.urlsplit(s["url"]).hostname or "").lower() for s in config["sources"] if s.get("url")}
    client = client or fetch.HttpClient(user_agent=user_agent, min_interval=policy.get("minSecondsPerHost", 1.05), log=log,
                                        allowed_hosts=listed)
    robots = fetch.RobotsCache(client, store, now, extra_tokens=policy.get("alsoObeyRobotsTokens", []))
    source_cache = fetch.SourceCache(store) if store else None
    for source in sources:
        log(f"[radar] {source['id']}: {source['url']}")
        results[source["id"]] = fetch.collect_source(
            source, _parse_with(source, ctx), client, robots, source_cache, now, PARSER_VERSION, log=log)
    return results, client.requests


def run_collect(run_date, offline=False, out_dir=None, cache_dir=DEFAULT_CACHE, sources_path=DEFAULT_SOURCES,
                fixtures_dir=DEFAULT_FIXTURES, history_dir=None, now=None, window_days=3, lookback_days=14,
                max_age_days=120, user_agent=None, only=None, log=print, client=None, write=True, public_dir=None):
    """public_dir: with write, also write the public copy (radarlib/publish.py) there after the full file."""
    config = load_sources(sources_path)
    policy = config.get("policy", {})
    user_agent = user_agent or os.environ.get("RADAR_USER_AGENT") or policy.get("userAgent") or fetch.DEFAULT_USER_AGENT
    if now is None:
        now = dt.datetime.now(dt.timezone.utc)
        if offline:
            now = day_start(run_date) + dt.timedelta(hours=12)
    out_dir = out_dir or (DEFAULT_OFFLINE_OUT if offline else DEFAULT_FULL)
    guard_full_dir(out_dir)
    if history_dir is None:
        # live: the full files first, then the public copy (a fresh clone has only the public one); offline: none
        history_dir = None if offline else [d for d in (out_dir, public_dir) if d]
    sources_by_id = {s["id"]: s for s in config["sources"]}

    results, requests = gather(config, run_date, offline, fixtures_dir, cache_dir, now, user_agent,
                               only=only, log=log, client=client, max_age_days=max_age_days)
    hist = history_mod.load_history(history_dir, run_date, days=lookback_days)
    has_history = bool(hist["files"])
    warnings = []
    problem = classify.allowlist_problem()
    if problem:
        warnings.append(f"{problem}: reporters, agencies and known organisations cannot be told apart from subjects, so "
                        "AI subjects are known AI products and companies only; restore the file")
        log(f"[radar] WARNING: {warnings[-1]}")
    held = []
    run_names = {}
    # a general-only source ("securityLanes": false) teaches the security lanes no names, forms no mention and
    # joins no incident: the two security lanes read exactly the sources they read before the crypto news lane
    security_results = {sid: r for sid, r in results.items() if (sources_by_id.get(sid) or {}).get("securityLanes", True)}
    mentions, counts = cluster.build_mentions(security_results, sources_by_id, run_date, hist["seenKeys"], has_history,
                                              max_age_days=max_age_days, held=held, run=run_names,
                                              seen_refs=hist["seenRefs"])
    clusters, unclustered = cluster.cluster_mentions(mentions)
    # a ref on two source items of today's run (one outlet, two items of the same second) is ambiguous: never used to
    # match, carry or correct across days (repair round 3); so is one on two rows of a history file (load_history)
    ambiguous = set(hist.get("ambiguousRefs") or ()) | cluster.duplicate_refs(cluster.article_ref(m) for m in mentions)
    hist["ambiguousRefs"] = ambiguous
    # sources that never confirm an incident alone (a single researcher's blog): one outlet's vote
    no_solo = frozenset(sid for sid, s in sources_by_id.items() if s.get("confirmsAlone") is False)

    window_start = run_date - dt.timedelta(days=window_days - 1)
    fresh_from = day_start(window_start)
    fresh_to = day_start(run_date) + dt.timedelta(days=1)
    lookback_from = run_date - dt.timedelta(days=lookback_days)

    built = []
    for members in clusters:
        incident = cluster.build_incident(members, run_date, no_solo=no_solo)
        built.append((incident, members))
    type_counts_all = []
    for position, (incident, _) in enumerate(built):
        when = incident["dateUtc"] or incident["firstSeenUtc"]
        if not when:
            continue
        date = dt.date.fromisoformat(when)
        if lookback_from <= date < run_date:
            type_counts_all.append((position, incident["type"]))

    candidates = []
    corrections = []
    listed_only = []
    person_listed = []   # listed leads about a person (person risk or a person's tracker record): never public (spec 2.2)
    tied_subjects = set()   # (lane, canonical subject, date) of rows omitted for a D1 tie (repair round 7)
    for index, (incident, members) in enumerate(built):
        latest = cluster.freshest(members)
        if latest is None:
            # only an incident database lists it so far: a lead, never a candidate (the listing date is not coverage)
            listed_at = max((m.listed_at or m.fresh) for m in members)
            if fresh_from <= listed_at < fresh_to:
                incident.update(vet.vet_incident(incident))
                incident["id"] = public_incident_id(incident, None, f"l{index}")
                entry = cluster.listed_entry(incident, members)
                entry.update({k: incident[k] for k in ("subjectVetted", "subjectCanonical", "subjectBasis")})
                why = vet.person_row(incident, members) or publish.stored_person_row(entry)
                if why:
                    # a row about a person (P4): the public copy omits it; the full file says so for every reader
                    entry["publicOmit"] = why
                    person_listed.append((entry, why))
                listed_only.append(entry)
            continue
        if not (fresh_from <= latest < fresh_to):
            continue
        previous = history_mod.match_previous(incident, hist)
        if previous:
            # the same incident as in an earlier live run: keep its id (stable across days), and let the sources that
            # have since rotated out of their feeds still count for the status, unless a source now retracts
            retracted = any(m.retraction for m in members)
            # carried entries are redacted with today's names (a crypto incident with the crypto items' names only)
            people = run_names.get("peopleCrypto" if incident.get("lane", "crypto") == "crypto" else "people")
            carried = [] if retracted else history_mod.carried_sources(previous, incident, no_solo, people=people,
                                                                       known=run_names.get("known", frozenset()),
                                                                       ambiguous=ambiguous)
            incident = cluster.build_incident(members, run_date, carried=carried, previous_id=previous.get("id"),
                                              no_solo=no_solo)
            built[index] = (incident, members)
        # vetting (spec section 3, decision D6): the canonical name, if any, is the only one an id or the public copy may
        # carry, and only when a structured organisation record backs it
        incident.update(vet.vet_incident(incident))
        why = vet.person_row(incident, members) or publish.stored_person_row(incident)
        if not why and previous and previous.get("publicOmit") in publish.OMITTED_KEYS:
            # a carried omission (repair round 7): the earlier row this one continues was about a person, so today's
            # row is too, even when today's items alone carry no person signal
            why = previous["publicOmit"]
        if why:
            incident["publicOmit"] = why    # a row about a person (P4): omitted from the public copy, counted
            if vet.vet_name(incident.get("protocol")) and (publish._stored_tied(incident, None) or vet.tied_person_signal(
                    [t for m in members for t in vet.member_texts(m)], incident.get("protocol"))):
                tied_subjects.add(publish.tie_key(incident))
        sharers = [] if previous else history_mod.ambiguous_sharers(incident, hist)
        same = history_mod.possibly_same(incident, sharers)
        if same:
            incident["possiblySameAs"] = same   # D5: for a person to check; local full file only, never a match
        incident["id"] = public_incident_id(incident, previous.get("id") if previous else None, index)
        type_counts = {}
        for other, kind in type_counts_all:
            if other != index:
                type_counts[kind] = type_counts.get(kind, 0) + 1
        incident["score"] = score_mod.score(incident, members, run_date, window_start, previous, type_counts,
                                            history_omits=bool(hist.get("omittedPersonRows")),
                                            possibly_seen=bool(sharers))
        incident["shortReady"] = score_mod.sourcing_bar(incident, incident["score"])
        changes = history_mod.corrections(incident, previous, ambiguous)
        if changes:
            incident["notes"].append("Changed since the " + previous["radarDate"] + " radar: " + "; ".join(changes) + ".")
            # the incident's id is read after ids are made unique below (a renamed duplicate gets "-2")
            corrections.append({"incident": incident, "protocol": incident["protocol"],
                                "previousRadarDate": previous["radarDate"], "changes": changes})
        for name in ("title",):
            problems = safety.check_generated(incident[name])
            if problems:
                incident["notes"].append(f"Generated {name} flagged: {', '.join(problems)}.")
        candidates.append(incident)

    # a row omitted for a person signal tied to its allowlisted subject takes that day's other rows of its lane with
    # the same canonical subject with it (repair round 7: two items about one event that did not cluster)
    publish.omit_tied_siblings(candidates, tied_subjects)

    def max_loss(inc):
        return max([e["amountUsd"] for e in inc["reportedLosses"]] or [0])

    # ids are unique within a run, even when two incidents share a subject and date (or one earlier entry)
    seen_ids = {}
    for inc in sorted(candidates, key=lambda i: (i["dateUtc"] or i["firstSeenUtc"], i["title"])):
        base = inc["id"]
        seen_ids[base] = seen_ids.get(base, 0) + 1
        if seen_ids[base] > 1:
            inc["id"] = f"{base}-{seen_ids[base]}"
    corrections = [{"incidentId": c["incident"]["id"], **{k: v for k, v in c.items() if k != "incident"},
                    "_incident": c["incident"]} for c in corrections]
    candidates.sort(key=lambda inc: (-inc["score"]["total"], -max_loss(inc), inc["protocol"].lower()))
    # an incident whose only subject is a person an incident database names (no organisation's record of the same
    # breach matched it) is a private individual's loss: held for the owner, words withheld, never a candidate
    members_of = {id(inc): members for inc, members in built}
    person_held, held_ids, person_urls = [], set(), {}
    for inc in [i for i in candidates if cluster.person_subject_incident(i, members_of.get(id(i), ()))]:
        candidates.remove(inc)
        held_ids.add(inc["id"])
        person_held.extend(cluster.person_review_entries(inc, members_of.get(id(inc), ())))
        person_urls.update({safety.url_ref(m.url): m.url for m in members_of.get(id(inc), ()) if m.url})
    corrections = [c for c in corrections if c["incidentId"] not in held_ids]
    # withheld incidents and listed leads get neutral ids, numbered per run in rank order (spec 2.5); then the ids are
    # made unique again (a carried id may meet another)
    number_withheld(candidates, (), run_date, omitted=lambda inc: bool(inc.get("personRisk") or inc.get("publicOmit")))
    seen_ids = {}
    for inc in sorted(candidates, key=lambda i: (i["dateUtc"] or i["firstSeenUtc"], i["title"])):
        base = inc["id"]
        seen_ids[base] = seen_ids.get(base, 0) + 1
        if seen_ids[base] > 1:
            inc["id"] = f"{base}-{seen_ids[base]}"
    for c in corrections:
        c["incidentId"] = c.pop("_incident")["id"]
    top = candidates[:TOP_N]
    also = candidates[TOP_N:]
    # each lane's best incidents (an incident in both lanes counts in each), so an AI story is never lost below the
    # crypto ones in the human brief, and the daily step can see both
    lane_top = {lane: [inc["id"] for inc in candidates if inc.get("lane", "crypto") in (lane, "both")][:TOP_N]
                for lane in ("crypto", "ai")}
    # Market stories that only mention a hack in passing are not listed (no price talk).
    # the incident path's person test runs on every item before it is listed (repair round 4): a hit is held for the
    # owner, words withheld, link only as a reference key
    known_names = run_names.get("known", frozenset())
    fresh_loose = [m for m in unclustered if fresh_from <= m.fresh < fresh_to and not safety.price_talk(m.title)]
    loose_held = [m for m in fresh_loose if cluster.loose_person_subject(m, known_names)]
    person_held.extend(cluster.loose_person_entry(m) for m in loose_held)
    person_urls.update({safety.url_ref(m.url): m.url for m in loose_held if m.url})
    loose = [cluster.unclustered_entry(m) for m in fresh_loose if m not in loose_held]
    loose.sort(key=lambda e: (e["tier"], e["publishedUtc"] or e.get("listedUtc") or ""), reverse=False)
    # explicit round-ups are never an incident's source: listed in unclustered with their reason, and counted
    roundups = sum(1 for e in loose if e.get("roundup"))
    if roundups:
        warnings.append(f"{roundups} round-up item(s) in the window (newsletters, digests, recaps, wraps) were not used "
                        "as incident sources; they are listed in unclustered with the reason 'round-up'")
    listed_only.sort(key=lambda e: e["listedUtc"] or "", reverse=True)
    # repair round 5: unclustered items and listed leads whose subject the radar cannot place carry no words and no
    # link; each link is a per-run counter ("ref-<run date>-u<n>", "ref-<run date>-l<n>") mapped to the full link in
    # the gitignored withheld-links cache, and an unplaced listed lead's id is a per-run counter too
    url_by_hash = {safety.url_ref(m.url): m.url for m in mentions if m.url}
    loose_urls = {}
    for n, entry in enumerate((e for e in loose if e.get("urlRef")), 1):
        ref = f"ref-{run_date.isoformat()}-u{n}"
        if url_by_hash.get(entry["urlRef"]):
            loose_urls[ref] = url_by_hash[entry["urlRef"]]
        entry["urlRef"] = ref
    number_withheld((), listed_only, run_date)
    listed_n = 0
    for entry in listed_only:
        if entry.get("wordsWithheld"):
            for row in entry["sources"]:
                if row.get("urlRef"):
                    listed_n += 1
                    ref = f"ref-{run_date.isoformat()}-l{listed_n}"
                    if url_by_hash.get(row["urlRef"]):
                        loose_urls[ref] = url_by_hash[row["urlRef"]]
                    row["urlRef"] = ref
    # items the AI lane holds back for the owner (sexual-abuse or intimate-image stories): counted, with their reason
    # and outlet, never their words; the fresh window applies as for unclustered items
    owner_review = [entry for entry, when, _ in held if when is not None and fresh_from <= when < fresh_to]
    owner_review.extend(person_held)
    owner_review.sort(key=lambda e: (e["date"] or "", e["sourceId"]), reverse=True)
    held_urls = {entry["urlRef"]: url for entry, when, url in held if url and entry.get("urlRef")
                 and when is not None and fresh_from <= when < fresh_to}
    held_urls.update(person_urls)
    if owner_review:
        by_reason = {}
        for entry in owner_review:
            by_reason[entry["reason"]] = by_reason.get(entry["reason"], 0) + 1
        warnings.append(f"{len(owner_review)} item(s) held back for the owner's review, words withheld: "
                        + "; ".join(f"{reason} ({n})" for reason, n in sorted(by_reason.items()))
                        + ". See ownerReview in the radar file; the links are in the gitignored withheld-links cache")

    seen_keys = sorted({m.key for m in mentions if m.kind == "structured" and m.event_date
                        and (run_date - m.event_date).days <= lookback_days})
    # the same records by their name-free refs (a person's record is left out: spec 2.3), and every ref of a row about
    # a person whose subject may be the person (vet.subject_may_be_person: not allowlisted, or a signal tied to it, D1; P4: any incident built today, fresh or not, that a
    # person signal marks; its subject may be the person). An organisation's row keeps its own records' refs and loses
    # only its person's records (person_row_member above), so an old organisation incident never looks new again.
    person_refs = {cluster.article_ref(m) for inc, members in built
                   if (vet.person_row(inc, members) or publish.stored_person_row(inc))
                   and vet.subject_may_be_person(inc, members) for m in members}
    seen_refs = sorted({cluster.article_ref(m) for m in mentions if m.kind == "structured" and m.event_date
                        and (run_date - m.event_date).days <= lookback_days and not vet.person_row_member(m)}
                       - person_refs - {None})
    source_rows = []
    for source in config["sources"]:
        if not source.get("enabled", True) or (only and source["id"] not in only):
            continue
        result = results.get(source["id"], {})
        stats = counts.get(source["id"], {"relevant": 0, "incident": 0, "excluded": 0})
        source_rows.append({
            "id": source["id"],
            "name": source["name"],
            "tier": source["tier"],
            "lane": source.get("lane", "crypto"),
            "kind": source["kind"],
            "url": source["url"],
            "status": result.get("status"),
            "httpStatus": result.get("httpStatus"),
            "fetchedUtc": result.get("fetchedUtc"),
            "items": len(result.get("items", [])),
            "relevant": stats["relevant"],
            "relevantByLane": dict(sorted(stats.get("lanes", {}).items())),
            "incidentItems": stats["incident"],
            "heldForOwner": stats.get("held", 0),
            "warnings": [safety.sanitize(w)[0] for w in result.get("warnings", [])],
        })
        if stats.get("heldReasons"):
            # every item of the feed the AI lane held back, by reason (the fresh ones are also listed in ownerReview)
            source_rows[-1]["heldForOwnerReasons"] = dict(sorted(stats["heldReasons"].items()))
    doc = {
        "schema": SCHEMA,
        "radarVersion": VERSION,
        "parserVersion": PARSER_VERSION,
        "runDate": run_date.isoformat(),
        "generatedUtc": iso_z(now),
        "mode": "offline-fixtures" if offline else "live",
        "userAgent": None if offline else user_agent,
        "httpRequests": requests,
        "window": {"freshFrom": iso_z(fresh_from), "freshTo": iso_z(fresh_to), "days": window_days,
                   "lookbackDays": lookback_days, "clusterLookbackDays": max_age_days},
        "scoring": {"weights": dict(score_mod.WEIGHTS), "method": "see scripts/radar/README.md#ranking"},
        "rules": [
            "Every fact traces to a stored source excerpt or title that contains it (facts[].quote).",
            "Loss amounts are reported by a named source and never averaged.",
            "Unconfirmed incidents are labelled developing.",
            "No suspect or individual names; names in source text are redacted.",
            "Mechanisms at concept level only: no code, function names, addresses or step lists.",
            "No price or investment talk.",
            "Two lanes: crypto security and AI security; every incident and item carries its lane (crypto, ai or both).",
        ],
        "warnings": warnings,
        "history": {"files": hist["files"], "previousIncidents": len(hist["incidents"])},
        "counts": {
            "sourcesTotal": len(source_rows),
            "sourcesOk": sum(1 for r in source_rows if r["status"] in ("ok", "cached", "not-modified")),
            "items": sum(r["items"] for r in source_rows),
            "securityRelevant": sum(r["relevant"] for r in source_rows),
            "incidentsBuilt": len(built),
            "candidates": len(candidates),
            "unclustered": len(loose),
            "listedOnly": len(listed_only),
            "ownerReview": len(owner_review),
            "candidatesByLane": {lane: sum(1 for inc in candidates if inc.get("lane", "crypto") == lane)
                                 for lane in ("crypto", "ai", "both")},
        },
        "sources": source_rows,
        "laneTop": lane_top,
        "top": top,
        "alsoSeen": also,
        "unclustered": loose,
        "listedOnly": listed_only,
        "ownerReview": owner_review,
        "corrections": corrections,
        "seenRecordKeys": seen_keys,
        "seenRecordRefs": seen_refs,
    }
    # the crypto news lane: a second path beside the security lanes, written to its own block; it reads the final
    # incidents only to cross-reference them and changes nothing above
    general_block, general_links, general_private = general.collect(
        results, sources_by_id, run_date, fresh_from, fresh_to, history_dir=history_dir, run_names=run_names,
        incidents=candidates, lookback_days=lookback_days, max_age_days=max_age_days)
    doc["general"] = general_block
    # security items the news lane routes to the security lanes ("X Urges Immediate Upgrade") that those lanes carry
    # nowhere: listed as unclustered, so a routed item never disappears from every lane
    # an item the security lanes hold for the owner (a person speaking, a sensitive story) is carried too: never
    # listed or held a second time through the routed path
    carried_urls = {m.url for m in mentions} | {url for _entry, _when, url in held if url}
    routed, routed_held = cluster.routed_entries(general_private.pop("routed", ()), carried_urls, fresh_from, fresh_to,
                                                 run_names.get("peopleCrypto"), run_names.get("known", frozenset()))
    if routed:
        doc["unclustered"].extend(e for e, _ in routed)
        doc["counts"]["unclustered"] = len(doc["unclustered"])
        general_links = dict(general_links, **{e["urlRef"]: url for e, url in routed if e.get("urlRef")})
    if routed_held:
        # a routed item with a name the radar cannot place: held for the owner, counted, words and link withheld
        doc["ownerReview"].extend(e for e, _ in routed_held)
        doc["ownerReview"].sort(key=lambda e: (e["date"] or "", e["sourceId"]), reverse=True)
        doc["counts"]["ownerReview"] = len(doc["ownerReview"])
        general_links = dict(general_links, **{e["urlRef"]: url for e, url in routed_held if e.get("urlRef")})
        doc["warnings"].append(f"{len(routed_held)} item(s) routed from the news lane held back for the owner's review "
                               "(a name the radar cannot place), words withheld")
    # repair round 4: a held row's ids are plain counters per run and date, in the order of the rows (date, outlet), never
    # a hash of text that holds the name ("held-<date>-<n>", "ref-<run date>-<n>"); the withheld-links cache maps each
    # reference to its link for the owner
    links_by_ref = dict(general_links)
    links_by_ref.update(held_urls)
    links_by_ref.update({m.url_ref: m.url for m in mentions if m.url_ref})
    held_refs = renumber_held_rows(doc["ownerReview"], run_date, links_by_ref)
    held_urls = dict(held_urls, **held_refs)
    json_path = md_path = None
    if write:
        os.makedirs(out_dir, exist_ok=True)
        json_path = os.path.join(out_dir, f"{run_date.isoformat()}.json")
        md_path = os.path.join(out_dir, f"{run_date.isoformat()}.md")
        _atomic_write(json_path, json.dumps(doc, ensure_ascii=False, indent=2) + "\n")
        _atomic_write(md_path, render_markdown(doc))
        withheld = {m.url_ref: m.url for m in mentions if m.url_ref}
        withheld.update(held_urls)
        withheld.update(loose_urls)
        withheld.update(general_links)
        if withheld and cache_dir:
            # the full links the brief withholds (they spell a person's name): kept in the gitignored cache only, for
            # the owner
            links_dir = os.path.join(cache_dir, "withheld-links")
            os.makedirs(links_dir, exist_ok=True)
            _atomic_write(os.path.join(links_dir, f"{run_date.isoformat()}.json"),
                          json.dumps(dict(sorted(withheld.items())), indent=2) + "\n")
        if cache_dir and (general_private["held"] or general_private["wordingWithheld"]):
            # what the crypto news lane keeps out of the committed file: the headlines and links of the stories it
            # holds for the owner, and the outlets' wording it withholds. Gitignored cache only.
            private_dir = os.path.join(cache_dir, "general-private")
            os.makedirs(private_dir, exist_ok=True)
            _atomic_write(os.path.join(private_dir, f"{run_date.isoformat()}.json"),
                          json.dumps(general_private, ensure_ascii=False, indent=2) + "\n")
        if public_dir:
            # the public copy: a default-deny projection of the file just written (rows about a person omitted)
            omit = {e["id"]: why for e, why in person_listed}
            omit.update({inc["id"]: inc["publicOmit"] for inc in candidates if inc.get("publicOmit")})
            publish.write_public(doc, public_dir, sources_cfg=config, omit_ids=omit, full_dir=out_dir)
    return doc, json_path, md_path


_PENDING = "?w-"


def public_incident_id(incident, previous_id, index):
    """The incident's id in the one scheme both files use (spec 2.5): an earlier run's id when it is in public form
    for today's incident (a neutral id, or the slug of today's canonical subject), else "<date>-<slug of the canonical
    subject>" for a vetted subject, else a placeholder numbered by number_withheld."""
    day = incident.get("dateUtc") or incident.get("firstSeenUtc")
    slug = cluster.slugify(incident["subjectCanonical"]) if incident.get("subjectVetted") else None
    if previous_id and (vet._NEUTRAL_INCIDENT.match(previous_id) or (
            slug and re.fullmatch(rf"\d{{4}}-\d{{2}}-\d{{2}}-{re.escape(slug)}(?:-\d+)?", previous_id))):
        return previous_id
    if slug:
        return f"{day}-{slug}" if day else f"undated-{slug}"
    return f"{_PENDING}{index}"


def number_withheld(candidates, listed_only, run_date, omitted=None):
    """Neutral ids for every incident whose subject did not vet: "<incident date | undated>-w<run date YYYYMMDD>-<n>",
    n per run in rank order (spec 2.5). Rows the public copy omits (about a person: `omitted(row)`) are numbered AFTER
    every published row, so the public numbering has no gap that shows where an omitted row ranks, and a re-projection
    of the day numbers its rows the same way (review round 1). A listed lead whose subject did not vet keeps the
    name-free counter form it already had ("listed-<listed date>-<n>", per listed date; repair round 5)."""
    n = 0
    omitted = omitted or (lambda row: False)
    for row in [r for r in candidates if not omitted(r)] + [r for r in candidates if omitted(r)]:
        if str(row.get("id")).startswith(_PENDING):
            n += 1
            day = row.get("dateUtc") or row.get("firstSeenUtc") or "undated"
            row["id"] = f"{day}-w{run_date.strftime('%Y%m%d')}-{n}"
    per_day = {}
    for row in listed_only:
        if row.get("id") is None or str(row.get("id")).startswith(_PENDING):
            per_day[row["listedUtc"]] = per_day.get(row["listedUtc"], 0) + 1
            row["id"] = f"listed-{row['listedUtc']}-{per_day[row['listedUtc']]}"


def renumber_held_rows(rows, run_date, links_by_ref):
    """Give held rows ids that carry no hash of their withheld text: incidentId "held-<incident date>-<n>" (one per
    incident, counted per date in the rows' order) and urlRef "ref-<run date>-<n>". Returns {new ref: full link} for
    the gitignored withheld-links cache. The rows are already ordered by date and outlet, fields with no name in them."""
    new_ids, per_day, links = {}, {}, {}
    for n, row in enumerate(rows, 1):
        old = row.get("incidentId")
        if old:
            if old not in new_ids:
                day = old.split("-held-")[0] if "-held-" in old else "undated"
                per_day[day] = per_day.get(day, 0) + 1
                new_ids[old] = f"held-{day}-{per_day[day]}"
            row["incidentId"] = new_ids[old]
        if row.get("urlRef"):
            url = links_by_ref.get(row["urlRef"])
            row["urlRef"] = f"ref-{run_date.isoformat()}-{n}"
            if url:
                links[row["urlRef"]] = url
    return links


def _atomic_write(path, text):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
    os.replace(tmp, path)
