"""The public radar copy (spec "public copy", sections 2 to 4): a DEFAULT-DENY projection of the full radar file.

The full file (titles, excerpts, quotes, links, the redaction as a second layer) stays on the machine. The public file
holds only fields listed in FIELDS, each checked by a validator: ids, dates, statuses, types, stages, categories,
lanes, tiers, outlet ids and the sources.json publisher names, amounts with their source id, counts, scores, closed
vocabularies and name-free refs. A subject or actor name appears only under decision D6 (vet.public_subject): it is
on the reviewed allowlist AND a structured organisation record of that entry backs the row AND no member ties a person
to it; only as the allowlist's own spelling. Free text never names a row. Rows about a person are not in it at all,
only counted (counts.publicOmitted), and their refs are not in seenRecordRefs.

A key that is not in FIELDS is never copied: the projection below builds every public value by name through _put,
which looks its path up in FIELDS, and validate_public refuses any key or string FIELDS does not allow (the hard
backstop, run before every write). DROPPED lists, with a one-word reason, every full-file field that is deliberately
not published, so a test can tell a new radar field (absent from both tables) from a known one.

Python 3 standard library only.
"""

import json
import os
import re

from . import GENERAL_SCHEMA, SCHEMA, classify, cluster, general, history as history_mod, parsers, safety, score as score_mod, strictjson, vet
from .textutil import slugify

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))          # scripts/radar
PROJECT = os.path.dirname(os.path.dirname(HERE))                            # projects/video-studio
DEFAULT_SOURCES = os.path.join(HERE, "sources.json")
# where the cutover (spec 4.1, unit U3) puts the two files; the publish subcommand uses them as its defaults
DEFAULT_FULL = os.path.join(PROJECT, ".cache", "radar", "full")
DEFAULT_PUBLIC = os.path.join(PROJECT, "content", "zoora-security", "radar")

PUBLIC_SCHEMA = history_mod.PUBLIC_SCHEMA


class PublishError(ValueError):
    """The public copy failed validation or could not be made. The message names paths and rules, never a value."""


# ---------------------------------------------------------------- closed vocabularies (spec 2.4)

FEED_STATUSES = ("ok", "cached", "not-modified", "stale-cache", "error", "skipped", "other")
FEED_KINDS = ("json-api", "rss", "atom", "html")
ENTRY_KINDS = ("structured", "news", "postmortem", "blog", "other")
MODES = ("live", "offline-fixtures")
TIERS = ("A", "B", "C")
CURRENCIES = ("USD",)
FIGURE_FIELDS = ("title", "excerpt")
OMITTED_KEYS = ("personRisk", "personRecord", "personHeld")
INCIDENT_CHANGE_KINDS = history_mod.CHANGE_KINDS
GENERAL_OUTCOMES = ("for", "against", "unknown", "pending")
COUNT_KEYS = ("sourcesTotal", "sourcesOk", "items", "securityRelevant", "incidentsBuilt", "candidates", "unclustered",
              "listedOnly", "ownerReview")
GENERAL_COUNT_KEYS = ("sources", "items", "kept", "stories", "candidates", "confirmed", "developing", "held",
                      "outsideWindow", "singles", "wordingWithheld")
GENERAL_EXCLUDED = tuple(dict.fromkeys(general.EXCLUSION_REASONS + ("undated",)))


def _stage_labels():
    return tuple(dict.fromkeys(list(general.STAGE_LABEL.values()) + list(general.OUTCOME_LABEL.values())
                               + ["sources disagree on the stage"]))


VOCAB = {
    "schema": (PUBLIC_SCHEMA,),
    "fullSchema": (SCHEMA,),
    "generalSchema": (GENERAL_SCHEMA,),
    "generalLane": (general.LANE,),
    "mode": MODES,
    "tier": TIERS,
    "lane": cluster.LANES,
    "type": tuple(dict.fromkeys(classify.TYPES)),
    "status": cluster.STATUSES,
    "feedKind": FEED_KINDS,
    "feedStatus": FEED_STATUSES,
    "entryKind": ENTRY_KINDS,
    "mechanismStatus": cluster.MECHANISM_STATUSES,
    "eventDateFrom": cluster.EVENT_DATE_FROM,
    "vote": cluster.VOTES,
    "heldCode": cluster.HELD_CODES + ("other",),
    "unclusteredCode": tuple(code for code, _ in cluster.UNCLUSTERED_REASONS) + ("other",),
    "missing": tuple(dict.fromkeys(score_mod.MISSING + general.SHORT_MISSING + ("other",))),
    "evergreen": classify.EVERGREEN,
    "scoreFactor": tuple(score_mod.WEIGHTS),
    "generalFactor": tuple(general.WEIGHTS),
    "lossBasis": score_mod.LOSS_BASES,
    "lossField": FIGURE_FIELDS,
    "subjectBasis": vet.BASES,
    "changeKind": INCIDENT_CHANGE_KINDS,
    "generalChangeKind": general.CHANGE_KINDS,
    "category": general.CATEGORIES,
    "categoryLabel": tuple(general.CATEGORY_LABEL[c] for c in general.CATEGORIES),
    "stage": tuple(dict.fromkeys(s for c in general.CATEGORIES for s in general.STAGE_ORDER[c])),
    "stageLabel": _stage_labels(),
    "stageClass": ("provisional", "final"),
    "outcome": GENERAL_OUTCOMES,
    "figureRole": tuple(r for r, _ in general.FIGURE_ROLE),
    "figureQualifier": tuple(q for q, _ in general.FIGURE_QUALIFIER),
    "figureBound": tuple(b for b, _ in general.FIGURE_BOUND),
    "currency": CURRENCIES,
    "generalHeld": general.HELD_REASONS,
    "exclusion": GENERAL_EXCLUDED,
    "omitted": OMITTED_KEYS,
}

# ---------------------------------------------------------------- the field table

_INCIDENT = {
    "id": "incidentId", "subject": "subject", "subjectBasis": "vocab:subjectBasis", "subjectWithheld": "bool",
    "lane": "vocab:lane", "type": "vocab:type", "status": "vocab:status", "dateUtc": "date|null",
    "firstSeenUtc": "date|null", "chains[]": "chain", "evergreenTopic": "vocab:evergreen|null",
    "mechanismStatus": "vocab:mechanismStatus", "mechanismKnown": "bool", "userSide": "bool", "subjectKnown": "bool",
    "mechanismBy": "sourceId", "shortReady.ready": "bool", "shortReady.missing[]": "vocab:missing",
    "score.total": "num", "score.factors.*.points": "num", "score.factors.*.value": "num",
    "score.factors.*.weight": "num", "score.factors.*.basis": "vocab:lossBasis",
    "reportedLosses[].amountUsd": "num", "reportedLosses[].by": "sourceId", "reportedLosses[].tier": "vocab:tier",
    "reportedLosses[].field": "vocab:lossField", "reportedLosses[].includesPossible": "bool",
    "reportedLosses[].carried": "bool", "reportedLosses[].ref": "ref",
    "sources[].id": "sourceId", "sources[].ref": "ref", "sources[].tier": "vocab:tier",
    "sources[].kind": "vocab:entryKind", "sources[].publisher": "publisher", "sources[].publishedUtc": "utc|null",
    "sources[].eventDate": "date", "sources[].eventDateFrom": "vocab:eventDateFrom", "sources[].tracker": "bool",
    "sources[].hedged": "bool", "sources[].roundup": "bool", "sources[].listedReport": "bool",
    "sources[].carried": "bool", "sources[].carriedFrom": "date", "sources[].vote": "vocab:vote",
}
_LISTED = {
    "id": "incidentId", "subject": "subject", "subjectBasis": "vocab:subjectBasis", "subjectWithheld": "bool",
    "lane": "vocab:lane", "type": "vocab:type", "dateUtc": "date|null", "listedUtc": "date",
    "incidentRefs[]": "incidentRef", "sources[].id": "sourceId", "sources[].tier": "vocab:tier",
    "sources[].publisher": "publisher", "sources[].listedUtc": "date",
}
_STORY = {
    "id": "storyId", "lane": "vocab:generalLane", "category": "vocab:category", "categoryLabel": "vocab:categoryLabel",
    "stage": "vocab:stage", "stageLabel": "vocab:stageLabel", "stageClass": "vocab:stageClass",
    "outcome": "vocab:outcome|null", "status": "vocab:status", "dateUtc": "date", "firstRadarDate": "date",
    "followUp": "bool", "actors[]": "actor", "actorsWithheld": "bool", "actorsKnown": "bool", "docRef": "docRef|null",
    "relatedIds[]": "storyId", "relatedIncidentIds[]": "incidentId", "stageHistory[].stage": "vocab:stage",
    "stageHistory[].radarDate": "date", "stageHistory[].publishedUtc": "utc", "stageHistory[].sourceId": "sourceId",
    "stageBySource[].sourceId": "sourceId", "stageBySource[].stage": "vocab:stage|null", "timing.stated": "bool",
    "reach.value": "num", "score.total": "num", "score.factors.*.points": "num", "score.factors.*.value": "num",
    "score.factors.*.weight": "num", "shortReady.ready": "bool", "shortReady.missing[]": "vocab:missing",
    "sources[].id": "sourceId", "sources[].ref": "ref", "sources[].tier": "vocab:tier",
    "sources[].kind": "vocab:entryKind", "sources[].publisher": "publisher", "sources[].category": "vocab:category",
    "sources[].stage": "vocab:stage|null", "sources[].votes": "bool", "sources[].onRecord": "bool",
    "sources[].independent": "bool", "sources[].publishedUtc": "utc|null", "sources[].carried": "bool",
    "sources[].carriedFrom": "date",
    # only when every actor vetted (actorsWithheld false)
    "jurisdictions[]": "place", "keys.orgs[]": "actor", "keys.authorities[]": "agency",
    "figures[].amount": "num", "figures[].currency": "vocab:currency", "figures[].role": "vocab:figureRole|null",
    "figures[].qualifier": "vocab:figureQualifier|null", "figures[].bound": "vocab:figureBound|null",
    "figures[].by": "sourceId", "figures[].tier": "vocab:tier", "figures[].field": "vocab:lossField",
    "figures[].ref": "ref",
}

