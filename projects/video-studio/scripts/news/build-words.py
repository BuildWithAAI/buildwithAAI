"""Build scripts/news/words.txt, the public-mode gate's closed vocabulary of ordinary English words (repair round 5).

Source: the "gold" US and GB lexicons of misaki 0.7.4 (Apache-2.0, https://github.com/hexgrad/misaki), the G2P package
the voice step already installs in .venv-voice. Kept: plain lower-case alphabetic entries of 2 to 16 letters, plus
EXTRA below (reviewed by hand: security and crypto terms, prefixes and irregular forms the lexicon lacks; no names).
Dropped: the news gate's own given-name list (scripts/news/lib/names.ts FIRST_NAMES) and NAME_ONLY below (decision D3).

words.txt is NOT committed (decision D4): it is gitignored and generated here; the committed scripts/news/words.sha256
pins its exact bytes, and the gate (lib/names.ts vocabulary()) refuses to run in public mode on any other bytes. A
routine build never moves the pin: only --pin rewrites words.sha256, and a change of the pin is a reviewed edit.

Run from projects/video-studio (after scripts/voice/setup.sh):
    .venv-voice/bin/python scripts/news/build-words.py            writes scripts/news/words.txt
    .venv-voice/bin/python scripts/news/build-words.py --pin      also rewrites scripts/news/words.sha256
    .venv-voice/bin/python scripts/news/build-words.py --out P    writes the list to P instead (tests)
"""

import argparse
import hashlib
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
EXTRA = """
alt api apis backend backends calldata coinjoin coinjoins cta ctas dns frontend frontends mfa mortem mortems multisig
multisigs newline onboard rpc rpcs ui url urls vpn vpns walkthrough untrusted vs allowlist allowlisted allowlisting
gitignored capitalised capitalise recognise recognised recognises organisation organisations characterisation
re non co pre un anti multi semi sub cross self ex mid
went gone did done saw seen took taken gave given wrote written stole stolen began begun ran sent spent lost paid
""".split()

# Decision D3(b): given names and surnames that are, in practice, only names: no ordinary use in news narration. Written
# by hand and reviewed; every entry is one the gate would otherwise ADMIT, as a lower-case key of the misaki gold
# lexicons or through the gate's stemmer (verify8: "boyd" passes as "boy" + "d", "torres" as "tor" + "res"); an entry the
# gate refuses anyway needs no line. A word that is BOTH an ordinary word and a name (frank, grace, rose, mark, hunter,
# smith, brown, baker, king, hill, banks, price, young, white, sims ...) is NOT listed: removing it would refuse
# ordinary narration (documented limit, scripts/news/README.md). FIRST_NAMES (names.ts) is dropped as well.
NAME_ONLY = """
alba aliyah amari angelica ariel bailey barney barton benny bertha bo bowman brock burgess burton cal carr carter
celeste chandler chapman cicely cole connie dee dexter dino dom fay fletcher franklin garth glover goodman harper
hogan holland holt howe hurley hurst jess jessie jo johnson jones kara kay kemp kent kris kylie leal lee lewis logan
lowe lulu mack madison malik mavis medina melton mercado millie mitch moe moran muller murphy ned nelson nola ollie
ora otto phoebe polly ruth saunders sawyer shaw sonny spence tessa tiffany toby tod trixie vega victoria warner wright
ames arroyo asher axel ayers barnes bates becker begum berger bibi blackwood boyd boyer briggs campos carly cartwright
chester clarence clements clint cline collier conner daly dolores draper elmer estes everly fitch flores forbes forrest
fowler frances gaines gemma gibbs granger greenwood grimes hager harding hayes heller hester hines hobbs holmes hooper
huber jaeger lester lola maier maud mayer mays montes morales myers parker parsons peggy pickering pitts pollard
potts redding rees reeves ridley roscoe salas salinas santos seidel slater sommer talbot tammy thatcher thwaite torres
underwood vang vela waller winkler woodruff xu yoder weller budd golding decker gooding keyes biggs riggs boggs betts
dobbs cutler
spencer lambert davenport dalton foley serrano stein costa madden perry tucker sanders weber ponce berg sexton
""".split()


