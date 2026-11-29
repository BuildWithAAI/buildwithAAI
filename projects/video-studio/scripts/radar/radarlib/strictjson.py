"""Strict JSON (decision D10) for every public radar copy the radar reads: `publish --check` and the history reader.

json.load keeps only the LAST value of a repeated key, so a check of the parsed document would never see an earlier
value that the committed bytes still carry. Strict means, for the whole document at any depth: no repeated key in one
object (compared after escapes are decoded), nothing but white space after the document, no byte-order mark, valid
UTF-8 only, no NaN, Infinity or -Infinity (nor a number too large to be finite), no lone surrogate. A refusal names the
rule and, for a key, the key and its path; never a value. The same rules as scripts/news/lib/strict-json.ts.
"""
import json
import math
import re


class StrictJsonError(ValueError):
    """The rule a document breaks (one line, no value)."""


class _Repeated:
    """What the object hook returns for an object with a repeated key (found again by the walk, with its path)."""
    __slots__ = ("key",)

    def __init__(self, key):
        self.key = key


_IDENT = re.compile(r"^[A-Za-z_$][A-Za-z0-9_$]*$")
_SURROGATE = re.compile("[\ud800-\udfff]")


def _shown(key):
    s = json.dumps(key, ensure_ascii=True)
    return s if len(s) <= 60 else s[:56] + '..."'


def _step(key):
    """One step of a path, formatted only when a refusal is raised: .key, ["odd key"] or [index]."""
    if isinstance(key, int):
        return f"[{key}]"
    return f".{key}" if _IDENT.match(key) else f"[{_shown(key)}]"


def _path(chain):
    """The path text of a parent chain (None for the root, else (parent chain, key or index))."""
    steps = []
    while chain is not None:
        chain, key = chain
        steps.append(_step(key))
    return "$" + "".join(reversed(steps))


def _pairs(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            return _Repeated(key)
        out[key] = value
    return out


def _constant(name):
    raise StrictJsonError("NaN, Infinity or -Infinity")


def _float(text):
    value = float(text)
    if not math.isfinite(value):
        raise StrictJsonError("a number too large to be finite")
    return value


def _int(text):
    value = int(text)
    try:
        float(value)
    except OverflowError:
        raise StrictJsonError("a number too large to be finite") from None
    return value


def _walk(value, chain):
    # a decoded str holds a surrogate code point only from a lone \\uD8xx-\\uDFxx escape (an escaped pair is joined).
    # `chain` is the parent chain; the path text is built only when raising (verify13: building it for every element
    # made a deep copy with long keys cost far more than parsing it)
    if isinstance(value, _Repeated):
        raise StrictJsonError(f"repeated key {_shown(value.key)} at {_path((chain, value.key))} "
                              "(a parser keeps only the last value)")
    if isinstance(value, str):
        if _SURROGATE.search(value):
            raise StrictJsonError(f"a lone surrogate at {_path(chain)}")
    elif isinstance(value, dict):
        for key, item in value.items():
            if _SURROGATE.search(key):
                raise StrictJsonError(f"a lone surrogate at {_path(chain)} (a key)")
            _walk(item, (chain, key))
    elif isinstance(value, list):
        for i, item in enumerate(value):
            _walk(item, (chain, i))


def loads(data):
    """Parse bytes (or text) strictly. Raises StrictJsonError naming the rule."""
    if isinstance(data, (bytes, bytearray)):
        if data[:3] == b"\xef\xbb\xbf":
            raise StrictJsonError("a byte-order mark at the start")
        try:
            text = bytes(data).decode("utf-8")
        except UnicodeDecodeError:
            raise StrictJsonError("not valid UTF-8") from None
    else:
        text = data
    if text.startswith("\ufeff"):
        raise StrictJsonError("a byte-order mark at the start")
    try:
        doc = json.loads(text, object_pairs_hook=_pairs, parse_constant=_constant, parse_float=_float,
                         parse_int=_int)
    except json.JSONDecodeError as err:
        if err.msg == "Extra data":
            raise StrictJsonError(f"text after the JSON document (at character {err.pos})") from None
        raise StrictJsonError(f"not valid JSON: {err.msg} (at character {err.pos})") from None
    except RecursionError:
        raise StrictJsonError("nested too deeply") from None
    except ValueError as err:
        if isinstance(err, StrictJsonError):
            raise
        raise StrictJsonError("not valid JSON: a number out of range") from None
    try:
        _walk(doc, None)
    except RecursionError:
        raise StrictJsonError("nested too deeply") from None
    return doc


def load_file(path):
    """Read and parse a file strictly. Raises StrictJsonError("<path>: <rule>") or OSError."""
    with open(path, "rb") as fh:
        data = fh.read()
    try:
        return loads(data)
    except StrictJsonError as err:
        raise StrictJsonError(f"{path}: {err}") from None