FIELDS = {
    "schema": "vocab:schema", "fullSchema": "vocab:fullSchema", "radarVersion": "version", "parserVersion": "version",
    "runDate": "date", "generatedUtc": "utc", "mode": "vocab:mode", "historyEligible": "bool", "httpRequests": "int",
    "window.freshFrom": "utc", "window.freshTo": "utc", "window.days": "int", "window.lookbackDays": "int",
    "window.clusterLookbackDays": "int", "scoring.weights.*": "int",
    **{f"counts.{k}": "int" for k in COUNT_KEYS},
    "counts.candidatesByLane.*": "int", "counts.unclusteredByReason.*": "int", "counts.ownerReviewByHeld.*": "int",
    "counts.publicOmitted.*": "int",
    "history.files[]": "fileName", "history.previousIncidents": "int", "warningCount": "int",
    "laneTop.crypto[]": "incidentId", "laneTop.ai[]": "incidentId", "seenRecordRefs[]": "recordRef",
    "sources[].id": "sourceId", "sources[].name": "publisher", "sources[].tier": "vocab:tier",
    "sources[].lane": "vocab:lane", "sources[].kind": "vocab:feedKind", "sources[].status": "vocab:feedStatus",
    "sources[].items": "int", "sources[].relevant": "int", "sources[].incidentItems": "int",
    "sources[].heldForOwner": "int", "sources[].relevantByLane.*": "int", "sources[].warningCount": "int",
    **{f"top[].{k}": v for k, v in _INCIDENT.items()},
    **{f"alsoSeen[].{k}": v for k, v in _INCIDENT.items()},
    **{f"listedOnly[].{k}": v for k, v in _LISTED.items()},
    "corrections[].incidentId": "incidentId", "corrections[].previousRadarDate": "date",
    "corrections[].changeKinds[]": "vocab:changeKind",
    "general.schema": "vocab:generalSchema", "general.lane": "vocab:generalLane",
    "general.window.freshFrom": "utc", "general.window.freshTo": "utc", "general.window.days": "int",
    "general.window.lookbackDays": "int",
    **{f"general.counts.{k}": "int" for k in GENERAL_COUNT_KEYS},
    "general.counts.byCategory.*": "int", "general.counts.heldByReason.*": "int", "general.counts.excluded.*": "int",
    "general.history.files[]": "fileName", "general.history.previousStories": "int", "general.top[]": "storyId",
    "general.sources[].id": "sourceId", "general.sources[].items": "int", "general.sources[].kept": "int",
    "general.sources[].excluded": "int",
    "general.corrections[].storyId": "storyId", "general.corrections[].previousRadarDate": "date",
    "general.corrections[].correctionCandidate": "bool", "general.corrections[].changeKinds[]": "vocab:generalChangeKind",
    **{f"general.stories[].{k}": v for k, v in _STORY.items()},
    **{f"general.singles[].{k}": v for k, v in _STORY.items()},
}

# the key vocabulary of each map ("*" segment)
KEY_VOCAB = {
    "scoring.weights.*": "scoreFactor",
    "counts.candidatesByLane.*": "lane",
    "counts.unclusteredByReason.*": "unclusteredCode",
    "counts.ownerReviewByHeld.*": "heldCode",
    "counts.publicOmitted.*": "omitted",
    "sources[].relevantByLane.*": "lane",
    "top[].score.factors.*": "scoreFactor",
    "alsoSeen[].score.factors.*": "scoreFactor",
    "general.counts.byCategory.*": "category",
    "general.counts.heldByReason.*": "generalHeld",
    "general.counts.excluded.*": "exclusion",
    "general.stories[].score.factors.*": "generalFactor",
    "general.singles[].score.factors.*": "generalFactor",
}

_TEXT, _LINK, _PERSON, _UNUSED, _HASH, _DERIVED = "text", "link", "person", "unused", "hash", "derived"
_INCIDENT_DROPPED = {
    "publicOmit": _PERSON, "title": _TEXT, "protocol": _DERIVED, "subjectVetted": _DERIVED, "subjectCanonical": _DERIVED,
    "possiblySameAs": _DERIVED, "personRisk": _PERSON, "statusReason": _TEXT, "typeReason": _TEXT, "dateNote": _TEXT, "notes[]": _TEXT,
    "facts[].*": _TEXT, "mechanismNote.text": _TEXT, "mechanismNote.url": _LINK, "mechanismNote.publisher": _TEXT,
    "mechanismNote.sourceId": _DERIVED, "mechanismNote.status": _UNUSED, "postMortemUrl": _LINK,
    "carriedSources[]": _LINK, "score.factors.*.reason": _TEXT,
    "reportedLosses[].quote": _TEXT, "reportedLosses[].qualifier": _TEXT, "reportedLosses[].url": _LINK,
    "reportedLosses[].urlRef": _HASH, "reportedLosses[].urlWithheld": _TEXT, "reportedLosses[].textMissing": _UNUSED,
    "sources[].title": _TEXT, "sources[].excerpt": _TEXT, "sources[].qualifier": _TEXT, "sources[].url": _LINK,
    "sources[].urlRef": _HASH, "sources[].urlWithheld": _TEXT, "sources[].referenceUrl": _LINK,
    "sources[].referenceNote": _TEXT, "sources[].origin": _TEXT, "sources[].statement": _TEXT,
    "sources[].hedge": _DERIVED, "sources[].lane": _UNUSED, "sources[].mechanismStatus": _UNUSED,
    "sources[].redacted.*": _UNUSED, "sources[].textWithheld": _TEXT, "sources[].unverified": _UNUSED,
    "sources[].unverifiedReason": _TEXT, "sources[].textMissing": _UNUSED, "sources[].listedNote": _TEXT,
    "sources[].trackerUrl": _LINK, "sources[].listedUtc": _UNUSED, "sources[].retraction": _UNUSED,
    "sources[].recordCategory": _DERIVED, "sources[].recordChains[]": _DERIVED,
}
_LISTED_DROPPED = {
    "publicOmit": _PERSON, "title": _TEXT, "protocol": _DERIVED, "subjectVetted": _DERIVED, "subjectCanonical": _DERIVED,
    "dateNote": _TEXT, "reason": _TEXT, "wordsWithheld": _UNUSED, "sources[].*": _TEXT,
}
_STORY_DROPPED = {
    "title": _TEXT, "headline.*": _TEXT, "notes[]": _TEXT, "facts[].*": _TEXT, "statusReason": _TEXT,
    "stageNote": _TEXT, "reach.reason": _TEXT, "timing.quote": _TEXT, "timing.sourceId": _UNUSED,
    "score.factors.*.reason": _TEXT, "personRisk": _PERSON, "actorsVetted": _DERIVED, "actorsCanonical[]": _DERIVED,
    "keys.topic[]": _TEXT, "keys.distinct[]": _TEXT, "stageBySource[].publisher": _UNUSED,
    "stageBySource[].category": _UNUSED, "stageBySource[].stageLabel": _UNUSED, "stageBySource[].quote": _TEXT,
    "stageBySource[].field": _UNUSED, "figures[].quote": _TEXT, "figures[].url": _LINK, "figures[].urlRef": _HASH,
    "figures[].urlWithheld": _TEXT, "score": _DERIVED, "publisher": _UNUSED,
    "sources[].title": _TEXT, "sources[].excerpt": _TEXT, "sources[].url": _LINK, "sources[].urlRef": _HASH,
    "sources[].urlWithheld": _TEXT, "sources[].citeAs": _TEXT, "sources[].lane": _UNUSED,
    "sources[].outcome": _UNUSED, "sources[].priceSection": _UNUSED, "sources[].priceWording": _UNUSED,
    "sources[].promoWording": _UNUSED, "sources[].redacted.*": _UNUSED, "sources[].textWithheld": _TEXT,
    "sources[].credits": _TEXT, "sources[].rumour": _UNUSED, "sources[].textMissing": _UNUSED,
}
DROPPED = {
    "userAgent": _UNUSED, "note": _TEXT, "rules[]": _TEXT, "warnings[]": _TEXT, "scoring.method": _TEXT,
    "counts.*": _DERIVED, "sources[].url": _LINK, "sources[].warnings[]": _TEXT, "sources[].heldForOwnerReasons.*": _TEXT,
    "sources[].httpStatus": _UNUSED, "sources[].fetchedUtc": _UNUSED,
    "unclustered[].*": _TEXT, "ownerReview[].*": _PERSON, "seenRecordKeys[]": _TEXT,
    "corrections[].protocol": _TEXT, "corrections[].changes[]": _TEXT,
    **{f"top[].{k}": v for k, v in _INCIDENT_DROPPED.items()},
    **{f"alsoSeen[].{k}": v for k, v in _INCIDENT_DROPPED.items()},
    **{f"listedOnly[].{k}": v for k, v in _LISTED_DROPPED.items()},
    "general.rules[]": _TEXT, "general.held[].*": _PERSON, "general.corrections[].changes[]": _TEXT,
    **{f"general.stories[].{k}": v for k, v in _STORY_DROPPED.items()},
    **{f"general.singles[].{k}": v for k, v in _STORY_DROPPED.items()},
}