def lexicon():
    import misaki
    data = os.path.join(os.path.dirname(misaki.__file__), "data")
    words = set()
    for name in ("us_gold.json", "gb_gold.json"):
        with open(os.path.join(data, name), encoding="utf-8") as fh:
            for key in json.load(fh):
                if re.fullmatch(r"[a-z]{2,16}", key):
                    words.add(key)
    return words


def first_names():
    with open(os.path.join(HERE, "lib", "names.ts"), encoding="utf-8") as fh:
        return set(re.findall(r"[a-z]+", fh.read().split("FIRST_NAMES_LIST = `")[1].split("`")[0]))


# the gate's stemmer (scripts/news/lib/names.ts inVocabulary): (suffix, replacement); a doubled final consonant is undone
STEM_RULES = (("ies", "y"), ("ied", "y"), ("ier", "y"), ("iest", "y"), ("ily", "y"), ("es", ""), ("s", ""), ("ed", ""),
              ("ed", "e"), ("d", ""), ("ing", ""), ("ing", "e"), ("er", ""), ("er", "e"), ("ers", ""), ("ers", "e"),
              ("est", ""), ("ly", ""), ("ness", ""), ("ment", ""), ("ments", ""))


def stems(w):
    out = []
    for suffix, repl in STEM_RULES:
        if w.endswith(suffix):
            base = w[: -len(suffix)]
            if len(base + repl) >= 2:
                out.append(base + repl)
            if repl == "" and re.search(r"([b-df-hj-np-tv-z])\1$", base) and len(base) - 1 >= 2:
                out.append(base[:-1])
    return out


def admitted(w, words):
    """Would the gate admit w without its refusal line: a word of the list, or a stem of one (inVocabulary)."""
    return w in words or any(x in words for x in stems(w))


def build():
    lex = lexicon()
    words = lex | set(EXTRA)
    missing = sorted(w for w in NAME_ONLY if not admitted(w, words))
    if missing:
        # a NAME_ONLY entry the gate would refuse anyway is a typo or a stale entry: the list stays exact
        raise SystemExit(f"build-words: NAME_ONLY entries the gate would not admit: {' '.join(missing)}")
    keep = sorted((lex | set(EXTRA)) - first_names() - set(NAME_ONLY))
    head = (
        "# The public-mode vocabulary of ordinary lower-case English words. Generated by build-words.py from the\n"
        "# misaki 0.7.4 gold lexicons (Apache-2.0); do not edit by hand (scripts/news/words.sha256 pins these bytes).\n"
        "# Given names (FIRST_NAMES) and name-only words (NAME_ONLY) are left out; names go through\n"
        "# scripts/news/allowlist.json in a reviewed edit by the owner. A line \"!<word>\" is a NAME_ONLY entry: the\n"
        "# gate refuses it before stemming, as it refuses FIRST_NAMES (\"carter\" never passes as \"cart\" + \"er\").\n"
    )
    refused = ["!" + w for w in sorted(set(NAME_ONLY))]
    return (head + "\n".join(keep + refused) + "\n").encode("utf-8"), len(keep)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--out", default=os.path.join(HERE, "words.txt"), help="where to write the list")
    ap.add_argument("--pin", action="store_true", help="also rewrite scripts/news/words.sha256 (a reviewed edit)")
    a = ap.parse_args()
    body, n = build()
    tmp = a.out + ".tmp"
    with open(tmp, "wb") as fh:
        fh.write(body)
    os.replace(tmp, a.out)
    digest = hashlib.sha256(body).hexdigest()
    if a.pin:
        with open(os.path.join(HERE, "words.sha256"), "w", encoding="utf-8") as fh:
            fh.write(f"{digest}  words.txt\n")
    print(f"{n} words, sha256 {digest}{' (pinned)' if a.pin else ''}", file=sys.stderr)


if __name__ == "__main__":
    main()