# what the readers read from an earlier day's PUBLIC file (history.py, general.load_history, score.py novelty, and
# the TypeScript publicToRadarFile of spec 5.1): a test asserts it is a subset of FIELDS
PUBLIC_READS = (
    "schema", "mode", "historyEligible", "runDate", "seenRecordRefs[]", "laneTop.crypto[]", "laneTop.ai[]",
    *(f"{g}[].{k}" for g in ("top", "alsoSeen") for k in (
        "id", "subject", "subjectBasis", "subjectWithheld", "lane", "dateUtc", "firstSeenUtc", "status", "type",
        "mechanismStatus", "mechanismKnown", "userSide", "chains[]", "score.total",
        "reportedLosses[].amountUsd", "reportedLosses[].by", "reportedLosses[].ref", "reportedLosses[].tier",
        "sources[].id", "sources[].ref", "sources[].tier", "sources[].kind", "sources[].publisher",
        "sources[].publishedUtc", "sources[].eventDate", "sources[].eventDateFrom", "sources[].tracker",
        "sources[].hedged", "sources[].roundup", "sources[].listedReport", "sources[].vote", "sources[].carriedFrom")),
    "corrections[].incidentId", "corrections[].changeKinds[]",
    "general.schema", "general.history.files[]",
    *(f"general.{g}[].{k}" for g in ("stories", "singles") for k in (
        "id", "category", "categoryLabel", "stage", "stageLabel", "outcome", "status", "docRef", "dateUtc",
        "firstRadarDate", "stageHistory[].stage", "stageHistory[].radarDate", "keys.orgs[]", "keys.authorities[]",
        "actors[]", "actorsWithheld", "sources[].id", "sources[].ref", "sources[].publishedUtc", "sources[].votes",
        "sources[].independent", "sources[].tier", "sources[].publisher", "figures[].by", "figures[].amount",
        "figures[].ref")),
)

# ---------------------------------------------------------------- validators

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
UTC_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
FILE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}\.json$")
# radarVersion ("0.1") and parserVersion ("2026-11-29.1"): digits and dots only, never a word
VERSION_RE = re.compile(r"^\d{4}-\d{2}-\d{2}\.\d{1,4}$|^\d{1,4}(?:\.\d{1,4}){1,2}$")
DOCREF_RE = re.compile(r"^(?:eip|bip):\d{1,6}$|^act:mica$")
INCIDENT_REF_RE = re.compile(r"^aiid:\d{1,9}$")   # a closed prefix vocabulary: the parser's "aiid:<n>" only
NEUTRAL_INCIDENT_RE = re.compile(r"^(?:\d{4}-\d{2}-\d{2}|undated)-w\d{8}-\d+(?:-\d+)?$")
NEUTRAL_LISTED_RE = re.compile(r"^listed-\d{4}-\d{2}-\d{2}-\d+(?:-\d+)?$")
NAMED_INCIDENT_RE = re.compile(r"^(?:\d{4}-\d{2}-\d{2}|undated|listed)-[a-z0-9]+(?:-[a-z0-9]+)*$")
NEUTRAL_STORY_RE = re.compile(r"^g-\d{4}-\d{2}-\d{2}-(?:" + "|".join(general.CATEGORIES) + r")-w\d{8}-\d+(?:-\d+)?$")
NAMED_STORY_RE = re.compile(r"^g-\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*$")
_PERSON_MARK = parsers.PERSON_TEXT

_DROP = object()


class _Ctx:
    def __init__(self, sources_cfg, allowlist):
        self.sources = {s["id"]: s for s in (sources_cfg or {}).get("sources", []) if isinstance(s, dict) and s.get("id")}
        self.allow = vet._allowlist(allowlist)
        self.allowlist = allowlist

    def entries(self, key):
        return frozenset(e for e in self.allow.get(key) or () if isinstance(e, str))


def _one(name, value, parent, ctx):
    """Does value pass the single validator `name` (no "|null")?"""
    if name == "null":
        return value is None
    if name == "bool":
        return isinstance(value, bool)
    if name == "int":
        return isinstance(value, int) and not isinstance(value, bool)
    if name == "num":
        return isinstance(value, (int, float)) and not isinstance(value, bool) and value == value
    if not isinstance(value, str):
        return False
    if name.startswith("vocab:"):
        return value in VOCAB[name[6:]]
    if name == "date":
        return bool(DATE_RE.match(value))
    if name == "utc":
        return bool(UTC_RE.match(value))
    if name == "fileName":
        return bool(FILE_RE.match(value))
    if name == "version":
        return bool(VERSION_RE.match(value))
    if name == "docRef":
        return bool(DOCREF_RE.match(value))
    if name == "incidentRef":
        return bool(INCIDENT_REF_RE.match(value))
    if name == "sourceId":
        return value in ctx.sources
    if name == "publisher":
        sid = next((parent.get(k) for k in ("id", "sourceId", "by") if isinstance(parent, dict) and parent.get(k)), None)
        return sid in ctx.sources and value == ctx.sources[sid].get("name")
    if name == "ref":
        return _ref_ok(value, ctx)
    if name == "recordRef":
        match = cluster.RECORD_REF_RE.match(value)
        return bool(match) and match.group(1).split("@")[0] in ctx.sources
    if name == "incidentId":
        return bool(NEUTRAL_INCIDENT_RE.match(value) or NEUTRAL_LISTED_RE.match(value) or NAMED_INCIDENT_RE.match(value))
    if name == "storyId":
        return bool(NEUTRAL_STORY_RE.match(value) or NAMED_STORY_RE.match(value))
    if name == "subject":
        return isinstance(parent, dict) and vet.subject_ok(value, parent.get("subjectBasis"), ctx.allowlist)
    if name == "actor":
        return vet.is_allowlist_string(value, ctx.allowlist)
    if name == "chain":
        return value in ctx.entries("chains")
    if name == "place":
        return value in ctx.entries("places")
    if name == "agency":
        return value in ctx.entries("agencies")
    raise KeyError(name)


def _ref_ok(value, ctx):
    if cluster.NEWS_REF_RE.match(value):
        return value.split("@")[0] in ctx.sources
    match = cluster.RECORD_REF_RE.match(value)
    return bool(match) and match.group(1).split("@")[0] in ctx.sources


def check(validator, value, parent, ctx):
    return any(_one(part, value, parent, ctx) for part in validator.split("|"))


def _coerce(validator, value, parent, ctx):
    """The value to publish, or _DROP. An unknown vocabulary value becomes "other" where the vocabulary has it."""
    if check(validator, value, parent, ctx):
        return value
    for part in validator.split("|"):
        if part.startswith("vocab:") and "other" in VOCAB[part[6:]] and isinstance(value, str):
            return "other"
    return _DROP


def _put(out, pattern, key, value, ctx):
    """Set out[key] to value when FIELDS allows it at pattern.key (KeyError for a path that is not listed: a code bug)."""
    validator = FIELDS[f"{pattern}.{key}" if pattern else key]
    value = _coerce(validator, value, out, ctx)
    if value is not _DROP:
        out[key] = value


def _put_list(out, pattern, key, values, ctx):
    validator = FIELDS[f"{pattern}.{key}[]" if pattern else f"{key}[]"]
    kept = []
    for value in values or ():
        value = _coerce(validator, value, out, ctx)
        if value is not _DROP and value not in kept:
            kept.append(value)
    out[key] = kept


def _put_map(out, pattern, key, mapping, ctx):
    path = f"{pattern}.{key}.*" if pattern else f"{key}.*"
    validator, keys = FIELDS[path], VOCAB[KEY_VOCAB[path]]
    kept = {}
    for k, v in (mapping or {}).items() if isinstance(mapping, dict) else ():
        if k in keys and check(validator, v, None, ctx):
            kept[k] = v
    out[key] = kept


# ---------------------------------------------------------------- the projection

def registered_public_url(source):
    """The reviewed public address of a source (spec 6.3): its sources.json "publicUrl", else <scheme>://<host>/ of
    its own url. Never an article's link."""
    url = source.get("publicUrl")
    if isinstance(url, str) and re.match(r"^https://[a-z0-9.-]+/[A-Za-z0-9/._-]*$", url):
        return url
    match = re.match(r"^(https?)://([A-Za-z0-9.-]+)", source.get("url") or "")
    return f"{match.group(1)}://{match.group(2).lower()}/" if match else None


def _person_record_row(row):
    """A row with a person's tracker record as a member (the parser's "[named person]" title), when the pipeline's own
    marking is not at hand (a full file re-projected by `publish`)."""
    for s in row.get("sources") or ():
        if not isinstance(s, dict) or not (s.get("kind") == "structured" or s.get("tracker")):
            continue
        # the parser's form of a person's record, and the form a person's record takes once it joined an
        # organisation's incident (cluster._withhold_person_words)
        if _PERSON_MARK in str(s.get("title") or "") or s.get("textWithheld") == "person-subject record":
            return True
        # a tracker record whose own stored text the redaction marked (vet.person_row_member, repair round 4)
        if any(_PERSON_MARK in str(s.get(k) or "") for k in ("excerpt", "lead", "qualifier")):
            return True
        # a record whose own name has a person's shape (vet.person_shaped_record, read from the stored title)
        match = _RECORD_TITLE.match(str(s.get("title") or ""))
        if match and vet.person_shaped(match.group(1).strip()):
            return True
    return False


def _stored_record_signal(s, allowlist):
    """vet.record_person_signal read from a stored tracker entry (its title "<tracker>: <name> (<date>)" and its
    excerpt "... · target: <type> · ..."): an individual's target type, a handle- or ENS-shaped name, or "<name>'s
    wallet" in its own text. An individual's target type counts whatever the name (repair round 5); the other two
    are not tested on a name the allowlist vets. A name the redaction replaced whole ("[code]" for "sablewick_eth",
    "[address]" for "0x..."), as _person_record_row reads the person mark, counts too: the run saw a handle there
    (repair round 11)."""
    match = _RECORD_TITLE.match(str(s.get("title") or ""))
    name = match.group(1).strip() if match else None
    text = " ".join(str(s.get(k)) for k in ("excerpt", "lead", "qualifier") if isinstance(s.get(k), str))
    target = vet.TARGET_IN_EXCERPT.search(text)
    if target and vet.PERSON_TARGET.search(target.group(1)):
        return True
    if name in (safety.CODE, safety.ADDRESS):
        return True
    if name and vet.vet_name(name, allowlist):
        return False
    if not name:
        return False
    return vet.handle_shaped(name) or bool(re.search(re.escape(name) + vet._OWNS, text, re.IGNORECASE))


def stored_person_row(row, allowlist=None):
    """Why a stored row of a full file is about a person (P4, spec 2.2), or None: the pipeline's own mark (publicOmit),
    person risk, a person's tracker record or a record person signal among its entries (any subject), or, for a
    subject that does not vet by the allowlist, an entry whose stored text speaks of a person. The pipeline runs this
    too, so a re-projection omits exactly what the run omitted."""
    if row.get("personRisk"):
        return "personRisk"
    if row.get("publicOmit") in OMITTED_KEYS:
        return row["publicOmit"]
    if _person_record_row(row):
        return "personRecord"
    if any(isinstance(s, dict) and (s.get("kind") == "structured" or s.get("tracker")) and _stored_record_signal(s, allowlist)
           for s in row.get("sources") or ()):
        return "personRecord"
    raw = row.get("protocol")
    if raw and vet.vet_name(raw, allowlist):
        if _stored_tied(row, allowlist):
            return "personRecord"                                  # D1, the second layer of D6
        if vet.record_vetted(raw, vet.records(row), allowlist):
            # a record-backed organisation (D6(a)): generic person words in its coverage do not count
            return None
    if _sources_speak_of_person(row, raw if raw and raw != "Unknown subject" else ""):
        return "personRecord"
    return None


_stored_texts = vet.stored_texts


def _stored_tied(row, allowlist):
    """vet.tied_person_signal (decision D1) on a stored row: a person signal tied to its own subject, in its stored texts
    (a redaction placeholder is read as the subject by the helper itself)."""
    return vet.tied_person_signal(_stored_texts(row), row.get("protocol"), allowlist)


def _story_tied(story, allowlist):
    """vet.tied_person_signal on a stored news story: its stored texts (sources, facts) and any actor the allowlist
    vets; a redaction placeholder is read as the actor too (_stored_tied)."""
    actors = [a for a in story.get("actors") or () if isinstance(a, str) and vet.vet_name(a, allowlist)]
    if not actors:
        return False
    texts = [s.get(k) for s in story.get("sources") or () if isinstance(s, dict)
             for k in ("title", "excerpt", "quote") if isinstance(s.get(k), str)]
    texts += [f.get("quote") for f in story.get("facts") or () if isinstance(f, dict) and isinstance(f.get("quote"), str)]
    return any(_stored_tied({"protocol": a, "sources": [{"title": t} for t in texts]}, allowlist) for a in actors)


def tie_key(row, allowlist=None):
    """(lane, allowlist spelling of the subject, date) of a row: the rows omit_tied_siblings takes together. The
    allowlist spelling, not the D6 vetting: a news-only row tied to a person takes a record-backed sibling with it."""
    return (row.get("lane") or "crypto", vet.vet_name(row.get("protocol"), allowlist),
            row.get("dateUtc") or row.get("firstSeenUtc"))


def tied_keys(rows, allowlist=None):
    """tie_key of every row whose allowlisted subject a stored text ties to a person (decision D1)."""
    return {tie_key(r, allowlist) for r in rows if isinstance(r, dict)
            and vet.vet_name(r.get("protocol"), allowlist) and _stored_tied(r, allowlist)}


def omit_tied_siblings(rows, keys, allowlist=None):
    """Repair round 7: a row omitted for a person signal tied to its allowlisted subject takes the same day's other rows
    of its lane with the same canonical subject with it (two items about one event that did not cluster: the
    neutral one would publish the nickname). Marked publicOmit "personRecord"; a narrowing, no new text rule."""
    for row in rows:
        if isinstance(row, dict) and not row.get("publicOmit") and vet.vet_name(row.get("protocol"), allowlist) \
                and tie_key(row, allowlist) in keys:
            row["publicOmit"] = "personRecord"


def _named_before_d6(stored_id, names, ctx, category=None):
    """The stored id is the slug of allowlisted names (the id form a row or story had before decision D6)."""
    names = [vet.vet_name(n, ctx.allowlist) for n in names or () if isinstance(n, str)]
    if not names or not all(names) or not isinstance(stored_id, str):
        return False
    if category is None:
        return not NEUTRAL_INCIDENT_RE.match(stored_id) and _incident_id_ok(stored_id, " and ".join(names))
    return not NEUTRAL_STORY_RE.match(stored_id) and _story_id_ok(stored_id, names, category)


def _run_stamp(doc):
    return str(doc.get("runDate") or "").replace("-", "")


def _neutral_counter(ids, pattern):
    nums = [int(m.group(1)) for i in ids for m in [re.match(pattern, i or "")] if m]
    return max(nums, default=0)


def _incident_id_ok(iid, subject):
    if not isinstance(iid, str):
        return False
    if NEUTRAL_INCIDENT_RE.match(iid) or NEUTRAL_LISTED_RE.match(iid):
        return True
    return bool(subject and re.fullmatch(rf"(?:\d{{4}}-\d{{2}}-\d{{2}}|undated)-{re.escape(slugify(subject))}(?:-\d+)?",
                                         iid))


def story_slug(actors, category):
    base = "-".join(slugify(a) for a in actors[:2])
    return slugify(f"{base}-{category}") if base else None


def _story_id_ok(sid, actors, category):
    if not isinstance(sid, str):
        return False
    if NEUTRAL_STORY_RE.match(sid):
        return True
    slug = story_slug(actors, category) if actors else None
    return bool(slug and re.fullmatch(rf"g-\d{{4}}-\d{{2}}-\d{{2}}-{re.escape(slug)}(?:-\d+)?", sid))


_RECORD_TITLE = vet.RECORD_TITLE


def _record_names_ok(row):
    """Rule 0 on the raw name of every tracker record in the row (read from the record entry's stored title): a record
    "Zentrix (Quorrin Vexley)" clusters under "Zentrix", but its own name fails the shape gate, so the row is withheld.
    A record entry whose stored title is not in the trackers' form fails too (it was redacted or changed)."""
    for s in row.get("sources") or ():
        if not isinstance(s, dict) or not (s.get("kind") == "structured" or s.get("tracker")) or not s.get("title"):
            continue
        match = _RECORD_TITLE.match(str(s["title"]))
        if not match or not vet.shape_ok(match.group(1)):
            return False
    return True


def _sources_speak_of_person(row, subject):
    """Any stored source in the person-record form, or whose stored title, excerpt or quote speaks of a person
    (vet.text_speaks_of_person): with a subject the allowlist does not vet, the row is a person row."""
    for s in row.get("sources") or ():
        if not isinstance(s, dict):
            continue
        if s.get("textWithheld") == "person-subject record":
            return True
        text = " ".join(str(s.get(k)) for k in ("title", "excerpt", "lead", "quote", "qualifier")
                        if isinstance(s.get(k), str))
        if vet.text_speaks_of_person(text, subject, str(s.get("title") or "")):
            return True
    return bool(row.get("personRisk"))


def _vetted_subject(row, ctx, legacy_ok=True):
    """(canonical subject, vet.BASIS) or (None, None): decision D6 recomputed from the stored row by the one helper
    (vet.public_subject: a structured organisation record backs the allowlisted subject, and no stored text ties a
    person to it). A stored vetting is never trusted. Every tracker record of the row must pass rule 0 under its own
    name (_record_names_ok); a listed lead whose words were withheld and that carries no vetting names nothing."""
    if not _record_names_ok(row):
        return None, None
    if "subjectVetted" not in row and not legacy_ok:
        return None, None
    subject = vet.public_subject(row, ctx.allowlist)
    if subject and vet.subject_ok(subject, vet.BASIS, ctx.allowlist):
        return subject, vet.BASIS
    return None, None


def _change_kinds(changes, general_lane=False):
    kinds = []
    for change in changes or ():
        change = str(change)
        if general_lane:
            kind = next((k for k in ("status", "stage", "outcome") if change.startswith(k + " ")), "figure")
        elif change.startswith("status "):
            kind = "status"
        elif change.startswith("type "):
            kind = "type"
        elif change.startswith("new figure"):
            kind = "figure-new"
        else:
            kind = "figure-changed"
        if kind not in kinds:
            kinds.append(kind)
    return kinds


def _score(out, pattern, score, ctx):
    score = score if isinstance(score, dict) else {}
    out["score"] = {}
    _put(out["score"], f"{pattern}.score", "total", score.get("total"), ctx)
    factors = {}
    keys = VOCAB[KEY_VOCAB[f"{pattern}.score.factors.*"]]
    for name, f in (score.get("factors") or {}).items():
        if name not in keys or not isinstance(f, dict):
            continue
        row = {}
        for k in ("points", "value", "weight", "basis"):
            if f.get(k) is not None and f"{pattern}.score.factors.*.{k}" in FIELDS:
                _put(row, f"{pattern}.score.factors.*", k, f[k], ctx)
        factors[name] = row
    out["score"]["factors"] = factors


def _short_ready(out, pattern, value, ctx):
    value = value if isinstance(value, dict) else {}
    out["shortReady"] = {}
    _put(out["shortReady"], f"{pattern}.shortReady", "ready", value.get("ready"), ctx)
    _put_list(out["shortReady"], f"{pattern}.shortReady", "missing", value.get("missing"), ctx)


def _source_entry(s, pattern, ctx):
    sid = s.get("id")
    if sid not in ctx.sources:
        return None
    row = {"id": sid}
    p = f"{pattern}.sources[]"
    _put(row, p, "ref", cluster.article_ref(s), ctx)
    _put(row, p, "tier", s.get("tier"), ctx)
    _put(row, p, "kind", s.get("kind"), ctx)
    _put(row, p, "publisher", ctx.sources[sid].get("name"), ctx)
    _put(row, p, "publishedUtc", s.get("publishedUtc"), ctx)
    for key in ("eventDate", "eventDateFrom", "carriedFrom", "vote"):
        if s.get(key) is not None:
            _put(row, p, key, s[key], ctx)
    for key in ("tracker", "roundup", "listedReport", "carried"):
        if key in s:
            _put(row, p, key, bool(s[key]), ctx)
    _put(row, p, "hedged", bool(s.get("hedge")), ctx)
    return row


def _put_subject(out, pattern, subject, basis, ctx):
    """subject, subjectBasis and subjectWithheld; True when the subject is published."""
    if subject:
        out["subjectBasis"] = basis
        _put(out, pattern, "subject", subject, ctx)
        if "subject" in out:
            out["subjectWithheld"] = False
            return True
        out.pop("subjectBasis")
    out["subjectWithheld"] = True
    return False


def _incident(inc, pattern, new_id, subject, basis, allow_chains, ctx):
    out = {}
    _put(out, pattern, "id", new_id, ctx)
    _put_subject(out, pattern, subject, basis, ctx)
    for key in ("lane", "type", "status", "dateUtc", "firstSeenUtc", "evergreenTopic", "mechanismStatus"):
        if key in inc:
            _put(out, pattern, key, inc[key], ctx)
    for key in ("mechanismKnown", "userSide", "subjectKnown"):
        if key in inc:
            _put(out, pattern, key, bool(inc[key]), ctx)
    # P1: only the chains a tracker on vet.ORGANISATION_TRACKERS lists in its own record field; the chains the full file
    # read from an article's text stay there (clustering), so a row with no such record publishes chains []
    _put_list(out, pattern, "chains", [c for c in vet.record_chains(vet.records(inc)) if c in allow_chains], ctx)
    note = inc.get("mechanismNote")
    if isinstance(note, dict) and note.get("sourceId"):
        _put(out, pattern, "mechanismBy", note["sourceId"], ctx)
    _short_ready(out, pattern, inc.get("shortReady"), ctx)
    _score(out, pattern, inc.get("score"), ctx)
    sources, losses = history_mod._with_refs(inc)
    out["reportedLosses"] = []
    for e in losses:
        if e.get("by") not in ctx.sources:
            continue
        row = {}
        p = f"{pattern}.reportedLosses[]"
        for key in ("amountUsd", "by", "tier", "field", "ref"):
            _put(row, p, key, e.get(key), ctx)
        for key in ("includesPossible", "carried"):
            if key in e:
                _put(row, p, key, bool(e[key]), ctx)
        if "amountUsd" in row and "by" in row:
            out["reportedLosses"].append(row)
    out["sources"] = [r for r in (_source_entry(s, pattern, ctx) for s in sources) if r]
    return out


def _listed(entry, new_id, subject, basis, ctx):
    pattern = "listedOnly[]"
    out = {}
    _put(out, pattern, "id", new_id, ctx)
    if _put_subject(out, pattern, subject, basis, ctx):
        _put_list(out, pattern, "incidentRefs", entry.get("incidentRefs"), ctx)
    for key in ("lane", "type", "dateUtc", "listedUtc"):
        if key in entry:
            _put(out, pattern, key, entry[key], ctx)
    rows = []
    for s in entry.get("sources") or ():
        if not isinstance(s, dict) or s.get("id") not in ctx.sources:
            continue
        row = {"id": s["id"]}
        _put(row, f"{pattern}.sources[]", "tier", s.get("tier"), ctx)
        _put(row, f"{pattern}.sources[]", "publisher", ctx.sources[s["id"]].get("name"), ctx)
        if s.get("listedUtc"):
            _put(row, f"{pattern}.sources[]", "listedUtc", s["listedUtc"], ctx)
        rows.append(row)
    out["sources"] = rows
    return out


def _story(story, pattern, new_id, actors, incident_ids, ctx):
    out = {}
    _put(out, pattern, "id", new_id, ctx)
    for key in ("lane", "category", "categoryLabel", "stage", "stageLabel", "stageClass", "outcome", "status",
                "dateUtc", "firstRadarDate", "docRef"):
        if key in story:
            _put(out, pattern, key, story[key], ctx)
    for key in ("followUp", "actorsKnown"):
        if key in story:
            _put(out, pattern, key, bool(story[key]), ctx)
    _put_list(out, pattern, "actors", actors, ctx)
    withheld = not actors or len(out["actors"]) != len(actors)
    if withheld:
        out["actors"] = []
    out["actorsWithheld"] = withheld
    _put_list(out, pattern, "relatedIds", story.get("relatedIds"), ctx)   # remapped and filtered by the caller
    _put_list(out, pattern, "relatedIncidentIds", [incident_ids.get(i) for i in story.get("relatedIncidentIds") or ()
                                                   if incident_ids.get(i)], ctx)
    history = []
    for h in story.get("stageHistory") or ():
        if not isinstance(h, dict):
            continue
        row = {}
        for key in ("stage", "radarDate", "publishedUtc", "sourceId"):
            if h.get(key) is not None:
                _put(row, f"{pattern}.stageHistory[]", key, h[key], ctx)
        if "stage" in row:
            history.append(row)
    out["stageHistory"] = history
    by_source = []
    for b in story.get("stageBySource") or ():
        if isinstance(b, dict) and b.get("sourceId") in ctx.sources:
            row = {"sourceId": b["sourceId"]}
            _put(row, f"{pattern}.stageBySource[]", "stage", b.get("stage"), ctx)
            by_source.append(row)
    out["stageBySource"] = by_source
    timing = story.get("timing")
    if isinstance(timing, dict) and "stated" in timing:
        out["timing"] = {}
        _put(out["timing"], f"{pattern}.timing", "stated", bool(timing["stated"]), ctx)
    reach = story.get("reach")
    if isinstance(reach, dict):
        out["reach"] = {}
        _put(out["reach"], f"{pattern}.reach", "value", reach.get("value"), ctx)
    if isinstance(story.get("score"), dict):
        _score(out, pattern, story["score"], ctx)
    elif isinstance(story.get("score"), (int, float)):
        out["score"] = {}
        _put(out["score"], f"{pattern}.score", "total", story["score"], ctx)
    if isinstance(story.get("shortReady"), dict):
        _short_ready(out, pattern, story["shortReady"], ctx)
    rows = []
    for s in story.get("sources") or ():
        if not isinstance(s, dict) or s.get("id") not in ctx.sources:
            continue
        row = {"id": s["id"]}
        p = f"{pattern}.sources[]"
        _put(row, p, "ref", cluster.article_ref(s), ctx)
        _put(row, p, "publisher", ctx.sources[s["id"]].get("name"), ctx)
        for key in ("tier", "kind", "category", "stage", "publishedUtc", "carriedFrom"):
            if s.get(key) is not None:
                _put(row, p, key, s[key], ctx)
        for key in ("votes", "onRecord", "independent", "carried"):
            if key in s:
                _put(row, p, key, bool(s[key]), ctx)
        rows.append(row)
    out["sources"] = rows
    if not withheld:
        _put_list(out, pattern, "jurisdictions", story.get("jurisdictions"), ctx)
        keys = story.get("keys") or {}
        out["keys"] = {}
        # only the story's own published actors (D6: an organisation named in its text is never public by itself)
        _put_list(out["keys"], f"{pattern}.keys", "orgs", [o for o in (vet.vet_name(o, ctx.allowlist) for o in keys.get("orgs") or ()
                                                                       if isinstance(o, str)) if o in actors], ctx)
        _put_list(out["keys"], f"{pattern}.keys", "authorities", keys.get("authorities"), ctx)
        figures = []
        for f in story.get("figures") or ():
            if not isinstance(f, dict) or f.get("by") not in ctx.sources:
                continue
            row = {}
            p = f"{pattern}.figures[]"
            for key in ("amount", "currency", "role", "qualifier", "bound", "by", "tier", "field"):
                _put(row, p, key, f.get(key), ctx)
            _put(row, p, "ref", cluster.article_ref(f), ctx)
            if "amount" in row and "by" in row:
                figures.append(row)
        out["figures"] = figures
    return out


def public_doc(full, sources_cfg, allowlist=None, omit_ids=()):
    """The public copy of a full radar doc (zoora-security/radar-public@1). Never mutates full.

    omit_ids: {id: "personRisk" | "personRecord"} (or a set, read as personRecord) of the incidents and listed leads
    the pipeline knows to be about a person (spec 2.2: person risk, or a person's tracker record as a member); a full file
    re-projected without them is checked by its stored rows instead (personRisk, the person-record entry forms)."""
    ctx = _Ctx(sources_cfg, allowlist)
    if not isinstance(full, dict) or full.get("schema") != SCHEMA:
        raise PublishError("not a full radar file (schema)")
    omit_ids = dict(omit_ids) if isinstance(omit_ids, dict) else {i: "personRecord" for i in omit_ids or ()}
    stamp = _run_stamp(full)
    out = {"schema": PUBLIC_SCHEMA, "fullSchema": SCHEMA}
    for key in ("radarVersion", "parserVersion", "runDate", "generatedUtc", "mode", "httpRequests"):
        _put(out, "", key, full.get(key), ctx)
    out["historyEligible"] = full.get("mode") == "live"
    window = full.get("window") or {}
    out["window"] = {}
    for key in ("freshFrom", "freshTo", "days", "lookbackDays", "clusterLookbackDays"):
        if key in window:
            _put(out["window"], "window", key, window[key], ctx)
    out["scoring"] = {}
    _put_map(out["scoring"], "scoring", "weights", (full.get("scoring") or {}).get("weights"), ctx)

    omitted = {k: 0 for k in OMITTED_KEYS}
    allow_chains = ctx.entries("chains")
    incident_ids = {}      # full id -> public id (omitted rows absent)
    groups = {"top": [], "alsoSeen": []}
    all_rows = [(g, inc) for g in ("top", "alsoSeen") for inc in full.get(g) or () if isinstance(inc, dict)]
    listed_rows = [e for e in full.get("listedOnly") or () if isinstance(e, dict)]
    taken = [inc.get("id") for _, inc in all_rows]
    next_n = _neutral_counter(taken, rf"^(?:\d{{4}}-\d{{2}}-\d{{2}}|undated)-w{stamp}-(\d+)(?:-\d+)?$")
    omitted_rows, kept_rows = [], []
    tied = tied_keys([inc for _, inc in all_rows], ctx.allowlist)
    for group, inc in all_rows:
        why = "personRisk" if inc.get("personRisk") else omit_ids.get(inc.get("id")) or stored_person_row(inc, ctx.allowlist)
        if not why and vet.vet_name(inc.get("protocol"), ctx.allowlist) and tie_key(inc, ctx.allowlist) in tied:
            why = "personRecord"    # a sibling of a row omitted for a D1 tie (omit_tied_siblings, repair round 7)
        if why:
            omitted[why] += 1
            omitted_rows.append(inc)
            continue
        subject, basis = _vetted_subject(inc, ctx)
        new_id = inc.get("id")
        if not _incident_id_ok(new_id, subject) or NEUTRAL_LISTED_RE.match(str(new_id)):
            new_id = None
        kept_rows.append([group, inc, new_id, subject, basis])
    # a full file written before decision D6 holds rows whose id is the slug of an allowlisted subject that no record
    # backs: they get their neutral numbers after every other row, so a neutral id this day already published keeps its
    # number (the order of the rows is unchanged)
    for row in sorted(kept_rows, key=lambda r: _named_before_d6(r[1].get("id"), [r[1].get("protocol")], ctx)):
        if row[2] is None:
            next_n += 1
            row[2] = f"{row[1].get('dateUtc') or row[1].get('firstSeenUtc') or 'undated'}-w{stamp}-{next_n}"
    for group, inc, new_id, subject, basis in kept_rows:
        incident_ids[inc.get("id")] = new_id
        groups[group].append(_incident(inc, f"{group}[]", new_id, subject, basis, allow_chains, ctx))
    out["top"], out["alsoSeen"] = groups["top"], groups["alsoSeen"]
    listed = []
    taken_listed = {}
    for entry in listed_rows:
        why = "personRisk" if entry.get("personRisk") else omit_ids.get(entry.get("id")) or stored_person_row(
            entry, ctx.allowlist)
        if why:
            omitted[why] += 1
            omitted_rows.append(entry)
            continue
        subject, basis = _vetted_subject(entry, ctx, legacy_ok=not entry.get("wordsWithheld"))
        new_id = entry.get("id")
        if not _incident_id_ok(new_id, subject) or NEUTRAL_INCIDENT_RE.match(str(new_id)) or new_id in incident_ids.values():
            day = entry.get("listedUtc") or "undated"
            if day not in taken_listed:
                taken_listed[day] = _neutral_counter([e.get("id") for e in listed_rows],
                                                     rf"^listed-{re.escape(day)}-(\d+)(?:-\d+)?$")
            taken_listed[day] += 1
            new_id = f"listed-{day}-{taken_listed[day]}"
        listed.append(_listed(entry, new_id, subject, basis, ctx))
    out["listedOnly"] = listed

    out["laneTop"] = {}
    for lane in ("crypto", "ai"):
        _put_list(out["laneTop"], "laneTop", lane, [incident_ids[i] for i in (full.get("laneTop") or {}).get(lane) or ()
                                                    if i in incident_ids], ctx)
    corrections = []
    for c in full.get("corrections") or ():
        if isinstance(c, dict) and c.get("incidentId") in incident_ids:
            row = {}
            _put(row, "corrections[]", "incidentId", incident_ids[c["incidentId"]], ctx)
            _put(row, "corrections[]", "previousRadarDate", c.get("previousRadarDate"), ctx)
            _put_list(row, "corrections[]", "changeKinds", _change_kinds(c.get("changes")), ctx)
            corrections.append(row)
    out["corrections"] = corrections
    _put_list(out, "", "seenRecordRefs", _seen_refs(full, omitted_rows, ctx.allowlist), ctx)

    feed_rows = []
    for s in full.get("sources") or ():
        if not isinstance(s, dict) or s.get("id") not in ctx.sources:
            continue
        row = {"id": s["id"]}
        _put(row, "sources[]", "name", ctx.sources[s["id"]].get("name"), ctx)
        for key in ("tier", "lane", "kind", "status", "items", "relevant", "incidentItems", "heldForOwner"):
            if s.get(key) is not None:
                _put(row, "sources[]", key, s[key], ctx)
        _put_map(row, "sources[]", "relevantByLane", s.get("relevantByLane"), ctx)
        _put(row, "sources[]", "warningCount", len(s.get("warnings") or ()), ctx)
        feed_rows.append(row)
    out["sources"] = feed_rows

    hist = full.get("history") or {}
    out["history"] = {}
    _put_list(out["history"], "history", "files", hist.get("files"), ctx)
    if "previousIncidents" in hist:
        _put(out["history"], "history", "previousIncidents", hist["previousIncidents"], ctx)
    _put(out, "", "warningCount", len(full.get("warnings") or ()), ctx)

    held_codes = {}
    for row in full.get("ownerReview") or ():
        code = row.get("held") if isinstance(row, dict) and row.get("held") in VOCAB["heldCode"] else "other"
        held_codes[code] = held_codes.get(code, 0) + 1
        if str(code).startswith("person-"):
            omitted["personHeld"] += 1
    reasons = {}
    for row in full.get("unclustered") or ():
        code = cluster.unclustered_code(row.get("reason")) if isinstance(row, dict) else "other"
        reasons[code] = reasons.get(code, 0) + 1

    block = full.get("general")
    if isinstance(block, dict) and str(block.get("schema") or "").startswith(GENERAL_SCHEMA):
        out["general"] = _general(block, full, ctx, incident_ids, omitted, stamp)

    counts = {}
    for key in COUNT_KEYS:
        if isinstance((full.get("counts") or {}).get(key), int):
            _put(counts, "counts", key, full["counts"][key], ctx)
    _put_map(counts, "counts", "candidatesByLane", (full.get("counts") or {}).get("candidatesByLane"), ctx)
    _put_map(counts, "counts", "unclusteredByReason", reasons, ctx)
    _put_map(counts, "counts", "ownerReviewByHeld", held_codes, ctx)
    _put_map(counts, "counts", "publicOmitted", omitted, ctx)
    out["counts"] = counts
    return out


def _person_shaped_days(full):
    """{(tracker source id, record date)} of the person-shaped records in the full file's seenRecordKeys
    (vet.person_shaped): their refs are left out of the public copy, by date, since the key has no amount."""
    prefix = {"defillama": "defillama-hacks", "slowmist": "slowmist-hacked"}
    out = set()
    for key in full.get("seenRecordKeys") or ():
        match = re.match(r"^([a-z]+):(.+)@(\d{4}-\d{2}-\d{2})$", key) if isinstance(key, str) else None
        if match and match.group(1) in prefix and vet.person_shaped(match.group(2)):
            out.add((prefix[match.group(1)], match.group(3)))
    return out


def _seen_refs(full, omitted_rows=(), allowlist=None):
    # a person-shaped record's ref resolves online to its name (repair round 2): every ref of its tracker and date is
    # left out (over-caution: a same-day record of that tracker looks new again on public history); so is every ref of
    # a row the public copy omits as about a person (P4, repair round 3)
    person_days = _person_shaped_days(full)
    omitted_refs = set()
    for row in omitted_rows:
        sources, losses = history_mod._with_refs(row)
        if row.get("protocol") and vet.record_vetted(row["protocol"], vet.records(row), allowlist) \
                and not _stored_tied(row, allowlist):
            # a record-backed organisation's row (D6(a)): only its person's records (an old organisation incident never
            # looks new again); any other omitted row loses every ref (vet.subject_may_be_person in the run)
            sources = [s for s in sources if _person_record_row({"sources": [s]})
                       or ((s.get("kind") == "structured" or s.get("tracker")) and _stored_record_signal(s, allowlist))]
            losses = []
        omitted_refs |= {cluster.article_ref(e) for e in list(sources) + list(losses)} - {None}

    # a "$na" ref (a full file from before refs) stands for any record of its tracker and date: it goes when an
    # omitted row has a record of that tracker and date, and an omitted "$na" ref takes every ref of its tracker and date
    omitted_ids = {cluster.ref_identity(r) for r in omitted_refs if cluster.RECORD_REF_RE.match(r)}
    omitted_na = {cluster.ref_identity(r) for r in omitted_refs if cluster._ref_na(r)}

    def keep(ref):
        if ref in omitted_refs:
            return False
        match = cluster.RECORD_REF_RE.match(ref)
        if not match:
            return True
        if match.group(1) in omitted_na or (match.group(2) == "na" and match.group(1) in omitted_ids):
            return False
        sid, day = match.group(1).split("@")
        return (sid, day) not in person_days

    refs = [r for r in full.get("seenRecordRefs") or () if isinstance(r, str) and keep(r)]
    if "seenRecordRefs" in full:
        return refs
    # a full file from before refs: "<tracker>:<record name>@<date>" keys become "$na" refs (refs_equal matches them);
    # a person's record key ("<tracker>:person-...") is left out
    prefix = {"defillama": "defillama-hacks", "slowmist": "slowmist-hacked"}
    for key in full.get("seenRecordKeys") or ():
        match = re.match(r"^([a-z]+):(.+)@(\d{4}-\d{2}-\d{2})$", key) if isinstance(key, str) else None
        if match and match.group(1) in prefix and not match.group(2).startswith("person"):
            ref = cluster.record_ref(prefix[match.group(1)], match.group(3), None)
            if ref and ref not in refs and keep(ref):
                refs.append(ref)
    return refs


def _general(block, full, ctx, incident_ids, omitted, stamp):
    out = {}
    _put(out, "general", "schema", GENERAL_SCHEMA, ctx)
    _put(out, "general", "lane", block.get("lane"), ctx)
    window = block.get("window") or {}
    out["window"] = {}
    for key in ("freshFrom", "freshTo", "days", "lookbackDays"):
        if key in window:
            _put(out["window"], "general.window", key, window[key], ctx)
    counts = {}
    raw = block.get("counts") or {}
    for key in GENERAL_COUNT_KEYS:
        if isinstance(raw.get(key), int):
            _put(counts, "general.counts", key, raw[key], ctx)
    for key in ("byCategory", "heldByReason", "excluded"):
        _put_map(counts, "general.counts", key, raw.get(key), ctx)
    out["counts"] = counts
    hist = block.get("history") or {}
    out["history"] = {}
    _put_list(out["history"], "general.history", "files", hist.get("files"), ctx)
    if "previousStories" in hist:
        _put(out["history"], "general.history", "previousStories", hist["previousStories"], ctx)
    rows = []
    for s in block.get("sources") or ():
        if isinstance(s, dict) and s.get("id") in ctx.sources:
            row = {"id": s["id"]}
            for key in ("items", "kept", "excluded"):
                if key in s:
                    _put(row, "general.sources[]", key, s[key], ctx)
            rows.append(row)
    out["sources"] = rows
    for held in block.get("held") or ():
        if isinstance(held, dict) and str(held.get("reason") or "").startswith("person-"):
            omitted["personHeld"] += 1

    stories = [("stories", s) for s in block.get("stories") or () if isinstance(s, dict)]
    stories += [("singles", s) for s in block.get("singles") or () if isinstance(s, dict)]
    next_n = _neutral_counter([s.get("id") for _, s in stories],
                              rf"^g-\d{{4}}-\d{{2}}-\d{{2}}-[a-z]+-w{stamp}-(\d+)(?:-\d+)?$")
    story_ids, kept = {}, []
    for group, story in stories:
        if story.get("personRisk"):
            omitted["personRisk"] += 1
            continue
        if story.get("publicOmit") in OMITTED_KEYS or _story_tied(story, ctx.allowlist):
            # decision D1 on the news lane (repair round 7): an allowlisted actor a stored text ties to a person
            omitted[story.get("publicOmit") if story.get("publicOmit") in OMITTED_KEYS else "personRecord"] += 1
            continue
        # decision D6, recomputed from the stored story (a stored actorsVetted is never trusted): every actor needs a
        # structured organisation record among the story's own sources; the news lane's stories have none
        ok, actors = vet.vet_actors([a for a in story.get("actors") or () if isinstance(a, str)],
                                    bool(story.get("personRisk")), ctx.allowlist, vet.records(story))
        if not ok or not all(vet.is_allowlist_string(a, ctx.allowlist) for a in actors):
            actors = []
        new_id = story.get("id")
        if not _story_id_ok(new_id, actors, story.get("category")):
            new_id = None
        kept.append([group, story, new_id, actors])
    # as for incidents: a story named before D6 is numbered after every other one (published numbers stay)
    for row in sorted(kept, key=lambda r: _named_before_d6(r[1].get("id"), r[1].get("actors"), ctx, r[1].get("category"))):
        if row[2] is None:
            next_n += 1
            row[2] = f"g-{row[1].get('dateUtc')}-{row[1].get('category')}-w{stamp}-{next_n}"
    for group, story, new_id, actors in kept:
        story_ids[story.get("id")] = new_id
    out["stories"], out["singles"] = [], []
    for group, story, new_id, actors in kept:
        row = _story(dict(story, relatedIds=[story_ids[i] for i in story.get("relatedIds") or () if i in story_ids]),
                     f"general.{group}[]", new_id, actors, incident_ids, ctx)
        out[group].append(row)
    _put_list(out, "general", "top", [story_ids[i] for i in block.get("top") or () if i in story_ids], ctx)
    corrections = []
    for c in block.get("corrections") or ():
        if isinstance(c, dict) and c.get("storyId") in story_ids:
            row = {}
            _put(row, "general.corrections[]", "storyId", story_ids[c["storyId"]], ctx)
            _put(row, "general.corrections[]", "previousRadarDate", c.get("previousRadarDate"), ctx)
            _put(row, "general.corrections[]", "correctionCandidate", bool(c.get("correctionCandidate")), ctx)
            _put_list(row, "general.corrections[]", "changeKinds", _change_kinds(c.get("changes"), True), ctx)
            corrections.append(row)
    out["corrections"] = corrections
    return out


# ---------------------------------------------------------------- the hard backstop

def _prefixes():
    out = set()
    for path in FIELDS:
        parts = path.split(".")
        for n in range(1, len(parts)):
            out.add(".".join(parts[:n]))
    return out


_PREFIXES = _prefixes()


def _walk(value, path, problems, ctx, parent):
    if isinstance(value, dict):
        star = f"{path}.*" if path else "*"
        is_map = star in KEY_VOCAB or any(p == star or p.startswith(star + ".") for p in FIELDS)
        for key, child in value.items():
            if is_map:
                vocab = KEY_VOCAB.get(star)
                if vocab is None or key not in VOCAB[vocab]:
                    problems.append(f"{star}: key not in its vocabulary")
                    continue
                child_path = star
            else:
                child_path = f"{path}.{key}" if path else key
            if child_path not in FIELDS and child_path not in _PREFIXES and f"{child_path}[]" not in FIELDS \
                    and not any(p.startswith(child_path + "[]") for p in FIELDS):
                problems.append(f"{child_path}: not in the public field table")
                continue
            _walk(child, child_path, problems, ctx, value)
        return
    if isinstance(value, list):
        item_path = f"{path}[]"
        for item in value:
            if isinstance(item, (dict, list)):
                if isinstance(item, list) or item_path in FIELDS:
                    problems.append(f"{item_path}: wrong shape")
                    continue
                _walk(item, item_path, problems, ctx, parent)
            else:
                validator = FIELDS.get(item_path)
                if validator is None or not check(validator, item, parent, ctx):
                    problems.append(f"{item_path}: {'not in the public field table' if validator is None else validator}")
        return
    validator = FIELDS.get(path)
    if validator is None:
        problems.append(f"{path}: not in the public field table")
    elif not check(validator, value, parent, ctx):
        problems.append(f"{path}: {validator}")


def validate_public(doc, sources_cfg=None, allowlist=None):
    """Every problem of a public doc, as "<path pattern>: <rule>" (never a value). An empty list means it passes."""
    if sources_cfg is None:
        sources_cfg = load_sources_cfg()
    ctx = _Ctx(sources_cfg, allowlist)
    problems = []
    if not isinstance(doc, dict) or doc.get("schema") != PUBLIC_SCHEMA:
        return ["schema: not the public radar schema"]
    _walk(doc, "", problems, ctx, None)
    if not problems:
        # the cross-check assumes the shapes the walk checked (a number under laneTop.<lane> is reported, not raised)
        problems.extend(_cross_check(doc))
    return list(dict.fromkeys(problems))


def _has_organisation_tracker(row):
    """The public row lists a source of a tracker on vet.ORGANISATION_TRACKERS (the backstop of D6: the field-level
    evidence itself, the record's name and category, stays in the full file)."""
    return any(isinstance(s, dict) and s.get("id") in vet.ORGANISATION_TRACKERS and s.get("kind", "structured") == "structured"
               for s in row.get("sources") or ())


def _cross_check(doc):
    problems = []
    incidents = [(f"{g}[]", i) for g in ("top", "alsoSeen", "listedOnly") for i in doc.get(g) or () if isinstance(i, dict)]
    ids = [i.get("id") for _, i in incidents]
    if len(ids) != len(set(ids)):
        problems.append("top[].id: duplicate incident id")
    for pattern, inc in incidents:
        subject = inc.get("subject")
        if ("subjectBasis" in inc) != (subject is not None):
            problems.append(f"{pattern}.subjectBasis: only with a subject")
        if inc.get("subjectWithheld") is not (subject is None):
            problems.append(f"{pattern}.subjectWithheld: must say whether the subject is published")
        if not _incident_id_ok(inc.get("id"), subject):
            problems.append(f"{pattern}.id: neither a neutral id nor the slug of its own published subject")
        if inc.get("incidentRefs") and subject is None:
            problems.append(f"{pattern}.incidentRefs: only with a published subject")
        if subject is not None and not _has_organisation_tracker(inc):
            problems.append(f"{pattern}.subject: no structured organisation record among its sources (D6)")
        if inc.get("chains") and not _has_organisation_tracker(inc):
            problems.append(f"{pattern}.chains: no structured organisation record among its sources (P1)")
    known = set(ids)
    for lane, refs in (doc.get("laneTop") or {}).items():
        for ref in refs or ():
            if ref not in known:
                problems.append(f"laneTop.{lane}[]: unknown incident id")
    for c in doc.get("corrections") or ():
        if c.get("incidentId") not in known:
            problems.append("corrections[].incidentId: unknown incident id")
    block = doc.get("general")
    if isinstance(block, dict):
        stories = [(f"general.{g}[]", s) for g in ("stories", "singles") for s in block.get(g) or () if isinstance(s, dict)]
        story_ids = [s.get("id") for _, s in stories]
        if len(story_ids) != len(set(story_ids)):
            problems.append("general.stories[].id: duplicate story id")
        for pattern, s in stories:
            actors = s.get("actors") or []
            if s.get("actorsWithheld") is not (not actors):
                problems.append(f"{pattern}.actorsWithheld: must say whether the actors are published")
            if actors and not _has_organisation_tracker(s):
                problems.append(f"{pattern}.actors: no structured organisation record among its sources (D6)")
            if s.get("actorsWithheld") and any(k in s for k in ("jurisdictions", "keys", "figures")):
                problems.append(f"{pattern}: names or figures of a story whose actors are withheld")
            if not _story_id_ok(s.get("id"), actors, s.get("category")):
                problems.append(f"{pattern}.id: neither a neutral id nor the slug of its own published actors")
            for ref in s.get("relatedIds") or ():
                if ref not in story_ids:
                    problems.append(f"{pattern}.relatedIds[]: unknown story id")
            for ref in s.get("relatedIncidentIds") or ():
                if ref not in known:
                    problems.append(f"{pattern}.relatedIncidentIds[]: unknown incident id")
        for ref in block.get("top") or ():
            if ref not in story_ids:
                problems.append("general.top[]: unknown story id")
        for c in block.get("corrections") or ():
            if c.get("storyId") not in story_ids:
                problems.append("general.corrections[].storyId: unknown story id")
    return problems


# ---------------------------------------------------------------- files

def load_sources_cfg(path=DEFAULT_SOURCES):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def _same_dir(a, b):
    return os.path.realpath(a) == os.path.realpath(b)


def write_public(doc, public_dir, sources_cfg=None, allowlist=None, omit_ids=(), full_dir=None):
    """Project, validate (the hard backstop) and write <public_dir>/<runDate>.json. Returns (path, public doc). A
    validation failure writes nothing and raises PublishError naming the paths only."""
    if full_dir and _same_dir(full_dir, public_dir):
        raise PublishError("the public radar copy never goes in the full file's directory")
    if sources_cfg is None:
        sources_cfg = load_sources_cfg()
    public = public_doc(doc, sources_cfg, allowlist, omit_ids)
    problems = validate_public(public, sources_cfg, allowlist)
    # repair round 4: the independent string walk (string_problems) backs up the field table at write time too
    problems += [f"{p}: not vocabulary or structure (independent check)" for p in string_problems(public, sources_cfg, allowlist)]
    if problems:
        raise PublishError("the public radar copy failed validation: " + "; ".join(problems[:8]))
    os.makedirs(public_dir, exist_ok=True)
    path = os.path.join(public_dir, f"{public['runDate']}.json")
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(json.dumps(public, ensure_ascii=True, indent=2) + "\n")
    os.replace(tmp, path)
    return path, public


def publish(date, full_dir=DEFAULT_FULL, public_dir=DEFAULT_PUBLIC, sources_path=DEFAULT_SOURCES):
    """Re-project an existing full file (migration, an allowlist edit). Returns the public path."""
    if _same_dir(full_dir, public_dir):
        raise PublishError("the public directory must not be the full file's directory")
    path = os.path.join(full_dir, f"{date}.json")
    with open(path, encoding="utf-8") as fh:
        doc = json.load(fh)
    out, _ = write_public(doc, public_dir, load_sources_cfg(sources_path), full_dir=full_dir)
    # repair round 4: the readers of the full file (daily --pick, prepare, the weekly) exclude a row about a person by
    # its publicOmit mark, which only a radar run writes. A re-projected full file (a migration, an allowlist edit) gets
    # the mark here for every row the public copy just omitted, so every reader sees exactly what the public copy left
    # out. Only this local, gitignored file is rewritten; a row's existing mark is never removed.
    if mark_omitted(doc):
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(doc, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        os.replace(tmp, path)
    return out


def mark_omitted(doc, allowlist=None):
    """Set publicOmit on every row of a full doc that stored_person_row omits from the public copy (and that has no mark
    yet). Returns the number of rows marked."""
    marked = 0
    for group in ("top", "alsoSeen", "listedOnly"):
        for row in doc.get(group) or ():
            if not isinstance(row, dict) or row.get("publicOmit") in OMITTED_KEYS:
                continue
            why = stored_person_row(row, allowlist)
            if why:
                row["publicOmit"] = why
                marked += 1
    rows = [r for g in ("top", "alsoSeen") for r in doc.get(g) or () if isinstance(r, dict)]
    before = sum(1 for r in rows if r.get("publicOmit"))
    omit_tied_siblings(rows, tied_keys(rows, allowlist), allowlist)
    return marked + sum(1 for r in rows if r.get("publicOmit")) - before


def check_file(date, public_dir=DEFAULT_PUBLIC, sources_path=DEFAULT_SOURCES):
    """`publish --check`: the problems of the existing public JSON for date (nothing written). A subject or actor
    passes only as an exact allowlist string. D10: the file is parsed strictly (strictjson: no repeated key, no BOM,
    UTF-8 only, nothing after the document, no NaN or Infinity, no lone surrogate); a refusal names the rule only."""
    path = os.path.join(public_dir, f"{date}.json")
    try:
        doc = strictjson.load_file(path)
    except strictjson.StrictJsonError as err:
        return [f"not strict JSON (D10): {err}"]
    if isinstance(doc, dict) and doc.get("schema") == SCHEMA:
        return ["schema: a FULL radar file is in the public directory"]
    return validate_public(doc, load_sources_cfg(sources_path))


def named_ids(doc):
    """The NAMED ids of a public doc that are the slug of their own row's published subject (incidents, listed leads)
    or actors (stories). Neutral ids are not in it (string_ok accepts them by pattern)."""
    out = set()
    for g in ("top", "alsoSeen", "listedOnly"):
        for row in doc.get(g) or ():
            if isinstance(row, dict) and row.get("subject") and not NEUTRAL_INCIDENT_RE.match(str(row.get("id"))) \
                    and _incident_id_ok(row.get("id"), row.get("subject")):
                out.add(row["id"])
    block = doc.get("general") if isinstance(doc.get("general"), dict) else {}
    for g in ("stories", "singles"):
        for row in block.get(g) or ():
            if isinstance(row, dict) and row.get("actors") and not NEUTRAL_STORY_RE.match(str(row.get("id"))) \
                    and _story_id_ok(row.get("id"), row.get("actors"), row.get("category")):
                out.add(row["id"])
    return out


def string_ok(value, sources_cfg=None, allowlist=None, path=None, row=None, ids=frozenset()):
    """Is a string of a public file either from a closed vocabulary or of a strict structural form (test (a))?

    Field-aware: a named id passes only when it is in `ids` (named_ids of the doc: the slug of its own row's published
    subject or actors). A subject is an allowlist string ("actor" below); there is no record-shaped name (repair round
    3: rule 2 removed)."""
    ctx = _Ctx(sources_cfg if sources_cfg is not None else load_sources_cfg(), allowlist)
    if any(value in v for v in VOCAB.values()):
        return True
    names = {s.get("name") for s in ctx.sources.values()}
    for name in ("date", "utc", "fileName", "version", "docRef", "incidentRef", "sourceId", "ref", "recordRef",
                 "actor", "chain", "place", "agency"):
        if _one(name, value, None, ctx):
            return True
    if NEUTRAL_INCIDENT_RE.match(value) or NEUTRAL_LISTED_RE.match(value) or NEUTRAL_STORY_RE.match(value):
        return True
    return value in ids or value in names


def string_problems(doc, sources_cfg=None, allowlist=None):
    """The paths (patterns) of every string of a public doc that string_ok refuses in its place. Empty = passes."""
    ids = named_ids(doc)
    bad = []

    def walk(value, path, parent):
        if isinstance(value, dict):
            for k, v in value.items():
                walk(v, f"{path}.{k}" if path else k, value)
        elif isinstance(value, list):
            for v in value:
                walk(v, f"{path}[]", parent)
        elif isinstance(value, str) and not string_ok(value, sources_cfg, allowlist, path, parent, ids):
            bad.append(path)
    walk(doc, "", None)
    return bad
