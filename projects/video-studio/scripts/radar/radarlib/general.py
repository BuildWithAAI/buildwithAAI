"""The crypto news lane (lane id "general"): crypto news that is NOT a security incident.

    feeds -> parsers (unchanged) -> items
                |-- classify.assess -> mentions -> incidents -> top, alsoSeen, laneTop ...   (the two security lanes)
                `-- general.collect -> general items -> stories -> doc["general"]             (this module)

Four categories: regulation and policy, enforcement and courts, launches and upgrades, company and industry events.
Nothing here edits or feeds the security path: a general story never appears in top, alsoSeen, laneTop or
unclustered, and no incident id starts with "g-".

What this lane adds on top of the radar's existing rules (it loosens none of them):

1. Item rules: sponsored posts and press releases, opinion, round-ups, explainers, off-topic items, retrospectives,
   price and market stories, treasury trades, financial results, question headlines and token promotion never form a
   story (assess_general).
2. Every story has a stage (proposed, advanced, passed ...; alleged, decided, settled; announced, live ...) and, for
   legal actions, an outcome (pending, against, for, settled, unknown). Unknown means the least final stage.
3. Names fail closed. A capitalised word where a headline puts a name (its opening, before or after a legal verb,
   before a speech verb or a colon) that no list knows as an organisation, an authority, a place or a term is taken
   for a person: it is redacted everywhere in the lane, and the outlet's own headline and excerpt of that story are
   not exported at all (the generated title stands in; the text stays in the gitignored cache).
4. A legal action is a candidate only when a known organisation is its party and no person is; everything else is
   held for the owner, exported without its words.
5. Confirmed means two unhedged tier-A/B outlets that do not credit each other (or a primary document the radar read
   itself). A rumour never votes, a story at the stage "reported" is never confirmed, and a company or enforcement
   story also needs one outlet that cites the acting organisation's own statement, a filing or a court record.
6. Two reports are one story only when they share a document, a non-authority organisation and two topic words, or
   (for stories that name only an authority) a distinctive word or number; a regulator or a country alone never
   merges two reports. Clustering uses complete linkage.

Python standard library only. All matching runs on the raw title and excerpt (as the security rules do); nothing raw
is exported.
"""

import datetime as dt
import json
import os
import re
import urllib.parse

from . import GENERAL_SCHEMA, classify, cluster, history as history_mod, safety, score as score_mod, vet
from .textutil import (
    ANY_DOLLAR_RE, MONEY_RE, clean_ws, core_name, dates_in_text, day_start, iso_z, money_value, parse_iso, slugify,
)

LANE = "general"
CATEGORIES = ("regulation", "enforcement", "launch", "company")
GROUP = {"regulation": "legal", "enforcement": "legal", "launch": "business", "company": "business"}
CATEGORY_LABEL = {
    "regulation": "regulation and policy", "enforcement": "enforcement and courts",
    "launch": "launches and upgrades", "company": "company and industry",
}
CATEGORY_NOUN = {
    "regulation": "rule or law change", "enforcement": "legal action", "launch": "launch or upgrade",
    "company": "company event",
}
# Owner question 3 (prediction markets, event contracts): out of scope until he answers.
PREDICTION_MARKETS_IN_SCOPE = False
TOP_N = 8             # general.top: the best candidates
FULL_SINGLE_OUTLET = 30   # single-outlet stories written in full; the rest are one line each in general.singles
MAX_FACTS = 14
WEIGHTS = {"importance": 30, "outlets": 25, "recency": 20, "reach": 15, "novelty": 10}
TIER_VOTE = {"A": 1.0, "B": 0.6}

EXCLUSION_REASONS = (
    "source-rule", "sponsored", "opinion", "roundup", "explainer", "off-topic", "out-of-scope", "retrospective",
    "price", "holdings", "financial-results", "question", "no-action", "security-incident", "promotion",
    "security-item",
)

# ---------------------------------------------------------------- sources.json: the "general" block of a source

_LIST_KEYS = ("priceUrlPatterns", "priceTags", "sponsoredTags", "opinionUrlPatterns", "opinionTags",
              "roundupUrlPatterns", "explainerUrlPatterns", "explainerTags", "offTopicTags", "legalTags")
_BOOL_KEYS = ("enabled", "native")
_CONFIG_KEYS = frozenset(_LIST_KEYS + _BOOL_KEYS + ("fixture", "sectionCategory"))


def check_config(source):
    """Raise ValueError for a source whose "general" block or "securityLanes" key is malformed (load_sources)."""
    sid = source.get("id")
    if "securityLanes" in source and not isinstance(source["securityLanes"], bool):
        raise ValueError(f"source {sid!r}: securityLanes must be true or false")
    if "general" not in source:
        return
    cfg = source["general"]
    if not isinstance(cfg, dict):
        raise ValueError(f"source {sid!r}: general must be an object")
    unknown = sorted(set(cfg) - _CONFIG_KEYS)
    if unknown:
        raise ValueError(f"source {sid!r}: unknown key(s) in general: {', '.join(unknown)}")
    for key in _BOOL_KEYS:
        if key in cfg and not isinstance(cfg[key], bool):
            raise ValueError(f"source {sid!r}: general.{key} must be true or false")
    for key in _LIST_KEYS:
        if key in cfg and not (isinstance(cfg[key], list) and all(isinstance(v, str) and v for v in cfg[key])):
            raise ValueError(f"source {sid!r}: general.{key} must be a list of strings")
    if "fixture" in cfg and not (isinstance(cfg["fixture"], str) and cfg["fixture"]):
        raise ValueError(f"source {sid!r}: general.fixture must be a file name")
    sections = cfg.get("sectionCategory", {})
    if not isinstance(sections, dict) or any(v not in ("legal", "business") for v in sections.values()):
        raise ValueError(f"source {sid!r}: general.sectionCategory values must be \"legal\" or \"business\"")


def enabled(source):
    cfg = source.get("general")
    return isinstance(cfg, dict) and cfg.get("enabled") is True


# ---------------------------------------------------------------- item rules: patterns

def _rx(pattern, flags=re.IGNORECASE):
    return re.compile(pattern, flags)


SPONSORED_TAGS = frozenset({"sponsored", "sponsored content", "press release", "press releases", "partner content",
                            "advertorial", "branded content", "paid post"})
OPINION_TAGS = frozenset({"opinion", "op-ed", "interview", "interviews", "commentary", "editorial", "column"})
_SPONSORED_PATH = _rx(r"/(?:press-releases?|sponsored|partner-content)/")
# case-sensitive: wire names and datelines are written this way
WIRE = re.compile(r"\b(?:Chainwire|GLOBE NEWSWIRE|PR ?Newswire|Business Wire|BUSINESS WIRE|Accesswire|ACCESSWIRE|"
                  r"EIN ?Presswire)\b")
DATELINE = re.compile(r"^\s*[A-Z][\w .'’-]{1,40}(?:,\s*[A-Z][\w .'’-]{1,30})?,\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|"
                      r"Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,\s+\d{4}\b")
# a press release an outlet runs without a tag: the company speaks in the first person of a release, a bracketed
# dateline, or the "About <company>" boilerplate
PRESS_RELEASE = re.compile(
    r"\b(?i:today announced)\b|\b(?i:(?:is|are) (?:pleased|excited|proud|thrilled|delighted) to announce)\b"
    r"|^\s*[\[(][A-Z][^\])\n]{1,40},\s*[^\])\n]{3,40}[\])]"
    r"|^\s*[A-Z]{3,}(?:\s[A-Z]{2,}){0,2},\s+(?:[A-Z][\w.]+\s+){0,2}\d"
    r"|\bAbout [A-Z][\w.&'’-]*(?:\s[A-Z][\w.&'’-]*){0,3}\s*:?\s+[A-Z][\w.&'’-]*(?:\s[A-Z][\w.&'’-]*){0,3} is (?:a|an|the)\b"
    r"|\b(?i:is (?:a|the) (?:world['’]s |industry['’]s )?leading (?:provider|platform|developer|company|blockchain))\b")
OPINION_TITLE = _rx(r"^(?:opinion|op-ed|interview|q&a|podcast|column|commentary|editorial)\s*[:|–-]")
ROUNDUP_TITLE = _rx(r"^(?:here['’]s what happened|what happened in crypto|morning minute|the daily|daily (?:brief|digest|wrap)|"
                    r"weekly (?:recap|round-?up|wrap)|this week in|week in review)\b|\band more$")
ROUNDUP_EXCERPT = _rx(r"^\s*A version of this (?:story|article) appeared in\b|\bsign up here\b|\bin today['’]s newsletter\b")
EXPLAINER_TITLE = _rx(r"^(?:what (?:is|are|the|a|an)\b|how\b|why\b|inside\b|meet\b|here['’]s (?:what|why|how)\b|a (?:beginner['’]s )?guide\b|\d+ (?:best|top|ways|things|"
                      r"reasons|tips)\b|top \d+\b|best \d*\s*\w+ (?:to|for|in)\b)|\bexplained$|\beverything you need to know\b|"
                      r"\bhere['’]s what to know\b|\bwhat (?:it|this) means for\b|\bwhat to (?:know|watch)\b|"
                      r"\b(?:complete|beginner['’]s|ultimate) guide\b|\bbasics$")
# a news headline with an explainer tail in a sentence of its own ("... cleared for December test. Here's what to know"):
# the head is the news. A colon still frames the whole piece as an explainer ("SEC approves custody rule: here's what
# to know").
EXPLAINER_TAIL = _rx(r"(?<=[.!?])\s+(?:here['’]s (?:what to know|why it matters|what it means|what we know)|"
                     r"what (?:to know|it means|we know))\.?\s*$")
# words that make a headline crypto news whatever section tag the outlet gave it ("Technology")
STRONG_CRYPTO = _rx(r"\b(?:bitcoin|ethereum|solana|stablecoins?|blockchains?|crypto\w*|testnet|mainnet|defi|web3|"
                    r"tokeni[sz]\w+|hard fork|glamsterdam|hoodi|xrp ledger|bnb chain|layer-?[12])\b")
GENERAL_CONTEXT = _rx(classify.CRYPTO_RE.pattern + r"|\b(?:tokeni[sz]\w+|digital assets?|virtual assets?|cbdcs?|miners?|"
                      r"mining|polymarket|altcoins?|ripple|xrp|tether|circle|uniswap|aave|metamask|ledger|trezor)\b")
OFFTOPIC = _rx(r"(?-i:\bAI\b)|\bartificial intelligence\b|\bnvidia\b|\bopenai\b|\banthropic\b|\bchips?\b|\bsemiconductors?\b|"
               r"\bnasdaq\b|\bs&p\b|\btesla\b|\bspacex\b|\bvideo games?\b|\bgaming\b|\bgta\b|\btariffs?\b|\biphone\b")
OUT_OF_SCOPE = _rx(r"\b(?:prediction markets?|event contracts?|kalshi|sports betting|gambling law)\b")
IN_SCOPE_ANYWAY = _rx(r"\b(?:polymarket|hyperliquid|on-?chain|crypto\w*|bitcoin|ethereum|stablecoins?|tokens?)\b")
# an old story told again: never fresh news, whatever date the article carries
RETROSPECTIVE = _rx(
    r"\b(?:one|two|three|four|five|six|seven|eight|nine|ten|\d+) (?:years?|months?|decades?) (?:after|on|later|since)\b|"
    r"\banniversary\b|\blook(?:s|ing)? back\b|\brevisit(?:s|ed|ing)?\b|\btimeline\b|\blast year\b|\byears? (?:ago|on)\b|"
    r"\bin hindsight\b|\ba (?:brief )?history of\b|\bretrospective\b|\bwhere are they now\b")
_OLD_YEAR = re.compile(r"\b((?:19|20)\d{2})\b")
_OLD_YEAR_AFTER = _rx(r"^['’]?s?\s+(?:lawsuit|suit|case|charges|indictment|conviction|ruling|verdict|settlement|collapse|"
                      r"bankruptcy|hack|crash|trial|probe|sentence|scandal|fraud|exploit|crisis)\b")
_OLD_YEAR_BEFORE = _rx(r"\b(?:since|back in|in|from|during)\s+$")

TICKERS = (r"(?-i:BTC|ETH|SOL|XRP|BNB|DOGE|ADA|ZEC|LTC|XMR|TRX|AVAX|LINK|UNI|AAVE|HYPE|MSTR|COIN|HOOD|IBIT|"
           r"\$[A-Z]{2,6})")
_COINS = (r"bitcoin|btc|ether|ethereum|eth|solana|sol|xrp|bnb|doge(?:coin)?|cardano|ada|zcash|zec|monero|litecoin|ltc|"
          r"shib|pepe|hype")
ASSET = (r"(?:" + _COINS + r"|tokens?|coins?|memecoins?|meme coins?|altcoins?|crypto(?:currenc(?:y|ies))?|markets?|shares|"
         r"stocks?|" + TICKERS + r")")
MOVE = (r"(?:falls?|fell|drops?|dropped|slides?|slid|sinks?|sank|plunges?|plunged|tumbles?|tumbled|crash(?:es|ed)?|"
        r"tanks?|tanked|dips?|dipped|slumps?|plummets?|rises?|rose|jumps?|jumped|surges?|surged|soars?|soared|"
        r"rall(?:y|ies|ied)|climbs?|climbed|gains?|gained|rebounds?|pops?|popped|spikes?|skyrockets?|"
        r"hits? (?:a |an )?(?:new |fresh |record |all-time |\d+-(?:week|month|year) )*(?:high|low)|reclaims?|retakes?|"
        r"breaks? (?:above|below|out)|tops? \$|holds? (?:above|below|at) \$|below \$|above \$|under \$|sell-?offs?|"
        r"liquidations?|outlook|forecasts?|predictions?(?! markets?)|price targets?|downside|upside|recovery|rebound|"
        r"rout|wipes? out|hands? back|erases?|extends? (?:losses|gains))")
ASSET_MOVE = _rx(rf"\b{ASSET}\b[^.;:]{{0,60}}?\b{MOVE}|\b{MOVE}\b[^.;:]{{0,40}}?\b{ASSET}\b")
FLOW = _rx(r"\b(?:etf (?:in|out)flows?|inflows?|outflows?|open interest|funding rates?|liquidat\w+|whales? \w+|"
           r"traders? (?:bet|eye|brace|turn|pile|price|flee|rush|dump|buy|sell|position)\w*|"
           r"analysts? (?:say|eye|see|warn|predict|expect)\w*|odds\b|technical analysis|support (?:at|level)|"
           r"resistance (?:at|level)|market cap|tvl (?:hits|tops|falls|drops|rises|surges)|buy(?:ing)? the dip|"
           r"bull(?:ish| run| market)|bear(?:ish| market)|all-time high|\bath\b|"
           r"price (?:analysis|prediction|forecast|outlook|target)|\$\d[\d,.]*[kmb]? (?:target|level|support|resistance))\b")
METRIC_MOVE = _rx(r"\d+(?:\.\d+)?\s?%|\b(?:tvl|supply|balance|volume|deposits|fees|open interest|market share|hash ?rate|"
                  r"premiums?)\b[^.;:]{0,40}?\b(?:fell|falls|drops?|rose|rises|doubl\w+|tripl\w+|quadrupl\w+|rebound\w*|"
                  r"hits?|tops?|cross(?:es|ed)?|pass(?:es|ed)?|surpass\w*|exceeds?|reach(?:es|ed)?|notch(?:es|ed)?|"
                  r"vanish\w*|shrink\w*|posts?)\b")
# a title whose subject is an asset, a ticker, "markets", "traders", options or a target is a market story, whatever
# authority it names later ("Bitcoin Holds Steady Ahead of Federal Reserve Decision", "XRP Leads Majors After SEC
# Decision")
_ASSET_ORG_NEXT = (r"ledger|chain|smart chain|lending|vaults?|amendments?|layer-?[12]|l1|"
                   r"core|foundation|developers?|devs?|network|mainnet|testnet|upgrade|client|clients|improvement|labs|"
                   r"miners?|mining|layer|l2|rollups?|validators?|nodes?|wallets?|atms?|bridge|dao|governance|"
                   r"community|ecosystem|treasury|reserve|bill|act|law|rules?|ban|tax|regulation|custody|payments?|"
                   r"startup|company|firm|lender|exchange|platform|protocol|app|card|program|conference")
MARKET_SUBJECT = _rx(
    r"^(?:(?:the|why|how|as|spot|us|u\.s\.|global|major)\s+)*"
    r"(?:(?:" + _COINS + r"|altcoins?|memecoins?|stablecoin (?:market|supply)|crypto (?:markets?|stocks|prices?|traders|"
    r"investors|funds)|markets?|traders|investors|options|futures|bulls|bears|stocks|shares|majors|"
    r"(?-i:BTC|ETH|SOL|XRP|BNB|DOGE|ADA|ZEC|LTC|XMR|TRX|AVAX|LINK|UNI|AAVE|HYPE|\$[A-Z]{2,6}))(?:['’]s)?)"
    r"\b(?!\s+(?:" + _ASSET_ORG_NEXT + r")\b)")
MARKET_REACTION = _rx(
    r"\b(?:holds? steady|steady|steadies|lags?|lagged|leads? (?:majors|gains|losses|market|altcoins)|outperform\w*|"
    r"underperform\w*|edges? (?:up|down|higher|lower)|hovers?|hovered|braces?|priced in|sentiment|extreme fear|"
    r"etf hopes|hopes (?:build|fade|rise|grow)|year-end (?:\w+ )?target|(?:rais|cut|lift|lower)\w* (?:[\w-]+ ){0,3}target|"
    r"target (?:price|raised|cut)|worth \$|fdv|fully diluted|record (?:month|week|day|quarter|high|low)|"
    r"(?:daily|weekly|monthly|trading|perp) (?:\w+ )?volume|flips? \w+|most profitable|milestone|"
    r"s&p 500|nasdaq[- ]100|index inclusion|watchlist|bets? \$\d|bets? (?:big )?on|paring|exposure)\b")
HOLDINGS = _rx(
    r"\b(?:buys?|bought|adds?|added|acquires?|acquired|purchas(?:es|ed)|sells?|sold|scoops?|accumulat(?:es|ed)|dumps?|"
    r"offloads?|stacks?)\b[^.;:]{0,50}?(?:\$\d[\d,.]*\s*(?:k|m|b|million|billion)?\s*(?:in|of|worth of)\s+)?"
    r"(?:\d[\d,.]*\s*(?:k|m|b|million|billion)?\s*)?(?-i:\b(?:BTC|ETH|SOL|XRP|BNB)\b|\b(?i:bitcoin|ether|ethereum|solana)\b)"
    # companies that hold coins as their business, buybacks and mints are holdings stories too
    r"|\b(?:bitcoin|ether|ethereum|solana|crypto|btc|eth|sol|xrp)\s+treasur(?:y|ies)\b"
    r"|\btreasury (?:firm|firms|company|companies|strategy|vehicle|play)\b|\bbuy-?backs?\b"
    r"|\bmints? (?:another |an additional |a further )?\$?\d"
    r"|\bwallets? (?:moves?|moved|transfers?|sends?|sent|dumps?|buys?|sells?|shifts?)\b|\b(?:buys?|bought) more\b"
    r"|\bmoves? \$\d[\d,.]*\s*(?:k|m|b|million|billion)?\b"
    # a firm buying another firm's shares is an investment ("Tether buys $10 million in Bitdeer shares")
    r"|\b(?:buys?|bought|purchas(?:es|ed)|adds?|added)\b[^.;:]{0,40}?\b(?:shares|stock)\b(?! (?:trading|tokens?))")
# a firm that adds a service for a coin ("Israel Discount Bank Adds Bitcoin and Ether Trading") launches a product; it
# buys nothing. Only the verbs "adds" and "added": "buys", "acquires" and the rest stay holdings.
# a purchase of coins in the same headline: the adds-a-service exemption never lifts the holdings rule then ("Strategy
# adds bitcoin custody services for clients after buying 10,000 BTC"; repair round 2)
_BUYS_COINS = _rx(r"\b(?:buy(?:s|ing)?|bought|purchas(?:e|es|ed|ing)|acquir(?:e|es|ed|ing))\b[^.;:]{0,30}?"
                  r"(?:\d[\d,.]*\s*(?:k|m|b|million|billion)?\s*(?:-?\s*)?(?-i:BTC|ETH|SOL|XRP|BNB)\b|"
                  r"\d[\d,.]*\s*(?:k|m|b|million|billion)?\s*(?:bitcoin|ether|ethereum|solana)\b|"
                  r"\$\d[\d,.]*\s*(?:k|m|b|million|billion)?\s*(?:in|of|worth of)\s+(?:bitcoin|ether|ethereum|solana|"
                  r"(?-i:BTC|ETH|SOL|XRP|BNB))\b)")
ADDS_SERVICE = _rx(r"\b(?:adds?|added)\b[^.;:]{0,40}?\b(?:trading|custody|support|services?|access|accounts?|payments?)\b")
# a results word that is the legal object of a settlement, a payment, a fine or a ruling is a legal story, never
# financial results ("Nvidia to Pay $290 Million to Settle ... Revenue Lawsuit"). Any other legal word in the headline
# ("Coinbase revenue jumps despite SEC charges") does not lift the results rule, and a results verb never does.
LEGAL_RESULTS_OBJECT = _rx(r"\b(?:revenue|earnings|profits?|profit\w*|accounting)\s+(?:lawsuits?|suits?|cases?|claims?|"
                           r"fraud)\b")
LEGAL_RESULTS_ACT = _rx(r"\b(?:settle(?:s|d|ment|ments)?|to settle|pays?|paid|to pay|agree(?:s|d)? to pay|fine[sd]?|"
                        r"penalt(?:y|ies)|rul(?:es|ed|ing)|verdict|dismiss(?:es|ed|al))\b")
RESULTS_VERB = _rx(r"\b(?:beat|beats|jumps?|jumped|rises?|rose|falls?|fell|record|posts?|posted|reports?|reported|tops?|"
                   r"topped|miss(?:es|ed)?|surges?|surged|soars?|soared|slumps?|slumped|climbs?|climbed|drops?|dropped|"
                   r"hits?|grows?|grew|doubles?|doubled|declines?|declined|fades?)\b")


def legal_not_results(title):
    """True when the headline's results word is the object of a settlement, payment, fine or ruling."""
    return bool(LEGAL_RESULTS_OBJECT.search(title) and LEGAL_RESULTS_ACT.search(title) and not RESULTS_VERB.search(title))
RESULTS = _rx(r"\b(?:revenue|earnings|quarterly (?:results|profit|loss)|q[1-4] (?:results|profit|loss|revenue|earnings)|"
              r"net (?:income|loss|profit)|profit (?:rises|falls|jumps|drops)|profits?|profitable|margins?|valuation|"
              r"valued at|market share|share price|stock (?:price|falls|jumps|drops|rises|pops|slides|debuts)|"
              r"ipo prices?)\b")
PROMO = _rx(
    r"\b(?:(?:lists?|listing|listed|to list|delists?|delisting|adds?|added)\b[^.;:]{0,30}?(?-i:\b[A-Z]{3,6}\b(?:,| and| &| with))|"
    r"new listings?|airdrops?|presales?|pre-sales?|token sales?|ICOs?\b(?! (?:rules?|ban|law|bill|regulat))|IDOs?|"
    r"points (?:program|season|campaign)|staking rewards?|cashback|(?-i:\bAP[RY]\b)|\byields? of\b|\bhigh-yield\b|"
    r"\d+(?:\.\d+)?% (?:yield|apr|apy|returns?|rewards?|cashback)|earn (?:up to|\d)|"
    # token launches, mints, drops and reward campaigns
    r"token generation(?: event)?|\bTGE\b|memecoins?|meme coins?|launch-?pads?|launch-?pools?|"
    r"nft (?:mint|drop|collection|sale)|(?:mint|drop|collection)s? (?:goes|go|is|are) live|prize pools?|giveaways?|"
    r"(?:trading |deposit |referral |creator |farming )rewards?|yield farming|\bfarming\b|zero-fee|"
    r"revenue shar\w+ for (?:token )?(?:creators|holders)|seed tag|sell(?:s|ing)? (?:its |their |new )?tokens|"
    r"token offerings?)\b")
# a launch whose object is a token, a coin or an NFT is promotion (unless a regulated institution or an authority acts)
TOKEN_LAUNCH = _rx(
    r"\b(?:launch(?:es|ed)?|debuts?|unveils?|introduc(?:es|ed)|rolls? out|releases?|issues?|mints?|opens?|goes? live)\b"
    r"[^.;:]{0,40}?\b(?:tokens?|coins?|stablecoins?|nfts?|collection|(?-i:[A-Z]{3,6}) token)\b"
    r"|\b(?:tokens?|coins?|nfts?)\b[^.;:]{0,25}?\b(?:goes? live|is live|now live|launch(?:es|ed)?|debuts?)\b")

# Authorities. "Treasury" is an authority only as a department; a treasury firm, a buyback and a mint are holdings.
_TREASURY = (r"(?-i:\b(?:U\.S\.|US|HM|UK) Treasury\b|\bTreasury (?:Department|Dept\.?|Secretary)\b|"
             r"\bTreasury(?:['’]s)? (?i:propos\w+|sanction\w*|publish\w+|issu\w+|finali[sz]\w+|designat\w+|seeks?|wants?|"
             r"says?|urges?|warns?|rule\w*|guidance|targets?|blacklists?|lifts?|eases?)\b|"
             r"\b(?i:on|by|to|from|with|at|the) Treasury\b(?! (?i:firm|firms|compan\w+|strateg\w+|reserve|vehicle|"
             r"play|holdings?|stock|bills?|yields?|bonds?|notes?|market|refunding)\b))")
AUTHORITY = _rx(
    r"(?-i:\b(?:SEC|CFTC|DOJ|FBI|IRS|OFAC|FinCEN|OCC|FDIC|FTC|NYDFS|FCA|ESMA|EBA|ECB|EU|MAS|SFC|HKMA|FSA|FSC|FSS|BaFin|"
    r"AMF|VARA|RBI|SEBI|FATF|IMF|BIS|Europol|Interpol|MiCA)\b)|" + _TREASURY + r"|"
    r"\b(?:federal reserve|the fed|white house|congress|senate|senators?|"
    r"house (?:committee|panel|republicans|democrats|votes?|passes)|parliament|lawmakers?|legislat\w+|regulators?|"
    r"watchdogs?|authorit(?:y|ies)|police|prosecutors?|attorney general|central bank|national bank|ministry|minister|"
    r"government|governor|commission(?:er)?|courts?|judges?|jury|tribunal|supreme court|justice department|"
    r"bank of (?:england|japan|korea|russia|canada|israel|italy|france|spain))\b")
PLACES = ("US|U\\.S\\.|UK|U\\.K\\.|EU|South Korea|Korea|Japan|China|Hong Kong|Singapore|India|Russia|Ukraine|Brazil|"
          "Argentina|Nigeria|Kenya|South Africa|Turkey|UAE|Dubai|Abu Dhabi|Saudi Arabia|Israel|Germany|France|Italy|"
          "Spain|Netherlands|Switzerland|Poland|Czech|Canada|Mexico|Australia|New Zealand|Thailand|Vietnam|Indonesia|"
          "Philippines|Pakistan|Kazakhstan|El Salvador|New York|California|Texas|Florida|Utah|Wyoming|Nevada|Arizona|"
          "Illinois|Massachusetts|Washington|Delhi|Moscow|Swiss|European|British|Korean|Japanese|Chinese|Russian|"
          "Indian|Brazilian|Dutch|German|French|Italian|Spanish|Australian|Canadian|Thai|Turkish")
_PLACE_RE = re.compile(r"(?<![\w.])(?:" + PLACES + r")(?![\w])")
_AUTHORITY_WORD = (r"(?:regulators?|watchdogs?|central bank|national bank|government|parliament|lawmakers?|legislators?|"
                   r"senate|congress|courts?|ministry|ministers?|police|prosecutors?|authorit(?:y|ies)|cabinet|"
                   r"tax (?:agency|office|authority)|securities (?:regulator|commission)|financial (?:regulator|watchdog|"
                   r"intelligence unit)|supreme court|top court)")
JURISDICTION_LEAD = re.compile(
    # "South Korea proposes ...", "Hong Kong Gazettes Bill ...", "Spain's financial watchdog ...": the place itself acts,
    # or its authority does. "Russia's VTB Opens ..." is a company of that country, never the state
    r"^(?:(?-i:" + PLACES + r"))(?:\s+(?:(?i:" + _AUTHORITY_WORD + r")\s+)?|['’]s\s+(?:(?i:[\w-]+)\s+){0,2}?(?i:" + _AUTHORITY_WORD + r")\s+)"
    r"(?i:propos\w+|moves?|bans?|lifts?|ends?|passes|"
    r"approves?|adopts?|plans?|seeks?|eyes|weighs?|considers?|drafts?|tightens?|eases?|orders?|charges?|sues?|fines?|"
    r"arrests?|seizes?|sanctions?|targets?|cracks? down|launch(?:es)?|unveils?|introduces?|sets?|finali[sz]es|reviews?|"
    r"rejects?|blocks?|taxes|blacklists?|issues?|publish(?:es)?|gazettes?|releases?|opens?|starts?|begins?|signs?|"
    r"enacts?|clears?|grants?|allows?|permits?|warns?|backs?|confirms?|gives?|lets|to\b)")
LEGISLATIVE = _rx(r"\b(?:bills?|(?-i:[A-Z][A-Za-z]+ Act)|legislation|statute|executive order|rulemaking|"
                  r"tax (?:law|rule|bill|code)|vat\b|licens\w+ (?:regime|rules?|framework)|"
                  r"regulatory (?:framework|regime|sandbox)|ico ban|stablecoin (?:law|bill|rules?|framework))\b")
# what a regulator or a legislature does (needed when only the outlet's section says "legal": no category from a
# section alone)
REG_ACTION = _rx(r"\b(?:rules?|bans?|tax(?:es|ed)?|licen[cs]\w+|polic(?:y|ies)|guidance|approv\w+|framework|laws?|"
                 r"regulat\w+|no-action|relief|consultation|sandbox|oversight|supervis\w+|compliance|exemption|"
                 r"registration|caps?|limits?|requirements?|restrictions?|reserves?|cbdcs?|backs|lets|allows?|permits?|curbs?|"
                 r"clears?|cleared|authori[sz]es?|green (?:light|flag)|legali[sz]\w+|votes?|passes|adopts?|decrees?|"
                 r"powers?|stud(?:y|ies)|pilots?|trials?|digital (?:euro|dollar|yuan|pound|rupee|currency)|"
                 r"working group|data exchange|reporting|disclosure|overhaul\w*|revamp\w*|reforms?|registers?)\b")
# an official's or a firm's opinion, and a request made TO an authority: not that authority's act
REMARK = _rx(r"\b(?:says?|said|favou?rs?|warns?|urges?|calls? for|pushes back|push(?:es)? for|sees|expects?|thinks?|"
             r"believes?|argues?|tells?|hints?|signals?|backs|cautious|cites?|slams?|criticis\w+|praises?)\b")
STRONG_ACT = _rx(r"\b(?:propos\w+|approv\w+|adopt\w+|pass(?:es|ed)|sign(?:s|ed)|bans?|banned|issu(?:es|ed)|publish\w+|"
                 r"finali[sz]\w+|introduc\w+|drafts?|unveils?|sets?|orders?|consult\w+|gazettes?|enacts?|lifts?|"
                 r"decrees?|gives?|grants?|lets|allows?|permits?|clears?|rejects?|blocks?|vetoe?s?|takes? effect|"
                 r"moves? to|plans? to|to (?:ban|lift|end|tax|allow|require|regulate|license|approve|adopt|issue|sign)|"
                 r"study|studies|forms?|agrees?|legali[sz]\w+|green (?:light|flag)|advances?|votes?|overhaul\w*|revamp\w*|"
                 r"plans? (?:[\w-]+ ){0,3}(?:rules?|regulations?|framework|ban|bill|tax|regime|requirements?))\b")
PETITION = _rx(r"\b(?:asks?|urges?|petitions?|lobb(?:y|ies|ied)|press(?:es|ed)|calls on|wants|tells|sues|challenges)\b"
               r"\s+(?:the\s+)?(?:\w+\s+){0,2}?$")
ENF_PARTY = _rx(
    r"\b(?:charge[sd]?|indict\w*|arrest\w*|sentenc\w+|convict\w*|plead(?:s|ed)? guilty|guilty plea|extradit\w*|"
    r"su(?:es|ed|ing)\b|lawsuits?|class[- ]action|(?:civil|criminal) complaint|jury|verdict|judge?ments?|"
    r"(?:court|judge|jury|panel|tribunal)s? (?:\w+ )?(?:rul(?:es|ed)|orders|ordered|grants?|denie[sd]|dismiss(?:es|ed)|"
    r"approves?|terminates?|declines?|blocks?|upholds?|overturns?|finds?|sides?|acquits?|vacates?|tosses|throws? out)|"
    r"rul(?:es|ed) (?:that|against|in favou?r)\b|(?:court|judge|federal) ruling|appeals? (?:court|ruling)|"
    r"fin(?:es|ed)\b|(?:regulators?|authorit(?:y|ies)|courts?|watchdogs?|prosecutors?|judges?) fine\b|"
    r"cease[- ]and[- ]desist|enforcement action|"
    # "settled" needs a legal object: "Aon says it settled two stablecoin insurance premiums" is a payment
    r"settle(?:s|d)\b(?=\s+(?:with|over|for|charges|claims|allegations|its|the (?:case|suit|lawsuit|charges|claims|probe|dispute)|"
    r"a (?:case|suit|lawsuit|probe|dispute)|case|lawsuit|suit|dispute|probe|\$))|to settle\b|"
    r"(?:case|suit|lawsuit|charges|claims|probe|dispute) (?:is |was |has been )?settled|"
    r"(?:investor|shareholder|class[- ]action|lawsuit|legal|court|civil|criminal|proposed|"
    r"\$[\d.,]+\s*(?:[mb]|million|billion)?) settlements?|"
    r"settlement (?:with|of|over)|reach(?:es|ed) (?:a )?settlement|consent order|wells notice|"
    r"forfeit\w*|injunction|restraining order|subpoena\w*|prosecut\w+|alleg(?:es|ed)\b|accus(?:es|ed)\b|"
    r"court-ordered|asset freezes?|freezing order|acquit\w*|pardon\w*|motion to dismiss|pleads?|pled|"
    r"found (?:guilty|liable)|guilty|gets? \w+ (?:years|months)|jailed|extradit\w+|released from)\b")
# legal only when an authority, a court or the police acts ("Lido widens operator penalties" is a protocol's rule)
ENF_SOFT = _rx(r"\b(?:penalt(?:y|ies)|seiz(?:es|ed|ure)|trial)\b")
# a rule that gives an authority a power is a rule, not a legal action ("Spain gives unit power to freeze accounts")
POWER_GRANT = _rx(r"\b(?:powers?|decrees?|mandate)\b|\b(?:lets?|allows?|gives?|grants?|permits?|empowers?|authori[sz]es?)\b"
                  r"[^.;:]{0,60}\b(?:freez\w+|seiz\w+|block\w*|ban\w*|fine\w*)")
ENF_AUTH = _rx(r"\b(?:prob(?:e|es|ed|ing)|investigat\w+|raid(?:s|ed)?|crack(?:s|ed)? down|crackdown|cases?|traces?|traced|"
               r"sanction(?:s|ed)|freez(?:es|e)|froze|dismantl\w+|takes? down|shut(?:s)? down|bust(?:s|ed)?|targets?|"
               r"drops?|dropped|declines?|blacklists?|seeks? (?:to )?(?:recover|forfeit|seize))\b")
LAUNCH = _rx(
    r"\b(?:launch(?:es|ed|ing)?|rolls? out|rolled out|rollout|debuts?|unveils?|introduc(?:es|ed|ing)|releases?|released|"
    r"goes? live|went live|now live|mainnet|testnet|upgrad(?:e|es|ed)|hard fork|soft fork|forks?|activat(?:es|ed|ion)|"
    r"deploy(?:s|ed|ment)|integrat(?:es|ed|ion)|adds? support|expands? to|opens?|ships?|shipped|v\d+(?:\.\d+)?|"
    r"version \d+|eip-?\d+|bip-?\d+|roadmap|open-?sourc\w+|tokeni[sz]es?|brings?|pilots?|rolls?|fix(?:es|ed)|"
    r"patch(?:es|ed)|lets|announc(?:es|ed)|enters?|offers?|starts?|begins?|"
    r"details? (?:a |an |its |the |new |plans? )|schedul(?:es|ed)|clears? (?:a |the |its )?(?:vote|validator|threshold)|"
    r"adds? (?:[\w-]+ ){0,4}(?:trading|custody|services?|access))\b")
COMPANY = _rx(
    r"\b(?:acquir(?:es|ed|ing)|acquisition|merg(?:es|ed|er)|takeover|buys?|bought|rais(?:es|ed)|funding|series [a-e]\b|"
    r"ipo\b|goes? public|public listing|files? (?:for|to)|lay(?:s)? ?offs?|laid off|cuts? (?:\d+ )?(?:jobs|staff|workforce)|"
    r"job cuts|hir(?:es|ed|ing)|appoints?|names? \w+ (?:as )?(?:ceo|cfo|cto|coo|chief|head|president)|steps? down|"
    r"resigns?|partners? with|partnership|deal|agreement|joins?|secures?|loan|shuts? down|shutting down|"
    r"wind(?:s|ing)? down|closes?|bankrupt\w*|insolven\w+|restructur\w+|relocat\w+|moves?|expands?|exits?|suspends?|"
    r"halts?|pauses?|resum(?:es|ed)|outage|(?<!be )delist(?:s|ing)?\b|shutdowns?|governance vote|dao vote|proposal|scraps?|plans?|backs|backed|invests?|"
    r"co-?leads?|leads? \$|obtains?|wins?|receives?|completes?|doubles|replaces?|in talks|explor\w+|weighs?|mulls?|"
    r"nears?|pivots?|considers?|purchases?)\b")


def _stage_rows(rows):
    return tuple((stage, _rx(r"\b(?:" + pattern + r")\b")) for stage, pattern in rows)


# Ordered rows: the first row whose pattern hits wins, so a future marker or a provisional step beats a "done" verb.
STAGES = {
    "regulation": _stage_rows((
        # a delayed, postponed or stalled vote is a stage statement that is NOT final: the act is still a proposal, so
        # a "delays" report disputes a "passes" report and the story keeps the least final stage (repair round 4;
        # "stalls" used to read "withdrawn", a final stage)
        # repair round 5: a delay reads "considered" (the least final step), never "proposed": a delayed review or
        # study is not a drafted proposal
        ("considered", r"delay(?:s|ed|ing)?|postpon\w+|defer(?:s|red|ring)?|push(?:es|ed|ing)? back|"
                     r"push(?:es|ed|ing)? [^.;:]{0,40}? back|puts? off|putting off|tabled|stall(?:s|ed|ing)?"),
        ("withdrawn", r"withdraw\w*|scraps?|scrapped|shelv\w+|rejects?|rejected|vetoe?s?|vetoed|blocks?|blocked|fails?|"
                      r"failed|strikes? down|struck down"),
        # one step of several: a committee, a panel, one chamber, or a bill that still waits for a signature
        ("advanced", r"(?:committee|panel|subcommittee|house|senate|chamber|lower house|upper house|parliament|"
                     r"lawmakers|legislators|mps|deputies|duma|rada|knesset|diet|assembly)\b[^.;:]{0,40}?"
                     r"\b(?:pass(?:es|ed)|approv(?:es|ed)|advanc(?:es|ed)|clear(?:s|ed)|vot(?:es|ed)|backs?|backed|"
                     r"adopt(?:s|ed)|giv(?:es|e) (?:the )?green (?:light|flag))|"
                     r"(?:pass(?:es|ed)|clear(?:s|ed)) (?:the )?(?:house|senate|committee|panel|chamber)|"
                     r"sending it to|heads? to (?:the )?(?:senate|house|president|governor|floor)|"
                     r"awaits? (?:a )?(?:signature|vote)|to sign|set to sign|will sign|expected to sign|"
                     r"advanc(?:es|ed)|clears? (?:a |key )?(?:hurdle|vote)|preliminary|provisional|in[- ]principle|"
                     r"conditional|"
                     # in force only on a condition that has not happened yet ("takes effect once the king signs",
                     # "take effect upon publication", "to take effect after the president signs it"): one step remains
                     # (repair round 2)
                     r"(?:takes?|taking) effect (?:only )?(?:once|when|if|upon|after|on condition)|"
                     r"(?:comes?|coming) into (?:force|effect) (?:only )?(?:once|when|if|upon|after|on condition)"),
        # weighing, studying or reviewing a question is not a proposal: nothing is drafted yet ("Japan weighs rules")
        ("considered", r"weighs?|weighing|considers?|considering|mulls?|mulling|explor\w+|studies|study|studying|"
                       r"reviewing|reviews?|is reviewing|confirms? it is|eyes|asks? whether|looks? (?:at|into)|"
                       r"to (?:review|study|explore|consider)"),
        ("proposed", r"propos\w+|drafts?|introduc\w+|would|plans? to|seeks?|calls? for|"
                     r"urges?|wants? to|could|(?-i:may)(?! \d)|consultation|comment period|request for comment|seeks? comment|"
                     r"floats?|to vote|set to|expected to|will|markup|hearing|moves? to|pushes?|aims?|nominat\w+|nominee|"
                     r"talks|negotiat\w+|compromise|to (?:overhaul|revamp|reform)|"
                     r"plans? (?:[\w-]+ ){0,3}(?:rules?|regulations?|framework|ban|bill|tax|regime|requirements?)|"
                     r"to (?:propose|ban|lift|end|tax|allow|require|regulate|license|approve|adopt|issue)"),
        # in force now; a rule that takes effect on a later date was issued, it is not in force yet
        # never "to take effect" or "will take effect" (a later date or a condition is still ahead; repair round 2)
        ("in-force", r"(?<!to )(?<!will )(?<!would )(?<!could )(?<!shall )(?:takes? effect|comes? into force)(?! (?:on |from |in |by )?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?|q[1-4]|next|20\d\d|\d|(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|(?:this|later this|early|end of) (?:week|month|year)|once|when|after|if|upon))|"
                     r"took effect|in force|effective (?:from|on)|came into force|now requires?|"
                     r"begins? enforcing|becomes? law|is now law|into law"),
        ("passed", r"(?:takes? effect|comes? into force) (?:on |from |in |by )?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?|q[1-4]|next|20\d\d|\d|(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|(?:this|later this|early|end of) (?:week|month|year)|once|when|after|if|upon)|"
                   r"to (?:take effect|come into force)|"
                   r"pass(?:es|ed)|approv(?:es|ed)|adopt(?:s|ed)|enact(?:s|ed)|signs?|signed|finali[sz](?:es|ed)|issues?|"
                   r"issued|publish(?:es|ed)|sets?|grants?|granted|orders?|ordered|lifts?|lifted|bans(?= )|banned|lets|"
                   r"allows?|allowed|permits?|permitted|opens the door|clears?|cleared|authori[sz]e[sd]?"),
    )),
    "enforcement": _stage_rows((
        # not decided yet: a future marker, a motion, an interim step or an appeal beats any "decided" verb
        ("alleged", r"to (?:drop|dismiss|settle|charge|sue|fine|sentence|plead|rule|decide|appeal|seek|face|stand trial)|"
                    r"will (?:\w+ )?(?:drop|dismiss|settle|charge|sue|fine|sentence|plead|rule|decide|appeal|seek|face)|"
                    r"set to|expected to|plans? to|poised to|seeks? to|moves? to|asks? (?:a |the )?(?:court|judge)|"
                    r"urges? (?:a |the )?(?:court|judge)|motion to|bid to|for now|preliminar\w+|temporar\w+|interim|"
                    r"hearing|appeal(?:s|ed|ing)?(?! court)|pending|awaits?|faces? (?:trial|charges|sentencing)|"
                    # a stayed ruling, an adjourned or delayed hearing decides nothing yet (repair round 4)
                    r"stay(?:s|ed)?|adjourn\w*|postpon\w+|delay(?:s|ed)?|"
                    # a ruling on a motion or a request is not a decision of the case ("Judge denies summary judgment",
                    # "court rejects bid to dismiss"; repair round 4)
                    r"(?:denie[sd]|deny|denying|grant(?:s|ed|ing)?|reject(?:s|ed|ing)?) (?:[\w$.,'-]+ ){0,3}"
                    r"(?:motions?|bids?|requests?|petitions?|applications?|summary judg(?:e)?ments?)|"
                    # a proposed settlement still needs a court's approval
                    r"propos\w+ (?:[\w$.,-]+ ){0,3}settlements?|"
                    # a request for a judgment is not a judgment ("files motion for summary judgment", "seeks default
                    # judgment against ...")
                    r"(?:motions?|bid|request|petition|application) (?:for|seeking) (?:[\w$.,-]+ ){0,3}judg(?:e)?ments?|"
                    r"(?:seek(?:s|ing)?|sought|asks?|asked|asking|requests?|requested|requesting|moves?|moved|moving|"
                    r"push(?:es|ed|ing)?|files?|filed|filing) (?:for )?(?:[\w$.,-]+ ){0,3}judg(?:e)?ments?|"
                    # a judgment that a hedge, a plan or the future stands before is not one yet ("could get default
                    # judgment", "hopes to win judgment", "faces possible judgment", "expect judgment against ...")
                    r"(?:could|may|might|would|will|to|expect\w*|hopes?|hoping|weighs?|weighing|seeks?|seeking|possible|"
                    r"potential|faces?|facing|considers?|mulls?) (?:[\w$.,-]+ ){0,3}judg(?:e)?ments?|"
                    r"judg(?:e)?ments? (?:[\w$.,-]+ ){0,4}(?:expected|due|looms?|likely|possible)"),
        ("settled", r"settle(?:s|d)|settlement (?:with|of|over)|reach(?:es|ed) (?:a )?settlement|consent order|"
                    r"agree(?:s|d) to pay|deferred prosecution"),
        ("decided", r"rul(?:es|ed|ing)|orders?|ordered|grants?|granted|denie[sd]|dismiss(?:es|ed|al)|convict(?:s|ed|ion)|"
                    r"found (?:guilty|liable)|plead(?:s|ed)? guilty|pled guilty|guilty plea|sentenc(?:es|ed)|acquit(?:s|ted|tal)|"
                    r"verdict|fin(?:es|ed)|upholds?|upheld|overturns?|overturned|vacates?|vacated|terminates?|"
                    r"terminated|drops?|dropped|toss(?:es|ed)|throws? out|thrown out|clears?|cleared|sanction(?:s|ed)|"
                    r"blacklists?|pardon(?:s|ed)|jailed|declines?|declined|"
                    # a court judgment is a decision only with a decision verb ("Wins $1.37B Judgment Against ...") or as
                    # a judgment against or for a party; a request for one stays alleged (the row above)
                    # only the words of a judgment's size or kind stand between ("Wins $1.37B Default Judgment"); a
                    # bare "judgment against" decides nothing, nor does "get" or "receive" (2026-11-29 verifier finding)
                    r"(?:wins|won|obtain(?:s|ed)|secur(?:es|ed)|award(?:s|ed)|enter(?:s|ed)|grant(?:s|ed)|issu(?:es|ed)) "
                    r"(?:(?:a|an|the|its|their|default|summary|final|partial|consent|civil|criminal|monetary|court|"
                    r"\$?[\d.,]+(?:[mbk]|bn)?|million|billion|usd) ){0,3}judg(?:e)?ments?"),
        ("alleged", r"alleg\w+|accus\w+|claims?|complaint|su(?:es|ed|ing)|lawsuits?|charg(?:es|ed)|indict\w*|arrest\w*|"
                    r"prob(?:e|es|ed|ing)|investigat\w+|subpoena\w*|wells notice|faces?|seeks?"),
    )),
    "launch": _stage_rows((
        # only a source that says so cancels: "postponed" is never "postponed or cancelled"
        # a cancellation that is only possible, weighed or planned is not one ("may cancel upgrade")
        ("announced", r"(?:may|might|could|would|considers?|considering|weighs?|weighing|mulls?|threatens? to|"
                      r"plans? to|to|will) (?:\w+ ){0,2}(?:cancel\w*|scrap\w*|abandon\w*|shelv\w*|axe)"),
        ("cancelled", r"cancels?|cancell?ed|cancell?ing|scraps?|scrapped|abandon(?:s|ed)|shelv(?:es|ed)|axe[sd]"),
        ("postponed", r"delay(?:s|ed)|postpon\w+|pushes? back|push(?:es|ed) [^.;:]{0,40}? back|"
                      r"back to (?:20\d\d|next|q[1-4]|early|late|mid)|halts?|paus(?:es|ed)"),
        # a date that is set or scheduled is an announcement, never "live" ("ETF Set for Dec. 2 Bursa Debut")
        ("announced", r"set for|sets? [^.;:]{0,40}?\b(?:date|for (?:mid-|early |late |the )?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?|q[1-4]|20\d\d|next))|"
                      r"schedul\w+|"
                      r"plans?|will|to (?:launch|unveil|roll|release|debut|open|bring|add|integrate|support|upgrade)|"
                      r"set to|announc\w+|unveils?|reveals?|roadmap|targets?|slated|scheduled|expected|propos\w+|coming|"
                      r"early \d{4}|next (?:week|month|year|quarter)|by (?:q[1-4]|year-end|20\d\d)|eyes|aims?|prepar\w+|"
                      r"preliminary|provisional|in[- ]principle|conditional|"
                      r"pilots?|tests?|testing|testnet"),
        ("live", r"launch(?:es|ed)|launch(?= (?:\d|[A-Z]|a |an |the |new |their |its ))|goes? live|went live|now live|is live|rolls? out|rolled out|activat(?:es|ed)|"
                 r"deploy(?:s|ed)|ships?|shipped|releases?|released|opens?|opened|debuts?|debuted|adds?|added|brings?|"
                 r"integrat(?:es|ed)|fix(?:es|ed)|patch(?:es|ed)|expands?|joins?|lets"),
    )),
    "company": _stage_rows((
        ("reported", r"in talks|explor\w+|considers?|weighs?|mulls?|reportedly|said to|nears?|close to|poised to|"
                     r"preparing to|eyes"),
        ("announced", r"plans? to|to (?:acquire|buy|raise|cut|lay|shut|merge|go public|unveil|launch|open|hire|close|"
                      r"suspend|halt|pause|resume|exit|expand|relocate|delist|wind|restructure|appoint|name|partner|"
                      r"invest|back|list|offer|add|remove|end|stop|start|begin|sell|move|replace|join)|"
                      # a plan and a first-step approval are not a done deal
                      r"plans\b|preliminary|provisional|in[- ]principle|conditional|"
                      r"agrees? to|seeks?|files? (?:for|to)|will|intends?|set to|propos\w+|aims?"),
        ("completed", r"acquir(?:es|ed)|completes?|completed|closed|closes|rais(?:es|ed)|secures?|secured|appoints?|"
                      r"names?|hir(?:es|ed)|lays? off|laid off|cuts?|shuts? down|signs?|signed|wins?|won|receives?|"
                      r"received|granted|sells?|sold|buys?|bought|joins?|moves?|scraps?|suspends?|halts?|paus(?:es|ed)|"
                      r"resum(?:es|ed)|partners?|backs?|exits?|co-?leads?|leads?|obtains?|doubles|replaces?"),
    )),
}
# When no source text states the stage, the story says so ("stage not stated") and stays developing. A legal action
# keeps "alleged": the most cautious way to tell a case nobody has decided.
DEFAULT_STAGE = {"regulation": "unstated", "enforcement": "alleged", "launch": "unstated", "company": "unstated"}
PROVISIONAL = {"regulation": ("unstated", "considered", "proposed", "advanced"), "enforcement": ("alleged",),
               "launch": ("unstated", "announced"), "company": ("unstated", "reported", "announced")}
UNSTATED = "unstated"
# least final first: when sources of one class disagree, the story takes the least final stage
STAGE_ORDER = {
    "regulation": ("unstated", "considered", "proposed", "advanced", "withdrawn", "passed", "in-force"),
    "enforcement": ("alleged", "settled", "decided"),
    "launch": ("unstated", "announced", "postponed", "cancelled", "live"),
    "company": ("unstated", "reported", "announced", "completed"),
}
STAGE_LABEL = {
    "unstated": "stage not stated",
    "considered": "under consideration",
    "proposed": "proposed (not passed)",
    "advanced": "advanced (one step of several: not law yet)",
    "passed": "passed or issued",
    "in-force": "in force",
    "withdrawn": "withdrawn, rejected or blocked",
    "alleged": "alleged (not decided by a court)",
    "decided": "court or regulator decision",
    "settled": "settled (a settlement is not a finding of wrongdoing)",
    "announced": "announced (not done)",
    "live": "live",
    "postponed": "postponed",
    "cancelled": "cancelled",
    "completed": "completed",
    "reported": "reported, not announced by the company",
}
# Who a decision favours, read from the wording: a dismissal is not a conviction.
OUTCOME_FOR = _rx(r"\b(?:dismiss(?:es|ed|al)|acquit(?:s|ted|tal)|drops?|dropped|overturns?|overturned|vacates?|vacated|"
                  r"toss(?:es|ed)|throws? out|thrown out|terminates?|terminated|clears?|cleared|pardon(?:s|ed)|"
                  r"rul(?:es|ed) (?:for|in favou?r)|wins? (?:the |its )?(?:case|appeal|dismissal|suit)|"
                  r"ends? (?:its |the )?(?:probe|investigation|case)|closes? (?:its |the )?(?:probe|investigation|case))\b")
OUTCOME_AGAINST = _rx(r"\b(?:convict(?:s|ed|ion)|found (?:guilty|liable)|guilty verdict|plead(?:s|ed)? guilty|pled guilty|"
                      r"guilty plea|sentenc(?:es|ed|ing)|jailed|imprisoned|fin(?:es|ed)|penali[sz]ed|ordered to pay|"
                      r"judgment against|rul(?:es|ed) against|loses? (?:the |its )?(?:case|appeal|suit)|sanction(?:s|ed)|"
                      r"blacklists?|bann?(?:s|ed)|upholds? (?:the |a )?(?:conviction|fine|penalty|ban|ruling against))\b")
OUTCOME_LABEL = {
    "against": "court or regulator decision against the defending party",
    "for": "decided for the defending party (dismissed, acquitted, dropped, overturned or pardoned)",
    "unknown": "court or regulator decision (the headline does not say who it favours)",
}

RUMOUR = _rx(
    r"\b(?:rumou?rs?|rumou?red|reportedly|sources? (?:say|said|tell|told|close|familiar)|people (?:familiar|close|with knowledge)|"
    r"(?:a )?person (?:familiar|close|with knowledge)|according to (?:people|sources|a person|a report|reports|a source|"
    r"local media|(?:a |an )[\w .&'’-]{2,30} report)|local media report\w*|report says|reports? (?:say|suggest|claim)s?|"
    r"is said to|said to be|speculation|leaked (?:memo|document)s?|(?:an )?internal memo|unconfirmed|anonymous sources?|"
    r"unnamed sources?|citing (?:people|sources|a person|unnamed|anonymous)|"
    r"expected to (?:announce|file|launch|sell|buy|acquire|raise))\b"
    r"|:\s*reports?\s*$|,\s*(?:[A-Z][\w.&'’-]*\s+){1,3}(?-i:Reports|Says)\s*$")
# talk of a deal that nobody has announced: a rumour in a company or launch story ("Binance weighs sale"); in a rule
# story the same words are a stage ("Japan weighs rules" is a proposal)
RUMOUR_DEAL = _rx(r"\b(?:in talks|explor(?:es|ing)\b|weighs?\b|mulls?\b|nears? (?:a )?deal|close to (?:a )?deal|poised to)\b")
_RUMOUR_SLUG = re.compile(r"-(?:sources|sources-say|report|reports|reportedly)/?$", re.IGNORECASE)
GENERAL_HEDGE = _rx(r"\b(?:reportedly|unconfirmed|rumou?r\w*|is said to|appears to|seems to|(?:may|might|could) have)\b")
# the REPORT is walked back (a defendant who "denies the allegations" walks nothing back)
WALK_BACK = _rx(r"\b(?:den(?:y|ies|ied) (?:the |any |that |a )?(?:reports?|rumou?rs?|deal|talks|plans?|story|sale|merger|"
                r"acquisition|takeover|it (?:is|was|has|had|will)|having|being in talks)|no plans to|"
                r"retract(?:s|ed|ion)|not true|untrue|false report|correction:|corrects (?:the )?(?:report|story)|"
                r"withdraws (?:the )?report|walks? back|walked back|refut(?:es|ed) (?:the )?(?:report|claim)|debunk\w*)\b")
# the acting organisation on the record: its own announcement or statement, a filing, a court record
ON_RECORD = _rx(
    r"\b(?:announced|said in (?:a|an|its) (?:statement|press release|blog post|filing|post|release|note|letter)|"
    r"in (?:a|an|its) (?:statement|press release|blog post|court filing|regulatory filing|filing|letter|order|ruling)|"
    r"according to (?:the |a |an |its |court |regulatory |public )*(?:complaint|indictment|filing|filings|documents|"
    r"records|statement|press release|announcement|order|ruling|docket|lawsuit|notice|proposal|bill|draft)|"
    r"per (?:a|an|the|its) (?:court |regulatory |public )?(?:filing|statement|complaint|press release|notice|order)|"
    r"court (?:records|documents|filings|papers)|filed (?:a|an|its|for|with|in|on)\b|"
    r"the (?:complaint|indictment|filing|order|ruling|judgment|lawsuit|bill|draft|proposal|notice) "
    r"(?:says|said|states|stated|alleges|shows|would)|(?:ruled|wrote|ordered) (?:that|in)\b|press release|"
    r"regulatory filing|confirmed (?:the|that|to|on)|told (?:reporters|lawmakers|the court)|published (?:a|its|the)|"
    r"the (?:regulator|agency|commission|ministry|court|judge|company|firm|exchange|bank|foundation|protocol) said)\b")
# a person as the party of a legal action (labels the reason only: the hold itself does not depend on this list)
PERSON_NOUN = _rx(
    r"\b(?:(?:co-?)?founders?|ceos?|cfos?|ctos?|executives?|ex-\w+|execs?|chiefs?|boss(?:es)?|developers?|devs?|traders?|"
    r"promoters?|operators?|influencers?|youtubers?|streamers?|employees?|staffers?|engineers?|man|woman|men|women|teens?|"
    r"teenagers?|students?|nationals?|residents?|citizens?|hackers?|scammers?|fraudsters?|suspects?|defendants?|brothers?|"
    r"sisters?|couple|husband|wife|father|mother|son|daughter|moguls?|tycoons?|billionaires?|millionaires?|kingpins?|"
    r"masterminds?|ringleaders?|lawyers?|attorneys?|bankers?|individuals?|people|persons?|members?|gang|ring|investors?|"
    r"whales?|creators?|owners?|bosses|leader|leaders|fugitives?|conman|con man|thie(?:f|ves)|launderers?|couriers?|"
    r"mules?|officers?|agents?|workers?|pastors?|doctors?|ex-officials?|officials?)\b")
PEOPLE_COUNT = _rx(r"\b(?:charg\w+|arrest\w+|indict\w+|sentenc\w+|convict\w+|detain\w+|jail\w+|extradit\w+)\s+"
                   r"(?:\d+|two|three|four|five|six|seven|eight|nine|ten|dozens?|several)\b")
USER_CUE = _rx(r"\b(?:users?|customers?|holders?|retail|taxpayers?|residents?|self-custody|wallets?|kyc|withdrawals?|"
               # a staking or validator "deposit" touches no user: only deposits that are someone's money
               r"(?:customer|user|client|bank|retail|savers?['’]?) deposits?|accounts?|tax(?:es)?|consumers?|savers?|investors|citizens?)\b")
INSTITUTION_CUE = _rx(r"\b(?:institutional|institutions?|banks?|custodians?|asset managers?|broker-dealers?|market makers?|"
                      r"validators?|miners?|issuers?|exchanges?|funds?)\b")
LARGE_JURISDICTIONS = frozenset({"US", "EU", "UK", "Japan", "South Korea", "India", "Brazil", "Singapore", "Hong Kong",
                                 "UAE"})
TIME_WORD = _rx(r"\b(?:today|yesterday|tonight|this (?:week|morning|afternoon|evening)|earlier this week|"
                r"on (?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b")
FIGURE_ROLE = (
    ("fine", _rx(r"\b(?:fin(?:e|es|ed)|penalt(?:y|ies))\b")),
    ("settlement", _rx(r"\b(?:settle\w*|agree(?:s|d) to pay)\b")),
    ("forfeiture", _rx(r"\b(?:forfeit\w*|seiz\w+|recover\w*|freez\w+|frozen|froze)\b")),
    ("raise", _rx(r"\b(?:rais(?:e|es|ed|ing)|round|funding|seed|series [a-e])\b")),
    ("acquisition", _rx(r"\b(?:acquir\w+|acquisition|buys?|bought|deal worth|takeover|merger)\b")),
    ("loan", _rx(r"\b(?:loan|credit facility|debt|borrow\w*)\b")),
    ("fund-size", _rx(r"\b(?:funds?|program(?:me)? of|in assets)\b")),
)
# how firm a figure is, said of the whole clause: sought, proposed, agreed or ordered
FIGURE_QUALIFIER = (
    ("sought", _rx(r"\b(?:seek(?:s|ing)?|sought|asks? for|demands?|wants?|moves? to (?:recover|forfeit|seize))\b")),
    ("proposed", _rx(r"\b(?:propos\w+|would|plans? to|could)\b")),
    ("agreed", _rx(r"\b(?:agree(?:s|d) to pay|will pay|settle\w*)\b")),
    ("ordered", _rx(r"\b(?:ordered to pay|orders?|ordered)\b")),
)
# how exact a figure is, from the words right before the amount. Each sense keeps its own label: "nearly $100 million"
# is not "at least $100 million", and "about" is neither a floor nor a ceiling.
FIGURE_BOUND = (
    ("up to", _rx(r"\b(?:up to|as much as|as high as|a maximum of|no more than)\s*$")),
    ("at least", _rx(r"\b(?:at least|no less than|a minimum of)\s*$")),
    ("more than", _rx(r"\b(?:more than|over|upwards? of|in excess of|above|north of)\s*$")),
    ("nearly", _rx(r"\b(?:nearly|almost|close to|just under)\s*$")),
    ("less than", _rx(r"\b(?:less than|under|below|shy of)\s*$")),
    ("about", _rx(r"\b(?:about|roughly|around|approximately|some|an estimated|estimated|circa)\s*$")),
)
NO_FIGURE = _rx(r"\b(?:valuation|valued at|valu(?:es|ing) [\w ]{1,30} at|(?:daily|weekly|monthly) (?:trades|trading)|"
                r"in (?:daily |weekly |monthly )?trades|trading volume|revenue|market cap|price|worth|tvl|total value locked|volume|inflows?|"
                r"outflows?|liquidat\w+|profit\w*|earnings|in stablecoins|stablecoin (?:market|supply)|"
                r"in (?:deposits|liquidity|reserves|collateral))\b|\d\s?%|\b\d[\d,.]{0,20}\s{0,3}(?:k|m|b|million|billion)?\s{1,3}"
                r"(?:btc|eth|sol|xrp|bitcoin|ether|tokens?|coins?)\b")
# what a company says of itself in a launch or a deal: never repeated as fact
# whole claims only: "first quarter of 2027" claims nothing
CLAIM_WORDS = _rx(r"\b(?:fastest|first(?! (?:quarter|half|week|month|day|phase|step|round|stage|time this|q[1-4]))|largest|biggest|leading|safest|most secure|audited|fully backed|zero fees?|"
                  r"\d[\d,.]{0,20}\s{0,3}(?:million |m )?tps|world['’]s)\b")
GENERAL_STOP = frozenset("""says said plans moves new over after amid crypto firm company exchange report first more into
with from that this their will would could have been were what when which about than them they while also still year
week month today billion million thousand digital asset assets cryptocurrency platform market markets against under
between through around back off down out its it's here's into onto near
launches launch launched unveils unveil debuts debut introduces releases released rolls goes live adds added opens
brings acquires acquired raises raised files filed charges charged sues sued fines fined settles settled rules ruled
orders ordered seeks sought proposes proposed passes passed approves approved bans banned lifts lifted ends ended
announces announced reveals revealed confirms confirmed faces face gets takes makes sets seen sees eyes aims backs
calls urges warns wants names named joins joined secures secured completes completed""".split())

# ---------------------------------------------------------------- names: who a story may name

# Authorities by name (the news gate's allowlist has more agencies; these give the lane's short display names).
# level: "national" (national or supranational authority or legislature), "court", "state".
AUTHORITY_NAMES = (
    (r"(?-i:\bSEC\b)|\bsecurities and exchange commission\b", "SEC", "national"),
    (r"(?-i:\bCFTC\b)|\bcommodity futures trading commission\b", "CFTC", "national"),
    (r"(?-i:\bDOJ\b)|\bjustice department\b|\bdepartment of justice\b", "DOJ", "national"),
    (r"(?-i:\bFBI\b)", "FBI", "national"),
    (r"(?-i:\bIRS\b)", "IRS", "national"),
    (r"(?-i:\bOFAC\b)", "OFAC", "national"),
    (r"(?-i:\bFinCEN\b)", "FinCEN", "national"),
    (r"(?-i:\bOCC\b)", "OCC", "national"),
    (r"(?-i:\bFDIC\b)", "FDIC", "national"),
    (r"(?-i:\bFTC\b)", "FTC", "national"),
    (r"(?-i:\bNYDFS\b)", "NYDFS", "state"),
    (r"\bfederal reserve\b|(?-i:\bthe Fed\b|\bFed\b(?= (?:governor|chair|official|says|said|warns|cuts|holds)))", "Federal Reserve", "national"),
    # the UK's finance ministry first: "UK Treasury proposes ..." is never the US Treasury
    (r"(?-i:\b(?:HM|UK|U\.K\.|British) Treasury\b)", "HM Treasury", "national"),
    (r"(?!(?-i:(?:HM|UK|U\.K\.|British) Treasury))(?<!HM )(?<!UK )(?<!\.K\. )(?<!British )(?:" + _TREASURY + r")",
     "US Treasury", "national"),
    (r"\bwhite house\b", "White House", "national"),
    (r"(?-i:\bCongress\b)", "US Congress", "national"),
    (r"(?-i:\bSenate\b)", "US Senate", "national"),
    (r"(?-i:\bHouse (?:committee|panel|Committee|Panel|Republicans|Democrats|votes?|Votes?|passes|Passes)\b)", "US House", "national"),
    (r"(?-i:\bFCA\b)|\bfinancial conduct authority\b", "FCA", "national"),
    (r"\bbank of england\b", "Bank of England", "national"),
    (r"(?-i:\bESMA\b)", "ESMA", "national"),
    (r"(?-i:\bEBA\b)", "EBA", "national"),
    (r"(?-i:\bECB\b)|\beuropean central bank\b", "ECB", "national"),
    (r"\beuropean commission\b", "European Commission", "national"),
    (r"\beuropean parliament\b", "European Parliament", "national"),
    (r"(?-i:\bMAS\b)|\bmonetary authority of singapore\b", "MAS", "national"),
    (r"(?-i:\bSFC\b)", "SFC", "national"),
    (r"(?-i:\bHKMA\b)", "HKMA", "national"),
    (r"(?-i:\bFSA\b)", "FSA", "national"),
    (r"(?-i:\bFSC\b)", "FSC", "national"),
    (r"(?-i:\bFSS\b)", "FSS", "national"),
    (r"(?-i:\bBaFin\b)", "BaFin", "national"),
    (r"(?-i:\bAMF\b)", "AMF", "national"),
    (r"(?-i:\bVARA\b)", "VARA", "national"),
    (r"(?-i:\bRBI\b)", "RBI", "national"),
    (r"(?-i:\bSEBI\b)", "SEBI", "national"),
    (r"(?-i:\bFATF\b)", "FATF", "national"),
    (r"(?-i:\bIMF\b)", "IMF", "national"),
    (r"(?-i:\bBIS\b)", "BIS", "national"),
    (r"(?-i:\bEuropol\b)", "Europol", "national"),
    (r"(?-i:\bInterpol\b)", "Interpol", "national"),
    (r"\bsupreme court\b", "Supreme Court", "court"),
)
AUTHORITY_NAMES = tuple((_rx(pattern), name, level) for pattern, name, level in AUTHORITY_NAMES)
_GENERIC_AUTHORITY = _rx(r"\b(?:courts?|judges?|jury|tribunal|regulators?|watchdogs?|authorit(?:y|ies)|police|prosecutors?|"
                         r"attorney general|central bank|national bank|ministry|minister|government|governor|"
                         r"lawmakers?|senators?|parliament|commission(?:er)?|legislat\w+)\b")
_COURT_WORD = _rx(r"\b(?:courts?|judges?|jury|tribunal)\b")
PLACE_NAME = {
    "U.S.": "US", "US": "US", "U.K.": "UK", "UK": "UK", "EU": "EU", "European": "EU", "British": "UK", "Korea": "South Korea",
    "Korean": "South Korea", "Czech": "Czechia", "Swiss": "Switzerland", "Japanese": "Japan", "Chinese": "China",
    "Russian": "Russia", "Indian": "India", "Brazilian": "Brazil", "Dutch": "Netherlands", "German": "Germany",
    "French": "France", "Italian": "Italy", "Spanish": "Spain", "Australian": "Australia", "Canadian": "Canada",
    "Thai": "Thailand", "Turkish": "Turkey", "Dubai": "UAE", "Abu Dhabi": "UAE", "Delhi": "India", "Moscow": "Russia",
}
_STATE_PLACES = frozenset({"New York", "California", "Texas", "Florida", "Utah", "Wyoming", "Nevada", "Arizona", "Illinois",
                           "Massachusetts", "Washington"})

# Organisations this lane may name beyond the news gate's allowlist: banks, asset managers, market operators and
# large crypto companies. A lane-local list, so the two security lanes see exactly the names they saw before.
# REGULATED: institutions whose token or fund product is a product type, not a token promotion.
REGULATED_INSTITUTIONS = (
    "JPMorgan", "JPMorgan Chase", "HSBC", "Goldman Sachs", "Citi", "Citigroup", "Bank of America", "BNY", "BNY Mellon",
    "State Street", "Standard Chartered", "UBS", "Deutsche Bank", "Societe Generale", "BNP Paribas", "Barclays",
    "Santander", "DBS", "Nomura", "SBI Holdings", "UniCredit", "Sberbank", "VTB", "VanEck", "Invesco", "WisdomTree",
    "Grayscale", "Bitwise", "ARK Invest", "21Shares", "CoinShares", "Apollo", "KKR", "Vanguard", "Interactive Brokers",
    "CME", "CME Group", "Nasdaq", "NYSE", "ICE", "Intercontinental Exchange", "Cboe", "DTCC", "SWIFT", "SIX",
    "Euroclear", "Clearstream", "Western Union", "MoneyGram", "SoFi", "Klarna", "Nubank", "Aviva", "BlackRock",
    "Fidelity", "Fidelity Investments", "Fidelity Digital Assets", "Visa", "Mastercard", "PayPal", "Stripe", "Revolut",
    "Robinhood", "Moscow Exchange", "StoneX", "Securitize", "Superstate", "Ondo Finance", "Anchorage Digital", "B3",
)
KNOWN_ORGS = REGULATED_INSTITUTIONS + (
    "Strategy", "Metaplanet", "BitMine", "Bitmine", "Marathon Digital", "MARA", "Riot Platforms", "CleanSpark",
    "Core Scientific", "Hut 8", "Bitdeer", "Bitmain", "Canaan", "Ledn", "Nexo", "Bullish", "Bakkt", "Chainlink Labs",
    "Ripple Labs", "World Liberty Financial", "Trump Media", "American Bitcoin", "Zerohash", "MoonPay", "Dunamu",
    "Naver", "Kakao", "Animoca Brands", "Yuga Labs", "Dapper Labs", "Plume", "Centrifuge", "Maple Finance", "BTCS",
    "SharpLink", "SharpLink Gaming", "Twenty One Capital", "Semler Scientific", "GameStop", "Tesla", "SpaceX", "LMAX",
    "B2C2", "FalconX", "Hidden Road", "SoftBank", "Mubadala", "MGX", "Sequoia", "Founders Fund", "Haun Ventures",
    "Coatue", "Tiger Global", "Y Combinator", "Coinkite", "Coldcard", "Paribu", "Web3Auth", "DRW", "Glassnode",
    "Kaiko", "CryptoQuant", "Messari", "Coin Metrics", "IBM", "Oracle", "Sony", "Toyota", "Walmart", "Shopify",
)
# Names of tokens and products a headline writes like a company's: known (never taken for a person), never an actor.
KNOWN_TERMS = ("TerraUSD", "Terra", "USD1", "RLUSD", "Luna", "Dai", "Ordinals", "Runes", "Pectra", "Fusaka", "Dencun",
               "Taproot", "SegWit", "Lightning")
# Authorities the allowlist's agency list does not carry (known words: never taken for a person)
KNOWN_AUTHORITIES = ("Fed", "Federal Reserve", "ECB", "European Central Bank", "European Parliament", "Bank of England",
                     "Bank of Japan", "Bank of Russia", "Bank of Korea", "Swiss National Bank", "HM Treasury", "OCC",
                     "FDIC", "RBI", "SEBI", "IMF", "BIS", "MiCA", "Duma", "Verkhovna Rada", "Knesset", "Bundestag")
# Allowlisted names that are also ordinary English words: in a Title Case headline they name the organisation only
# when they open it ("Signal Blocks Screenshots"), never in the middle ("Regulators Signal Tougher Stance").
AMBIGUOUS_NAMES = frozenset("""safe base sky mode blast ink sonic near blur spark fluid lens maker curve orca drift usual
across derive signal meta medium zoom brave windows parity paradigm compound balancer squid swell zeta vertex silo
jupiter venus chrome stripe discord abstract mantle scroll harmony plasma katana manta merlin stacks runes celo block
square circle strategy apple amazon ledger phantom exodus backpack tensor notional convex frax pendle renzo puffer
kelp navi scallop velodrome aerodrome nomad ronin celer stargate synapse axelar wormhole marinade kamino meteora
radiant euler morpho lido maker gemini trust linux slack reddit substack outlook intel oracle visa cursor codex
claude llama copilot grok mistral perplexity replit lovable cognition cohere olas parcl infini usual resolv x ice six
apollo bullish plume strive mara citi dbs nomura kkr fed""".split())
MEDIA = ("Bloomberg", "Reuters", "The Wall Street Journal", "Wall Street Journal", "WSJ", "Financial Times", "FT",
         "The New York Times", "New York Times", "NYT", "CNBC", "Fortune", "Axios", "Politico", "The Information",
         "Associated Press", "AP", "Forbes", "TechCrunch", "Semafor", "Yonhap", "Nikkei", "Fox Business", "Fox News",
         "Barron's", "The Washington Post", "Washington Post", "The Guardian", "BBC", "CNN", "Wired", "The Verge",
         "Business Insider", "Insider", "Punchbowl News", "Punchbowl", "Unchained", "The Korea Herald", "Korea Herald",
         "South China Morning Post", "SCMP", "Nikkei Asia", "Les Echos", "Handelsblatt", "The Times", "Sky News",
         "Protos", "Wu Blockchain", "Eleanor Terrett")
_MEDIA_ALIAS = {"wsj": "wall street journal", "the wall street journal": "wall street journal", "ft": "financial times",
                "nyt": "new york times", "the new york times": "new york times", "ap": "associated press",
                "the washington post": "washington post", "the information": "the information",
                "scmp": "south china morning post", "the korea herald": "korea herald", "punchbowl": "punchbowl news",
                "nikkei asia": "nikkei"}

# Ordinary words a headline capitalises: never a name on their own. (A static list on purpose: at a legal or speech
# verb only these and the known names clear a capitalised word; elsewhere the run's own lower-case vocabulary helps.)
GENERIC_WORDS = frozenset("""
a an the and or but nor for of in on at to by with from into onto over under after before amid as than via per vs
is are was were be been being has have had do does did will would could may might must can should not no
he she it they we you i his her its their our your this that these those there here who whom whose which what when where
why how all any both each few many more most much other some such only own same so too very just now also still yet
again once ever never always already nearly almost about around roughly up down out off back away ahead behind
new old big small large major minor top key main first second third last next latest final early late former ex acting
one two three four five six seven eight nine ten dozen dozens hundred hundreds thousand thousands million millions
billion billions trillion half double triple record historic landmark sweeping tough strict stricter tougher broad
crypto cryptocurrency cryptocurrencies blockchain blockchains onchain on-chain offchain web3 defi cefi tradfi fintech
bitcoin ethereum ether solana stablecoin stablecoins token tokens coin coins memecoin memecoins meme altcoin altcoins
nft nfts etf etfs etp etps fund funds tokenized tokenised tokenization tokenisation digital virtual asset assets
currency currencies dollar dollars euro yen won pound rupee payments payment card cards credit debit loan loans lending
lender lenders borrowing staking restaking yield yields liquidity trading trader traders investor investors whale
whales holder holders user users customer customers client clients consumer consumers retail institutional institution
institutions bank banks banking banker central reserve reserves treasury treasuries custody custodian custodians
exchange exchanges issuer issuers miner miners mining validator validators developer developers devs dev startup
startups firm firms company companies corporation giant giants maker makers manager managers operator operators
provider providers platform platforms protocol protocols network networks chain chains bridge bridges wallet wallets
app apps product products service services feature features tool tools program programme programs pilot pilots
mainnet testnet upgrade upgrades fork forks layer rollup rollups client clients version release roadmap proposal
proposals vote votes governance dao daos foundation foundations labs lab team teams group groups unit arm subsidiary
market markets industry sector space ecosystem economy business businesses commerce trade trades deal deals round
rounds funding raise stake stakes share shares stock stocks equity ipo listing merger acquisition takeover sale sales
partnership partner partners venture ventures capital investment investments plan plans push bid effort efforts move
moves step steps path way shift change changes overhaul reform reforms revamp expansion growth entry exit launch
launches debut rollout
regulation regulations regulatory regulator regulators watchdog watchdogs supervisor supervisors authority authorities
government governments state states federal national local city county province provincial country countries nation
ministry minister ministers agency agencies department commission commissioner commissioners council committee panel
subcommittee congress senate house parliament assembly lawmakers lawmaker legislators legislature senators senator
representative representatives republicans democrats republican democrat party bipartisan president presidential
administration white governor governors mayor official officials chair chairman chairwoman chief chiefs head heads
policy policies rule rules law laws bill bills act acts legislation statute order orders ban bans tax taxes taxation
vat licence licences license licenses licensing framework frameworks regime guidance guideline guidelines standard
standards requirement requirements limit limits cap caps exemption relief sandbox oversight compliance sanctions
sanction court courts judge judges jury tribunal appeals appeal supreme district circuit federal prosecutors prosecutor
police attorney general justice lawsuit lawsuits suit suits case cases charge charges complaint indictment trial
verdict ruling rulings decision decisions conviction sentence sentencing settlement penalty penalties fine fines probe
probes investigation investigations inquiry crackdown raid raids seizure forfeiture freeze injunction subpoena motion
fraud scam scams scheme schemes theft hack hacks exploit laundering crime crimes criminal illegal unlicensed
unregistered securities security commodity commodities derivatives futures options perps perpetuals swaps contracts
report reports reported exclusive breaking update updates updated live watch analysis explainer opinion interview
data study survey poll research note memo document documents filing filings statement statements letter letters
says said say tells told warns warned calls called urges urged claims claimed argues argued sees seen expects expected
proposes proposed introduces introduced unveils unveiled signs signed presses pressed pushes pushed announces announced
reveals revealed confirms confirmed denies denied defends defended vows vowed pitches pitched backs backed joins joined
launches launched debuts debuted releases released rolls rolled opens opened adds added brings brought ships shipped
integrates integrated activates activated deploys deployed expands expanded moves moved plans planned seeks sought
eyes eyed weighs weighed mulls mulled considers considered explores explored aims aimed wants wanted targets targeted
files filed charges charged sues sued fines fined settles settled rules ruled orders ordered grants granted dismisses
dismissed convicts convicted sentences sentenced acquits acquitted overturns overturned arrests arrested indicts
indicted seizes seized freezes froze blocks blocked bans banned lifts lifted ends ended approves approved passes passed
adopts adopted enacts enacted finalizes finalized finalises finalised issues issued publishes published sets set
raises raised acquires acquired buys bought sells sold merges merged hires hired appoints appointed names named cuts
cut lays laid shuts shut closes closed completes completed secures secured wins won loses lost gets got gives gave
takes took makes made faces faced hits hit holds held keeps kept puts put lets let turns turned comes came goes went
becomes became remains remained stays stayed starts started begins began halts halted pauses paused resumes resumed
suspends suspended scraps scrapped delays delayed postpones postponed doubles doubled triples tripled replaces replaced
pivots pivoted traces traced tracks tracked trains trained details detailed offers offered allows allowed enables
enabled requires required needs needed uses used shows showed finds found
january february march april may june july august september october november december monday tuesday wednesday
thursday friday saturday sunday today yesterday tomorrow week weeks month months year years quarter decade day days
despite because while during since until whether without within across among between against toward towards
inside outside beyond amid near
qualifying venue venues staff give gives gave wider tighter looser fresh curbs curb collateral access relief broad
anti-scam crackdowns cases details detail operation operations involving investigators investigator trace freeze stolen
unlicensed casino illegal streaming behind using ran run runs forex ponzi fake real true false open closed public
private secret hidden full partial total net gross annual quarterly monthly weekly daily hourly instant real-time
faster slower cheaper higher lower bigger smaller longer shorter stronger weaker safer better worse best worst
mini blocks block inclusion smart account accounts own-platform market-making own shielded deposits deposit withdrawal
withdrawals transfers transfer unauthorized restricts restrict breach bug bugs flaw flaws fix fixes fixed patch patched
nodes node stall seconds minutes hours rebates rebate keepers keeper peg vault vaults type types borrowing commercial
onshore offshore outside-money compute stocks perps commodity equity round seed series tokenized money cards cashback
certificate data path domestic shareholder ownership bank-controlled bank-led dispute disputes jobs job investment
return returns curbs plan package draft stance tougher threat threats risk risks urgent quantum computing overhaul
maintenance amid court-ordered asset freezes networks network-wide trades trading gold form objections objection
despite issuer rivals rival opt lineup criminal pursuit halted services immediate dodging contract event speech
certain reserves operating expenses count toward staff say firms firm entry seek prediction door opens demand means
gazettes gazette expand licensing return cap exchange-traded spot physical custody-ready
drop drops dropped face plead pleads pleaded pled guilty liable brother brothers sister sisters couple exec execs
youtuber youtubers influencer influencers streamer streamers mogul moguls tycoon tycoons founder founders cofounder
co-founder ceo cfo cto coo creator creators owner owners boss bosses employee employees engineer engineers man woman
men women teen teens student students suspect suspects defendant defendants fraudster fraudsters scammer scammers
hacker hackers thief thieves ringleader kingpin mastermind billionaire millionaire individual individuals people person
members member gang ring wealth disclosure record hearing jail prison pending pardoned pardon pardons released freed
extradited extradite jailed sentenced convicted acquitted indicted arrested accused alleged alleges allege dismiss
motion count counts verdict leaves uneasy promotion harbor gas limit board rival creator collection mint generation
season campaign prize pool sharing revenue profitable single booms milestone range target watchlist flips perp volume
another hosting margins shrink notch buyback scrutiny premiums vanish steady signal caution structure brace refunding
announcement shutdown enters lag looms leads majors hopes build deadline nears approval certain position talks
acquire buying buy sell selling sovereign exploring preparing lay internal shows show request comment reviewing sign
reporting paper offering admitting wrongdoing failures cost look bankruptcy fastest world users lender lending booms
pitches pitch tokenize tokenise back backing denial appeal appeals returns governance propose proposes safe
fraud conviction convictions overturned overturn dutch terra case lists list tag farming rewards reward project
zero-fee campaign introduces introduce platform sharing creators launchpad launchpool points holders event token
becomes become pull pulls deposits cross crosses lending joins industry stock debuts prices above passes added
watchlist rival daily mints pivots ai hosting notch month firm unveils face faces vanish holds ahead reserve options
signal before vote braces enters third altcoins lag ruling tariffs looms hopes filing analysts traders week
weighs stake fund exploring raise drop against business plans listing nears deal acquires staff memo
committee approves sending president custody confirms reviewing lawmakers publishes proposed mixers issues
charges exploit dev count sentenced seven sues promotion laundering extradited seeks penalty unregistered denies
acquits settles admitting overturns staking program fines compliance dismisses year took effect exchanges
cost look lawsuit bankruptcy ruled launches fastest million partners bring payments
strategic narrow passage path immediate urgent native multisig shariah set debut bursa discloses disclose
investor legacy collateralized promotes premium premiums insurance initiative cooperation portrayal drama action
considers consider exits exit pursue high-performance links link money traditional bringing executive limits
overhaul register mid lending vault vaults activation nears next upgrade targets
basics structure peak fear entered we've we’ve falls explained guide agenda stage main week prediction forecast
classic championship final seven hours aston martin how won trade news swaps
""".split())
MORE_PLACES = frozenset("""jan feb mar apr jun jul aug sep sept oct nov dec
afghanistan albania andorra bahrain bangladesh belarus belgium bhutan bolivia bosnia botswana brunei bulgaria cambodia
cameroon chile colombia croatia cuba cyprus denmark ecuador egypt estonia ethiopia fiji finland georgia ghana greece
guatemala honduras hungary iceland iraq ireland jamaica jordan kuwait kyrgyzstan laos latvia lebanon liechtenstein
lithuania luxembourg malaysia maldives malta mauritius moldova monaco mongolia montenegro morocco myanmar namibia nepal
nicaragua norway oman panama paraguay peru portugal qatar romania rwanda senegal serbia seychelles slovakia slovenia
sweden taiwan tajikistan tanzania tunisia uganda uruguay uzbekistan venezuela zambia zimbabwe asia europe africa
asean latam balkans nordic baltic gulf mena eurozone
london paris berlin tokyo seoul beijing shanghai shenzhen mumbai dubai singapore zurich geneva frankfurt amsterdam
madrid rome milan lisbon dublin brussels vienna warsaw prague istanbul lagos nairobi cairo sydney melbourne toronto
vancouver montreal miami chicago boston austin denver seattle manhattan brooklyn wyoming delaware
ag""".split())
# a thing a name can be the name of: "<Name> Upgrade", "<Name> Act", "<Name> mainnet"
THING_NOUNS = frozenset("""upgrade upgrades fork forks act bill mainnet testnet chain network protocol wallet app card
fund etf stablecoin bridge rollup layer token coin dao foundation labs exchange markets program programme framework
proposal vote testnets devnet client release version standard hard soft improvement""".split())
# words that close an organisation's name and are not verbs ("Partners With", "Trust", "Pay" are left out on purpose)
ORG_SUFFIX = frozenset("""labs foundation capital finance financial group holdings bank network protocol dao ventures
technologies technology digital global securities payments studios inc corp ltd llc wallet chain systems solutions
association institute university commission authority agency ministry department council international industries
energy gold platforms brands media scientific investments""".split())
_DESCRIPTOR = (r"(?:exchange|lender|issuer|firm|company|platform|protocol|network|bank|startup|miner|custodian|foundation|"
               r"marketplace|brokerage|broker|manager|giant|provider|studio|fund|dao|project|chain|blockchain|rollup|"
               r"wallet|app|dex|cex|aggregator|bridge|venue|unit|subsidiary|arm|conglomerate|group|processor|fintech|"
               r"neobank|maker|outfit|vehicle|corporation|operator of|parent)")
_PERSON_BEFORE = _rx(r"\b(?:founder|co-?founder|ceo|cfo|cto|chief|boss|creator|developer|dev|exec|executive|president|"
                     r"chair|chairman|chairwoman|head|trader|investor|analyst|influencer|lawyer|attorney|judge|senator|"
                     r"sen\.|rep\.|representative|minister|governor|commissioner|official|director|partner|professor|"
                     r"economist|strategist|billionaire|mr\.?|ms\.?|mrs\.?|dr\.?)\s+$")
_GENERIC_ACRONYMS = frozenset("""ICO ICOS IPO IPOS IDO TPS CBDC CBDCS MICA GENIUS CLARITY RWA RWAS DEPIN AML KYC ETP ETN
VC M&A US UK EU UAE AI CEO CFO CTO COO VAT GDP PR FAQ TV IT HR HQ Q1 Q2 Q3 Q4 FY H1 H2 OTC DEX CEX NFT NFTS ETF ETFS
DAO DAOS DEFI TVL APR APY USD EUR GBP JPY KRW USDC USDT DAI PYUSD BTC ETH SOL XRP BNB ADA DOGE LTC XMR ZEC TRX AVAX
LINK UNI AAVE HYPE L1 L2 ZK EVM API SDK MCP LLM GPU CPU ATM ATMS P2P B2B FUD ATH FOMC CPI PPI SWIFT IBAN ID KYB TGE
STO SAFT ESG REIT SPAC LP GP MOU NDA SOP EOD ETA TBD AMA DM OK""".split())
_LEGAL_WORD = _rx(
    r"(?:charg(?:es|ed)|indict(?:s|ed)|arrest(?:s|ed)|sentenc(?:es|ed)|convict(?:s|ed)|su(?:es|ed)|plead(?:s|ed)|pled|"
    r"extradit(?:es|ed)|jail(?:s|ed)|fin(?:es|ed)|accus(?:es|ed)|faces?|faced|pardon(?:s|ed)|acquit(?:s|ted)|appeals?|"
    r"appealed|den(?:ies|ied)|admit(?:s|ted)|gets?|got|released|freed|detain(?:s|ed)|testif(?:ies|ied)|settl(?:es|ed)|"
    r"subpoena(?:s|ed)|sanction(?:s|ed)|bann?(?:s|ed)|barred|guilty|liable|"
    r"verdict|trial|conviction|sentencing|sentence|case|lawsuit|suit|appeal|pardon|plea|indictment|arrest|extradition|"
    r"hearing|probe|charges|ruling)")
_SPEECH_WORD = _rx(
    r"(?:says?|said|tells?|told|warns?|warned|claims?|claimed|argues?|argued|calls?|called|urges?|urged|slams?|blasts?|"
    r"defends?|defended|vows?|pitch(?:es|ed)|predicts?|expects?|thinks?|believes?|sees|backs?|backed|praises?|"
    r"critici[sz]es?|proposes?|proposed|introduces?|introduced|unveils?|unveiled|signs?|signed|press(?:es|ed)|"
    r"push(?:es|ed)|announces?|announced|reveals?|revealed|confirms?|confirmed|hints?|teases?|floats?|touts?|pledges?|"
    r"promises?|wants?|asks?|asked|returns?|returned|joins?|leaves?|quits?|resigns?|steps)")
_LEGAL_ACTIVE = _rx(
    r"(?:charg(?:es|ed)|indict(?:s|ed)|arrest(?:s|ed)|sentenc(?:es|ed)|convict(?:s|ed)|su(?:es|ed)|extradit(?:es|ed)|"
    r"jail(?:s|ed)|fin(?:es|ed)|accus(?:es|ed)|alleg(?:es|ed)|pardon(?:s|ed)|acquit(?:s|ted)|detain(?:s|ed)|"
    r"subpoena(?:s|ed)|sanction(?:s|ed)|bann?(?:s|ed)|bars|blacklists?|against|v\.?|vs\.?|versus)")
_LEGAL_LINK = _rx(r"(?:of|for|by|from)")
_VERB_OR_FUNCTION = frozenset(w for w in GENERIC_WORDS)
_TOKEN = re.compile(r"\[named person\]|\[non-English text\]|[$]?[A-Za-z0-9][\w$.&'’/+-]*")
_DOMAINISH = re.compile(r"^[A-Za-z0-9-]+\.(?:com|io|fun|fi|xyz|org|net|co|ai|app|finance|exchange|money|news|markets|gg|so)$",
                        re.IGNORECASE)

_MODIFIER = re.compile(r"-(?:linked|backed|based|focused|owned|related|tied|led|affiliated|driven|style|era|run|issued|"
                       r"pegged|denominated|regulated|friendly|native|powered|like|only|wide|controlled|listed|"
                       r"sponsored|approved|registered|licensed|aligned|funded)$", re.IGNORECASE)
_BOOK = {}


def _allow(*keys):
    return classify._allowlist_names(tuple(keys))


def _name_book():
    """Every name the lane may write down, lower-cased -> (display, kind). kind: org, chain, authority, place, term,
    media. Built once from the news gate's allowlist plus the lane's own lists."""
    if _BOOK:
        return _BOOK
    display = {}
    try:
        with open(classify._ALLOWLIST, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        data = {}
    for key, kind in (("organisations", "org"), ("protocols", "org"), ("securityFirms", "org"), ("publishers", "media"),
                      ("chains", "chain"), ("agencies", "authority"), ("places", "place"), ("terms", "term"),
                      ("show", "term"), ("attributedGroups", "term")):
        for name in data.get(key) or []:
            if isinstance(name, str) and name.strip():
                display.setdefault(name.lower(), (name, kind))
    for name in KNOWN_ORGS:
        display.setdefault(name.lower(), (name, "org"))
    for name in MEDIA:
        display.setdefault(name.lower(), (name, "media"))
    for name in KNOWN_TERMS:
        display.setdefault(name.lower(), (name, "term"))
    for name in KNOWN_AUTHORITIES:
        display.setdefault(name.lower(), (name, "authority"))
    for name in PLACES.replace("\\", "").split("|"):
        display.setdefault(name.lower(), (PLACE_NAME.get(name, name), "place"))
    _BOOK.update(display)
    return _BOOK


_KNOWN_RX = {}


def _known_spans(title, title_case):
    """[(start, end, display, kind)] for every known name written in the title, longest first, never overlapping. An
    ordinary-word name (AMBIGUOUS_NAMES) counts only as written in the list and, in a Title Case headline, only when
    it opens the headline."""
    book = _name_book()
    if "rx" not in _KNOWN_RX:
        names = sorted(book, key=len, reverse=True)
        _KNOWN_RX["rx"] = re.compile(r"(?<![\w.$])(?:" + "|".join(re.escape(n) for n in names) + r")(?![\w])(?!\.\w)",
                                     re.IGNORECASE)
    spans = []
    for match in _KNOWN_RX["rx"].finditer(title):
        low = match.group(0).lower()
        shown, kind = book[low]
        written = match.group(0)
        if low in AMBIGUOUS_NAMES or (kind == "term" and len(low) <= 3):
            if written != shown and written != shown.upper():
                continue
            if title_case and match.start() > 0 and low in AMBIGUOUS_NAMES:
                continue
        elif " " not in low and written[:1].islower() and shown[:1].isupper() and kind != "term":
            continue  # "tether" the verb, "base" the noun: a one-word name must be capitalised as a name
        spans.append((match.start(), match.end(), shown, kind))
    return spans


def _plain_word(token):
    word = token.strip("\"'‘’“”()[]!?,;:.")
    word = re.sub(r"['’]s$", "", word)
    return re.sub(r"s['’]$", "s", word)


def _is_cap(token):
    word = token.lstrip("\"'‘’“(")
    return bool(word) and (word[0].isupper() or (word[0].isdigit() and any(ch.isalpha() for ch in word)))


def _generic(word, vocabulary=frozenset(), strict=False):
    """An ordinary word, a number, a ticker or a generic acronym: never a name. strict: at a legal or speech verb,
    where only the static list counts (a surname that is also an ordinary word, such as "Sun" or "Storm", is not
    cleared by the run's vocabulary)."""
    plain = _plain_word(word)
    low = plain.lower()
    if not plain or not re.search(r"[A-Za-z]", plain):
        return True
    if low in GENERIC_WORDS or low in MORE_PLACES:
        return True
    bare = plain[:-1] if plain.endswith("s") and plain[:-1].isupper() else plain   # "RWAs", "ETFs"
    if bare.isupper() and (bare in _GENERIC_ACRONYMS or bare + "S" in _GENERIC_ACRONYMS):
        return True
    if plain.startswith("$") or re.fullmatch(r"\d[\w.,%$+-]*", plain) or re.fullmatch(r"[A-Za-z]?\d+[A-Za-z%]*", plain):
        return True
    if low in safety._PLACES or low in safety._DEMONYMS:
        return True
    if "-" in plain and len(plain) > 3:
        parts = [p for p in plain.split("-") if p]
        book = _name_book()
        if len(parts) > 1 and all(_generic(p, vocabulary, strict) or (p.lower() in book and p.lower() not in AMBIGUOUS_NAMES)
                                  for p in parts):
            return True   # "Ex-FTX", "Own-Platform", "Bitcoin-backed": ordinary words and known names only
    if not strict and (low in vocabulary or _acronym(plain)):
        return True
    return False


# initials that name a person, never an organisation (the redactor's own list covers CZ and SBF)
_PERSON_INITIALS = frozenset("SBF CZ RFK AOC MBS DJT JFK FDR LBJ MTG DSK KSI MBZ".split())


def _acronym(plain):
    """An all-caps word of three to six letters (a ticker, a company's acronym): not a person's name on its own,
    unless it is one of the initials people go by."""
    return bool(re.fullmatch(r"[A-Z]{3,6}s?", plain)) and plain.rstrip("s") not in _PERSON_INITIALS


def vocabulary_of(items):
    """Lower-case words the run's own text uses as ordinary words (written in lower case inside a sentence): a
    capitalised headline word that is one of them is an ordinary word, not a name."""
    words = set()
    for item in items:
        for field in ("excerpt", "title"):
            text = item.get(field) or ""
            for match in re.finditer(r"(?<=[a-z,;] )([a-z][a-z'’-]{2,})\b", text):
                words.add(match.group(1))
    return frozenset(words)


def is_title_case(title):
    """Headline-style capitalisation: the redactor's own test, and short headlines it cannot judge ("Crypto Market
    Structure Basics"): at least two longer words after the first, 70% of them capitalised."""
    if safety._title_case(title):
        return True
    words = [w for w in re.findall(r"[A-Za-z][A-Za-z'’-]*", title)[1:] if len(w) >= 4]
    return len(words) >= 2 and sum(1 for w in words if w[0].isupper()) / len(words) >= 0.7


class Names:
    """What the fail-closed name check found in one headline."""
    __slots__ = ("orgs", "authorities", "places", "lead_place", "unresolved", "evidenced", "placeholder", "generic_authority",
                 "court", "org_spans", "lead_person", "things", "objects")

    def __init__(self):
        self.orgs = []          # [(display, known: bool)] organisations that are not authorities
        self.authorities = []   # [(display, level)]
        self.places = []        # display names, in headline order
        self.lead_place = None  # the place that opens the headline or stands before an authority word
        self.unresolved = []    # capitalised words where a headline puts a name that nothing knows: taken for people
        self.evidenced = []     # names accepted on organisation evidence, not from a list
        self.placeholder = False
        self.generic_authority = False
        self.court = False
        self.org_spans = []     # [(start, end, display)] of known organisations in the headline
        self.lead_person = False   # the headline opens with a person (a redacted name, or a word nothing can place)
        self.things = []        # names of products, upgrades and laws ("<Name> upgrade", "<Name> Act")
        self.objects = []       # organisations named only after a preposition ("... Fund on Nasdaq"): never an actor of
                                # a business story


_OBJECT_BEFORE = _rx(r"\b(?:on|at|in|via|for|to|from|of|by|onto|into)\s+(?:the\s+)?$")
_PRODUCT_AFTER = _rx(r"\s{1,3}(?:etfs?|etps?|etns?|funds?|trusts?|futures|index|tracker)\b")


def read_names(title, excerpt="", own=(), vocabulary=frozenset(), category=None):
    """Names in a headline that existing redaction has already passed over (title: sanitised by the radar's rules).

    Known organisations, authorities and places are read from the lists. Every other capitalised word where a
    headline puts a name is judged: organisation evidence (an organisation word after it, a domain, a descriptor such
    as "exchange <Name>" in the headline or the excerpt) makes it an organisation; a thing noun after it makes it a
    product or a law; anything else is unresolved, and unresolved means a person."""
    out = Names()
    title = title or ""
    out.placeholder = safety.PERSON in title
    title_case = is_title_case(title)
    spans = _known_spans(title, title_case)
    own = {o.lower() for o in own if o}
    covered = []
    for start, end, shown, kind in spans:
        if any(start < e and s < end for s, e in covered):
            continue
        covered.append((start, end))
        if shown.lower() in own:
            continue
        if kind in ("org", "chain"):
            if start > 0 and _PRODUCT_AFTER.match(title[end:]):
                # "Fidelity Files for Spot Chainlink Fund": the fund's asset, never a second actor
                if shown not in out.things:
                    out.things.append(shown)
                continue
            if kind == "org":
                out.org_spans.append((start, end, shown))
                if start > 0 and _OBJECT_BEFORE.search(title[:start]) and shown not in out.objects:
                    out.objects.append(shown)
            # a chain is an actor only in a launch story it opens ("Stellar's Bell Upgrade Goes Live"), never
            # because its coin is mentioned
            if kind == "chain" and not (category == "launch" and start == 0):
                continue
            if not any(o[0] == shown for o in out.orgs):
                out.orgs.append((shown, True, kind))
        elif kind == "place" and shown not in out.places:
            out.places.append(shown)
    for pattern, name, level in AUTHORITY_NAMES:
        if pattern.search(title) and (name, level) not in out.authorities:
            out.authorities.append((name, level))
    out.generic_authority = bool(_GENERIC_AUTHORITY.search(title))
    out.court = bool(_COURT_WORD.search(title))
    lead = re.match(r"^(" + PLACES + r")(?![\w])", title)
    near = re.search(r"(?<![\w.])(" + PLACES + r")(?:['’]s)?\s+(?:\w+\s+)?(?i:courts?|judges?|jury|regulators?|watchdog|"
                     r"authorit(?:y|ies)|police|prosecutors?|lawmakers?|senators?|government|parliament|ministry|"
                     r"central bank|staff)\b", title)
    hit = lead or near
    if hit:
        out.lead_place = PLACE_NAME.get(hit.group(1), hit.group(1))

    tokens = [(m.group(0), m.start(), m.end()) for m in _TOKEN.finditer(title)]

    def is_known(index):
        token, start, end = tokens[index]
        if any(s <= start and end <= e for s, e in covered):
            return True
        letters = [start + k for k, ch in enumerate(token) if ch.isalnum()]
        if re.search(r"['’]s$", token):
            letters = letters[:-1]
        return bool(letters) and all(any(s <= pos < e for s, e in covered) for pos in letters)

    judged = {}

    def judge(indexes, strict):
        """Unknown capitalised words among these token indexes, as contiguous groups, each judged."""
        indexes = [i for i in indexes if not (i in judged and (judged[i] or not strict))]
        for i in indexes:
            judged[i] = strict
        group_words, groups = [], []
        for i in indexes:
            token = tokens[i][0]
            unknown = (token not in (safety.PERSON, safety.FOREIGN) and _is_cap(token) and not is_known(i)
                       and not _generic(token, vocabulary, strict))
            # "Trump-backed", "Nvidia-driven": the word before the suffix is the name
            suffix = _MODIFIER.search(_plain_word(token))
            if suffix and unknown:
                head = _plain_word(token)[:suffix.start()]
                unknown = bool(head) and head.lower() not in _name_book() and not _generic(head, vocabulary, strict)
            if unknown:
                group_words.append(i)
            elif group_words:
                groups.append(group_words)
                group_words = []
        if group_words:
            groups.append(group_words)
        for found in groups:
            name = " ".join(_plain_word(tokens[i][0]) for i in found)
            nxt = tokens[found[-1] + 1][0] if found[-1] + 1 < len(tokens) else ""
            prev = tokens[found[0] - 1][0] if found[0] > 0 else ""
            nxt_low, before = _plain_word(nxt).lower(), title[:tokens[found[0]][1]]
            if _PERSON_BEFORE.search(before):
                verdict = "person"
            elif _DOMAINISH.match(name.replace(" ", "")) or nxt_low in ORG_SUFFIX or _described(name, title, excerpt):
                verdict = "org"
            elif nxt_low in THING_NOUNS and not strict:
                verdict = "thing"
            elif re.search(r"['’]s$", prev) and is_known(found[0] - 1) and not strict:
                verdict = "thing"   # "Kraken's Krak": a known organisation's product
            else:
                verdict = "person"
            if verdict == "org":
                if nxt_low in ORG_SUFFIX:
                    name = f"{name} {_plain_word(nxt)}"
                if name not in out.evidenced:
                    out.evidenced.append(name)
            elif verdict == "thing" and name not in out.things:
                out.things.append(name)
            elif verdict == "person" and name not in out.unresolved:
                out.unresolved.append(name)

    if not tokens:
        return out
    caps = [i for i, (token, _, _) in enumerate(tokens) if _is_cap(token)]

    def word(index):
        return _plain_word(tokens[index][0]).lower() if 0 <= index < len(tokens) else ""

    def stops(index):
        return title[tokens[index][2]:tokens[index][2] + 1] in (",", ":", ";")

    # P1: a capitalised word that opens the headline and that nothing knows (with the unknown words right after it)
    lead_run = []
    for i in range(min(3, len(tokens))):
        if not _is_cap(tokens[i][0]) or is_known(i) or _generic(tokens[i][0], vocabulary, True) and not lead_run:
            break
        if lead_run and (word(i) in _FUNCTION or _SPEECH_WORD.fullmatch(word(i)) or _LEGAL_WORD.fullmatch(word(i))
                         or _generic(tokens[i][0], vocabulary, False)):
            break
        lead_run.append(i)
        if stops(i):
            break
    out.lead_person = title.lstrip("\"'‘“ ").startswith(safety.PERSON)
    if lead_run:
        after = lead_run[-1] + 1
        strict_lead = bool(_LEGAL_WORD.fullmatch(word(after)) or _SPEECH_WORD.fullmatch(word(after))
                           or title[tokens[lead_run[-1]][2]:tokens[lead_run[-1]][2] + 1] == ":")
        before = len(out.unresolved)
        judge(lead_run, strict_lead)
        out.lead_person = out.lead_person or len(out.unresolved) > before
    # P2: a name before a colon at the start, and an attribution after the last colon
    colon = re.match(r"^([^:]{1,40}):\s", title)
    if colon:
        judge([i for i, (_, start, end) in enumerate(tokens) if end <= colon.end(1)][:3], True)
    tail = re.search(r":\s*([^:]{1,40})$", title)
    if tail and len(tail.group(1).split()) <= 3:
        judge([i for i, (_, start, _) in enumerate(tokens) if start >= tail.start(1)], True)
    for j, (token, start, end) in enumerate(tokens):
        low = _plain_word(token).lower()
        # P3: the capitalised run right before a legal or speech word
        if _LEGAL_WORD.fullmatch(low) or _SPEECH_WORD.fullmatch(low):
            run, i = [], j - 1
            while i >= 0 and len(run) < 3 and _is_cap(tokens[i][0]) and title[tokens[i][2]:tokens[i + 1][1]].strip() == "":
                run.insert(0, i)
                i -= 1
            if run:
                judge(run, True)
        # P4: the capitalised run right after a legal verb, "against", "v." or a legal noun and "of", "for", "by"
        after = _LEGAL_ACTIVE.fullmatch(low) or (
            _LEGAL_LINK.fullmatch(low) and j and _LEGAL_WORD.fullmatch(_plain_word(tokens[j - 1][0]).lower()))
        if after:
            run, i = [], j + 1
            if i < len(tokens) and tokens[i][0].lower() in ("the", "a", "an"):
                i += 1
            while i < len(tokens) and len(run) < 3 and _is_cap(tokens[i][0]):
                run.append(i)
                if title[tokens[i][2]:tokens[i][2] + 1] in (",", ":", ";"):
                    break
                i += 1
            if run:
                judge(run, True)
    # P5: in a sentence-case headline every capitalised word after the first is a proper noun
    if not title_case:
        judge([i for i in caps if i > 0], False)
    return out


_FUNCTION = frozenset("""a an the and or but nor for of in on at to by with from into onto over under after before amid as
than via per is are was were be has have had will would could may might not no""".split())


def _is_name_shaped(token):
    return bool(re.search(r"[a-z][A-Z]|\d", token))


def _described(name, title, excerpt):
    """Organisation evidence for a name nothing lists: "exchange <Name>", "<Name>, a ... lender", "<Name>'s platform",
    in the headline or the excerpt."""
    esc = re.escape(name)
    for text in (title or "", excerpt or ""):
        # "exchange <Name>", written as in the headline; never "the firm <Name> founded" (a person's firm)
        if re.search(rf"\b(?i:{_DESCRIPTOR})\s+{esc}(?![\w-])(?!\s+(?i:founded|co-founded|started|created|built|owns|"
                     rf"owned|runs|ran|heads|headed|leads|led|controls|controlled)\b)", text):
            return True
        if re.search(rf"(?<![\w-]){esc},\s+(?:a|an|the)\s+(?:[\w-]+\s+){{0,4}}{_DESCRIPTOR}\b", text):
            return True
        if re.search(rf"(?<![\w-]){esc}['’]s\s+(?:[\w-]+\s+)?(?:platform|protocol|network|app|exchange|mainnet|testnet|"
                     rf"users|customers|clients|shareholders|board|subsidiary|parent|unit|arm|validators|ecosystem|"
                     rf"roadmap|products?|services?|stablecoin|blockchain|chain)\b", text):
            return True
        if re.search(rf"(?<![\w-]){esc}\s+is\s+(?:a|an|the)\s+(?:[\w-]+\s+){{0,4}}{_DESCRIPTOR}\b", text):
            return True
    return False


# ---------------------------------------------------------------- item rules

_TECH = _rx(r"\b(?:upgrad\w+|hard fork|soft fork|forks?|mainnet|testnet|eip-?\d+|bip-?\d+|clients?|v\d+(?:\.\d+)*|"
            r"developers?|devs|core|activat\w+|roadmap|foundation|validators?)\b")
_ASSET_WORD = _rx(r"\b(?:" + _COINS + r"|altcoins?|memecoins?|markets?|traders|options|futures|stocks|shares|"
                  r"(?-i:BTC|ETH|SOL|XRP|BNB|DOGE|ADA|ZEC|LTC|XMR|TRX|AVAX|LINK|UNI|AAVE|HYPE|\$[A-Z]{2,6}))\b")
_LAW_ENFORCEMENT = _rx(r"(?-i:\b(?:DOJ|FBI|Europol|Interpol)\b)|\b(?:justice department|department of justice|police|"
                       r"prosecutors?|attorney general|courts?|judges?|jury|tribunal)\b")
_ORDER_NOUN = _rx(r"\b(?:without|with|under|by|a|the|no) (?:a )?court order\b|\brules for\b")
_DRAFTING = _rx(r"\b(?:propos\w+|drafts?|consultation|bills?|rules?|plan|package|framework)\b")
# a headline that ends with its source ("...: FT", "...: Report"): a relayed report
_TAIL_SOURCE = re.compile(r":\s*(?:FT|WSJ|NYT|Bloomberg|Reuters|CNBC|Fortune|Axios|Politico|Semafor|Nikkei|Yonhap|"
                          r"The Information|Report|Reports|Sources)\s*$")
_GIVES_RELIEF = _rx(r"\b(?:giv(?:e|es)|gave|grants?|granted|issues?|issued|signs?|signed)\b[^.;:]{0,30}"
                    r"\b(?:relief|no-action|licen[cs]e|approval|decree|final rule)\b")
_REGULATED_RX = {}
# a stock exchange or a central bank is a regulated institution whatever its name ("Brazil's stock exchange teams up with
# major banks to launch real-pegged stablecoin")
_REGULATED_VENUE = _rx(r"\b(?:stock exchange|bourse|central bank)\b")


def _tags(item):
    return {c.lower() for c in item.get("categories") or [] if isinstance(c, str)}


def _regulated_actor(title):
    """A regulated institution or a named authority acts: its token or fund is a product type, not a promotion."""
    if "rx" not in _REGULATED_RX:
        _REGULATED_RX["rx"] = re.compile(r"(?<![\w.])(?:" + "|".join(
            re.escape(n) for n in sorted(REGULATED_INSTITUTIONS, key=len, reverse=True)) + r")(?![\w])")
    return bool(_REGULATED_RX["rx"].search(title) or _REGULATED_VENUE.search(title)
                or any(p.search(title) for p, _, _ in AUTHORITY_NAMES))


def _old_year(title, run_year):
    """A year before the run's own that dates the act itself ("the SEC's 2023 lawsuit", "since 2018"), never one that
    describes what changes now ("ending 2017 ICO ban")."""
    for match in _OLD_YEAR.finditer(title):
        if int(match.group(1)) >= run_year:
            continue
        if _OLD_YEAR_AFTER.match(title[match.end():]) or _OLD_YEAR_BEFORE.search(title[:match.start()]):
            return True
    return False


# A security precaution, a paused or restored product after a security review, a security patch or an urgent upgrade
# is a security item: the security lanes read it, this lane never files it as company news or a launch
_SPAN = r"(?:[^.;:]|(?<=\d)\.(?=\d))"   # within one clause; a version number's dot ("Mythos 5.2") does not end it
SECURITY_ITEM = _rx(
    r"\b(?:paus\w+|halt\w*|suspend\w*|freez\w+|disabl\w+|restor\w+|resum\w+|re-?enabl\w+)\b" + _SPAN + r"{0,60}?"
    r"\b(?:after|following|amid|over|pending|during)\b" + _SPAN + r"{0,40}?\b(?:security|vulnerabilit\w+|bugs?|flaws?|"
    r"exploits?|audits?|incidents?)\b"
    r"|\b(?:patch\w*|fix(?:es|ed)?)\b" + _SPAN + r"{0,40}?\b(?:flaws?|bugs?|vulnerabilit\w+|exploits?|cves?)\b"
    r"|\b(?:critical|urgent|immediate|emergency|security)\s+(?:[\w-]+\s+)?(?:upgrade|update|patch|fix|release)s?\b")
_SECURITY_SECTION = re.compile(r"/(?:news/)?security/")
# "<Country>'s ... rules take effect March 1": the country's rule, whatever verb is missing before it
PLACE_RULE = re.compile(r"^(?:" + PLACES + r")['’]s\s+(?:[\w-]+\s+){0,4}?(?i:rules?|laws?|regulations?|bans?|tax(?:es)?|"
                        r"framework|regime|requirements?)\b[^.;:]{0,40}?\b(?i:takes? effect|took effect|comes? into force|"
                        r"came into force|becomes? law)\b")
# in a markets section, a firm's own business event is still news ("... trading firm Auros is winding down operations",
# "Ripple's lending plan moves closer to ...") once every price rule has passed it
_MARKETS_EVENT = _rx(r"\b(?:wind(?:s|ing)? down|shut(?:s|ting)? down|shutdowns?|delist\w*|lays? off|laid off|"
                     r"closes? (?:its )?(?:doors|operations|business)|ceases? operations|"
                     r"lending (?:plan|proposal|amendments?)|vote threshold|validator votes?|governance vote)\b")
_PENDING = _rx(r"\b(?:pending (?:a |the |final )?(?:vote|approval|review|signature|ratification)|"
               r"subject to (?:a |final |regulatory |court )?(?:approval|vote|review)|still (?:needs|requires|must|has to)|"
               r"has yet to|have yet to|not yet (?:in force|law|approved|final|live|completed|closed)|"
               r"awaits? (?:a |final |regulatory )?(?:vote|approval|signature)|if (?:approved|passed|adopted|ratified)|"
               r"expected to (?:close|complete|take effect|launch|go live))\b")
_FIRST_STEP = _rx(r"\b(?:preliminary|provisional|in[- ]principle|conditional)\b")
# what follows these words is background, not the headline's own act ("CFTC sets new rules as more firms seek entry")
_SUBORDINATE = _rx(r"\s+(?:as|while|after|amid|despite|before|ahead of|following|even as)\s+")


# Words that describe the background or the old state of things, never the act itself. They are blanked (same length,
# so every offset still points into the stored text) before a stage is read.
_BACKGROUND = (
    # "after delays", "following a postponement": what happened before
    _rx(r"\b(?:after|following|despite|amid|ahead of|because of|due to|ending)\s+(?:[\w’'.-]+\s+){0,4}?"
        r"(?:delays?|postponements?|setbacks?|pauses?|halts?)\b"),
    # "Delayed Glamsterdam Testnet Upgrade", "the long-delayed rollout": an adjective, not this act's verb
    _rx(r"\b(?:for|the|a|an|its|their|of|on|to|after|despite) (?:long-|much-|twice-|oft-)?delayed\b|"
        r"^(?:long-|much-)?delayed\b"),
    # a sentence about the old rule or the past ("Under existing rules, Sepblac could only suspend accounts ...")
    _rx(r"(?:^|(?<=[.;!?] ))(?:under (?:the )?(?:existing|current|old|previous|earlier|present) (?:rules?|laws?|regime|"
        r"framework|system)|previously|until now|currently|in the past|before (?:the|this) (?:change|decree|rule|law)|"
        r"the decision comes after|this comes after|it comes after)\b[^.;!?]*"),
    # what a document says (its content), never how far it is: "Section 5 calls for ...", "Article 3 would ..."
    _rx(r"\b(?:section|article|clause|paragraph)\s+\d+\w*\b[^.;!?]*"),
    # a past event told as background in the excerpt ("was delayed in October after concerns ...")
    _rx(r"\b(?:was|were|had been) (?:delayed|postponed|paused|halted)\b[^.;!?]*"),
)


def _stage_view(text):
    """The text with its background blanked: the stage is read only from what is said about the act itself."""
    text = text or ""
    for pattern in _BACKGROUND:
        text = pattern.sub(lambda m: " " * len(m.group(0)), text)
    return text


_TAKES_EFFECT_END = _rx(r"(?:takes?|taking|took) effect\s*$|(?:comes?|coming|came) into (?:force|effect)\s*$")


def stage_of(category, title, excerpt=""):
    """(stage, field, clause): the first row of the category's table that the headline matches; when the headline has
    no stage word, a PROVISIONAL stage the excerpt gives; else the least final stage with no evidence ("stage not
    stated", or "alleged" for a legal action). A final stage always needs the headline's own word: an excerpt that
    mentions "blocked" or "approved" in passing decides nothing. Background (an old rule, earlier delays, what a
    document's sections say) never gives a stage."""
    title = title or ""
    main = _SUBORDINATE.split(title, maxsplit=1)[0]
    if _TAKES_EFFECT_END.search(main):
        # "X to take effect after Y signs it": the clause after "after" is the act's condition, not background
        main = title
    for field, text in (("title", main), ("title", title), ("excerpt", excerpt or "")):
        view = _stage_view(text)
        relief = _GIVES_RELIEF.search(view) if category == "regulation" and field == "title" else None
        if relief and _FIRST_STEP.search(view):
            relief = None   # "gives preliminary approval" is a step, not the final act
        for stage, pattern in STAGES[category]:
            match = pattern.search(view)
            if not match:
                continue
            if field == "excerpt" and stage not in PROVISIONAL[category]:
                continue
            if relief and stage in PROVISIONAL[category]:
                continue
            if field == "title" and stage not in PROVISIONAL[category]:
                pending = _PENDING.search(excerpt or "")
                if pending:
                    # the headline's word is final, the outlet's own text says the act still waits for a step
                    step = {"regulation": "advanced", "enforcement": "alleged", "launch": "announced",
                            "company": "announced"}[category]
                    return step, "excerpt", _clause(excerpt, pending.start(), pending.end())
            return stage, field, _clause(text, match.start(), match.end())
        if relief:
            return "passed", field, _clause(text, *relief.span())
    return DEFAULT_STAGE[category], None, None


def outcome_of(stage, text):
    """Who a legal action's stage favours, from the wording: pending, settled, for, against or unknown."""
    if stage == "alleged":
        return "pending"
    if stage == "settled":
        return "settled"
    if OUTCOME_FOR.search(text or ""):
        return "for"   # "conviction overturned" is a decision for the defending party
    if OUTCOME_AGAINST.search(text or ""):
        return "against"
    return "unknown"


def stage_label(stage, outcome=None):
    if stage == "decided":
        return OUTCOME_LABEL.get(outcome or "unknown", OUTCOME_LABEL["unknown"])
    return STAGE_LABEL[stage]


def stage_class(category, stage):
    return "provisional" if stage in PROVISIONAL[category] else "final"


# a clause ends at a sentence or clause mark, never after an abbreviation ("Dec. 2", "U.S. rules", "No. 3")
_ABBREV = ("Jan", "Feb", "Mar", "Apr", "Jun", "Jul", "Aug", "Sep", "Sept", "Oct", "Nov", "Dec", "No", "Inc", "Corp", "Ltd",
           "Co", "St", "Mr", "Ms", "Mrs", "Dr", "vs", "U.S", "U.K", "U.N", "E.U", "Jr", "Sr", "Gov", "Sen", "Rep")
_CLAUSE_SEP = re.compile("".join(rf"(?<!\b{re.escape(a)})" for a in _ABBREV if len(a) <= 4 and "." not in a)
                         + r"(?<!\bU\.S)(?<!\bU\.K)(?<!\bU\.N)(?<!\bE\.U)(?<!\bSept)"
                         + r"[.;:!?](?=\s|$)|,\s|\s[—–]\s")


def _clause(text, start, end):
    """The clause of text that holds [start, end): always a substring of text."""
    begin = 0
    for sep in _CLAUSE_SEP.finditer(text[:start]):
        begin = sep.end()
    stop = _CLAUSE_SEP.search(text, end)
    return text[begin:stop.start() if stop else len(text)].strip()


def assess_general(item, source, security=None, run_date=None):
    """One parsed item against the lane's rules: {keep, reason, category, stage, outcome, flags, stageField}. The
    first rule that hits decides. security: classify.assess(item, source), computed here when not given."""
    cfg = source.get("general") or {}
    title, excerpt, url = item.get("title") or "", item.get("excerpt") or "", item.get("url") or ""
    path = urllib.parse.urlsplit(url).path
    tags = _tags(item)
    text = f"{title}. {excerpt}"

    def has(key):
        return any(p in path for p in cfg.get(key, ()))

    def tag(key, extra=frozenset()):
        return bool(tags & ({x.lower() for x in cfg.get(key, ())} | set(extra)))

    def drop(reason):
        return {"keep": False, "reason": reason, "category": None, "stage": None, "outcome": None, "flags": {}}

    if classify._exclusion(item, source) is not None or classify.sensitive_hold_any(item):
        return drop("source-rule")
    if (item.get("sponsored") or tag("sponsoredTags", SPONSORED_TAGS) or _SPONSORED_PATH.search(path)
            or WIRE.search(excerpt) or DATELINE.search(excerpt) or PRESS_RELEASE.search(excerpt)):
        return drop("sponsored")
    if has("opinionUrlPatterns") or tag("opinionTags", OPINION_TAGS) or OPINION_TITLE.search(title):
        return drop("opinion")
    if (has("roundupUrlPatterns") or cluster.ROUNDUP_URL_RE.search(url) or ROUNDUP_TITLE.search(title)
            or ROUNDUP_EXCERPT.search(excerpt)):
        return drop("roundup")
    tail = EXPLAINER_TAIL.search(title)
    if tail and title[:tail.start()].strip() and not EXPLAINER_TITLE.search(title[:tail.start()]):
        # a news headline with an explainer tail is news: every rule below reads the head only
        title = title[:tail.start()].strip()
    if has("explainerUrlPatterns") or tag("explainerTags") or EXPLAINER_TITLE.search(title):
        return drop("explainer")
    if tag("offTopicTags") and not STRONG_CRYPTO.search(title):
        # a strong crypto word in the headline overrides an off-topic section tag ("Technology")
        return drop("off-topic")
    if OFFTOPIC.search(title) and not GENERAL_CONTEXT.search(text):
        return drop("off-topic")
    if not cfg.get("native") and not GENERAL_CONTEXT.search(f"{text} {' '.join(tags)} {re.sub(r'[^A-Za-z0-9]+', ' ', path)}"):
        return drop("off-topic")
    if not PREDICTION_MARKETS_IN_SCOPE and OUT_OF_SCOPE.search(text) and not IN_SCOPE_ANYWAY.search(title):
        return drop("out-of-scope")
    run_year = run_date.year if run_date else int((item.get("publishedUtc") or "9999")[:4])
    if RETROSPECTIVE.search(title) or _old_year(title, run_year):
        return drop("retrospective")
    if source.get("securityLanes", True) and _SECURITY_SECTION.search(path):
        return drop("security-item")   # the outlet's security section: the security lanes read it
    if (safety.price_talk(title) or ASSET_MOVE.search(title) or FLOW.search(title) or METRIC_MOVE.search(title)
            or MARKET_REACTION.search(title) or (MARKET_SUBJECT.search(title) and not _TECH.search(title))):
        return drop("price")
    price_section = has("priceUrlPatterns") or tag("priceTags")
    if price_section:
        # filed under markets: kept only when an authority or a legal party opens the headline (its first three
        # words) and no asset, ticker or market word stands before it
        first = " ".join(title.split()[:3])
        opens = AUTHORITY.search(first) or ENF_PARTY.search(first)
        clear = bool(JURISDICTION_LEAD.search(title)) or bool(opens and not _ASSET_WORD.search(first[:opens.start()]))
        if not clear and _MARKETS_EVENT.search(title) and not _ASSET_WORD.search(first):
            clear = True   # a firm's own business event, no asset in the headline's opening
        if not clear:
            if security is None:
                security = classify.assess(item, source)
            if security.get("security") and security.get("incident"):
                # a security follow-up filed under markets ("withdrawals restored after the hack"): the security lanes
                # carry it, and the reason says so (the outcome, excluded here, is the same)
                return drop("security-incident")
            return drop("price")
    if HOLDINGS.search(title) and not (ADDS_SERVICE.search(title) and not re.search(r"\$\d|\btreasur", title, re.I)
                                       and not _BUYS_COINS.search(title)):
        return drop("holdings")
    if RESULTS.search(title) and not legal_not_results(title):
        return drop("financial-results")
    if title.rstrip().endswith("?"):
        return drop("question")
    section = next((v for k, v in cfg.get("sectionCategory", {}).items() if k in path), None)
    if tag("legalTags"):
        section = section or "legal"
    authority = AUTHORITY.search(title) or JURISDICTION_LEAD.search(title)
    place_only = False
    if authority is None and not any(kind == "org" for _, _, _, kind in _known_spans(title, is_title_case(title))):
        # "UK Qualifying Crypto Venues Face ... Ban": a jurisdiction opens the headline and no organisation is named
        # (never "Brazil's stock exchange ...": a possessive names something of that country, not the state)
        authority = re.match(r"(?:" + PLACES + r")(?![\w'’])", title)
        place_only = authority is not None
    acts = REG_ACTION.search(title) or LEGISLATIVE.search(title) or _GIVES_RELIEF.search(title)
    first = " ".join(title.split()[:3])
    named_lead = any(p.search(first) for p, _, _ in AUTHORITY_NAMES) or JURISDICTION_LEAD.search(title)
    drafting = _DRAFTING.search(title)
    business = min((m for m in (LAUNCH.search(title), COMPANY.search(title)) if m), key=lambda m: m.start(), default=None)
    # the authority acts when it stands before the headline's business verb (or there is none): "BlackRock launches
    # fund after SEC approval" is BlackRock's launch
    leads = bool(authority) and (business is None or authority.start() <= business.start())
    police = _LAW_ENFORCEMENT.search(title)
    grants = POWER_GRANT.search(title) and not ENF_PARTY.search(_ORDER_NOUN.sub(" ", title))
    legal = ENF_PARTY.search(_ORDER_NOUN.sub(" ", title)) or (authority and (ENF_AUTH.search(title) or ENF_SOFT.search(title))
                                                              and not drafting)
    # a request made to an authority ("Injective asks SEC to allow ...") and an opinion ("ECB chief favors ...") are
    # nobody's rule
    petition = bool(authority and PETITION.search(title[:authority.start()]))
    remark = bool(REMARK.search(title) and not STRONG_ACT.search(title) and not LEGISLATIVE.search(title))
    if not grants and (legal or (police and not drafting and (business is None or police.start() <= business.start())
                                 and not remark)):
        # a prosecutor, a police force or a court acting is a legal action, whatever verb the outlet chose
        category = "enforcement"
    elif petition or (leads and remark and not grants):
        return drop("no-action")
    elif (LEGISLATIVE.search(title) or PLACE_RULE.search(title) or (leads and (acts or drafting or grants))
          or (named_lead and business)):
        category = "regulation"
    elif leads and not named_lead and not (place_only and business):
        return drop("no-action")   # an official's or a regulator's remark with no act
    elif section == "legal" and acts and not (LAUNCH.search(title) or COMPANY.search(title)):
        category = "enforcement" if ENF_PARTY.search(excerpt) else "regulation"
    elif LAUNCH.search(title):
        category = "launch"
    elif COMPANY.search(title):
        category = "company"
    else:
        return drop("no-action")   # no category from the outlet's section alone
    if category in ("launch", "company"):
        if security is None:
            security = classify.assess(item, source)
        if security.get("security") and security.get("incident"):
            return drop("security-incident")
        if SECURITY_ITEM.search(title):
            return drop("security-item")
        if PROMO.search(title) or (TOKEN_LAUNCH.search(title) and not _regulated_actor(title)):
            return drop("promotion")
    stage, field, clause = stage_of(category, title, excerpt)
    outcome = outcome_of(stage, title if field != "excerpt" else excerpt) if category == "enforcement" else None
    flags = {
        # a link whose slug ends in "-sources" or "-report" carries the outlet's original attribution to unnamed
        # sources ("...-is-winding-down-operations-sources"): a rumour like ": Report" in a headline (2026-11-29)
        "rumour": bool(RUMOUR.search(title) or RUMOUR.search(excerpt) or _TAIL_SOURCE.search(title)
                       or _RUMOUR_SLUG.search(urllib.parse.urlsplit(item.get("url") or "").path)
                       or (GROUP[category] == "business" and (RUMOUR_DEAL.search(title) or RUMOUR_DEAL.search(excerpt)))),
        # trading volume and token moves too, whatever the outlet (repair round 4)
        "priceWording": bool(safety.price_talk(excerpt) or FLOW.search(excerpt) or safety.market_move(excerpt)),
        "promoWording": bool(GROUP[category] == "legal" and (PROMO.search(title) or PROMO.search(excerpt))),
        "priceSection": bool(price_section),
    }
    return {"keep": True, "reason": "kept", "category": category, "stage": stage, "outcome": outcome, "flags": flags,
            "stageField": field, "stageClause": clause}


# ---------------------------------------------------------------- items

class GItem:
    """One kept general item. raw_* never leave the process; title and excerpt are what may be exported."""
    __slots__ = (
        "source", "sid", "tier", "publisher", "item", "raw_title", "raw_excerpt", "title", "excerpt", "published",
        "category", "group", "stage", "outcome", "flags", "stage_field", "names", "orgs", "auth", "places", "topic",
        "distinct", "doc_ref", "url", "url_public", "url_ref", "credit", "on_record", "hedge", "walk_back",
        "full_topic", "jur", "days", "excerpt_orgs",
        "person_party", "org_party", "unresolved", "redactions", "votes", "timing", "carried", "entry",
    )

    def __init__(self, **kw):
        for slot in self.__slots__:
            setattr(self, slot, kw.get(slot))

    @property
    def key(self):
        return self.url_ref or self.url


_CREDIT = re.compile(
    r"\b(?i:according to|citing|first reported by|as reported by|reported by|as first reported by)\s+(?:(?i:a|an|the)\s+)?"
    r"(?:(?i:report|story|article)\s+(?i:by|from|in)\s+)?(?P<a>[A-Z][\w.&'’-]*(?:\s+[A-Z][\w.&'’-]*){0,3})"
    r"|(?P<b>[A-Z][\w.&'’-]*(?:\s+[A-Z][\w.&'’-]*){0,3})\s+(?:first\s+)?(?i:reported|reports)\b"
    r"|\b(?i:told)\s+(?P<c>[A-Z][\w.&'’-]*(?:\s+[A-Z][\w.&'’-]*){0,3})")


def _media_key(name, media):
    low = re.sub(r"['’]s$", "", clean_ws(name).strip(".,:;'’").lower())
    low = _MEDIA_ALIAS.get(low, low)
    if low.startswith("the ") and low[4:] in media:
        low = low[4:]
    return low if low in media else None


def credit_of(item, title, excerpt, publisher, actors, media):
    """The news organisation an item relays, as a group key, or None when it reports on its own. A name the lists do
    not know (and that is not the story's own acting organisation) puts the item in the one shared "unresolved"
    group: outlets that credit somebody the radar cannot place never count as independent of each other."""
    own = (publisher or "").lower()
    acting = {a.lower() for a in actors}
    origin = item.get("origin")
    if isinstance(origin, str) and origin:
        key = _media_key(origin, media)
        if key and key != own:
            return key
    tail = _TAIL_SOURCE.search(title or "")
    if tail:
        return _media_key(tail.group(0).strip(": "), media) or "unresolved"
    for text in (excerpt or "", title or ""):
        for match in _CREDIT.finditer(text):
            name = match.group("a") or match.group("b") or match.group("c") or ""
            low = re.sub(r"['’]s$", "", clean_ws(name).strip(".,:;'’").lower())
            if not low or low == own or low in acting or core_name(low) in acting:
                continue
            if low.split()[0] in classify._NOT_ORIGIN or all(w in GENERIC_WORDS for w in low.split()):
                continue
            if _name_book().get(low, ("", ""))[1] in ("authority", "org", "chain", "place") and not _media_key(name, media):
                continue   # a regulator or a company speaking is the acting side, never a relayed outlet
            return _media_key(name, media) or "unresolved"
    return None


_ACT_NAME = re.compile(r"\b((?:[A-Z][A-Za-z]+\s+){0,3}[A-Z][A-Za-z]+) Act\b")
_VERSION = re.compile(r"\bv(\d+(?:\.\d+){0,2})\b|\bversion (\d+(?:\.\d+){0,2})\b", re.IGNORECASE)
_CASE = re.compile(r"([A-Z][\w.&-]*(?:\s+[A-Z][\w.&-]*){0,2})\s+v\.?s?\.?\s+([A-Z][\w.&-]*(?:\s+[A-Z][\w.&-]*){0,2})")
_MEASURE = re.compile(r"\b([A-Za-z][\w-]*)\s+(bill|ban|tax|law|rules?|framework|regime|licen[cs]e|cap|guidance|order)\b",
                      re.IGNORECASE)
_MEASURE_GENERIC = frozenset("""new draft proposed its the a an this that crypto digital asset assets own first key major
sweeping landmark tough stricter strict final federal state national court judge appeals executive gag restraining
freezing lifts lift ends end to of and on for with over under pass passes sign signs""".split())


_LEGISLATURE_OF = {"US Congress": "US", "US Senate": "US", "US House": "US", "European Parliament": "EU"}


def doc_ref(title, names, group):
    """A document both reports can share: a named Act, an EIP or BIP, a case between two organisations, a version of
    a named product, or (legal stories) a named measure of one jurisdiction ("south korea:ico-ban")."""
    low = title.lower()
    if "mica" in re.findall(r"[a-z]+", low):
        return "act:mica"
    act = _ACT_NAME.search(title)
    if act and not _generic(act.group(1).split()[-1]):
        return "act:" + slugify(act.group(1))
    improvement = re.search(r"\b(eip|bip)[- ]?(\d+)\b", low)
    if improvement:
        return f"{improvement.group(1)}:{improvement.group(2)}"
    known = {o[0].lower() for o in names.orgs} | {a[0].lower() for a in names.authorities}
    case = _CASE.search(title)
    if case and case.group(1).lower() in known and case.group(2).lower() in known:
        return "case:" + slugify(case.group(1)) + "-v-" + slugify(case.group(2))
    version = _VERSION.search(title)
    if version and names.orgs:
        return f"ver:{slugify(names.orgs[0][0])}:{version.group(1) or version.group(2)}"
    if group == "legal":
        # a legislature's bill is its country's ("US House" and "US" name the same bill: "measure:us:reserve-bill"); an
        # agency keeps its own name (the SEC's and the OCC's custody rules are two documents)
        first = names.authorities[0][0] if names.authorities else None
        where = names.lead_place or (_LEGISLATURE_OF.get(first, first) if first else None)
        if where:
            for match in _MEASURE.finditer(title):
                modifier, noun = match.group(1).lower(), match.group(2).lower()
                if modifier in _MEASURE_GENERIC or modifier in GENERAL_STOP or len(modifier) < 3:
                    continue
                noun = {"rules": "rule", "licence": "license"}.get(noun, noun)
                return f"measure:{slugify(where)}:{slugify(modifier)}-{noun}"
    return None


_IRREGULAR_STEMS = {"froze": "freez", "frozen": "freez", "drew": "draw", "drawn": "draw", "laid": "lay", "sold": "sell",
                    "bought": "buy", "set": "set"}
_STEM_ENDINGS = ("ational", "ations", "atory", "ators", "ation", "ator", "ings", "ing", "ied", "ies", "ed", "ial", "al",
                 "es", "e", "y", "s")


def _gstem(word):
    """The lane's own stem (the security lanes keep cluster._stem): possessives off ("Glamsterdam's"), hyphen variants
    joined ("self-custodial" and "self-custody"), verb and adjective forms folded ("freeze", "freezes", "freezing",
    "froze"; "custody", "custodial")."""
    w = safety.fold(word)
    w = re.sub(r"^(?:mid|early|late)-", "", w)   # "mid-December" is December
    w = re.sub(r"['’]s?$", "", w).replace("-", "").replace("'", "").replace("’", "")
    if w in _IRREGULAR_STEMS:
        return _IRREGULAR_STEMS[w]
    w = cluster._stem(w)
    for end in _STEM_ENDINGS:
        if w.endswith(end) and len(w) - len(end) >= 4:
            if end == "y" and w[-2] in "aeiou":
                continue   # "delay" stays "delay"; "custody" becomes "custod"
            return w[:-len(end)]
    return w


def _stems(text, names):
    named = set()
    for name in ([o[0] for o in names.orgs] + [a[0] for a in names.authorities] + names.places + names.evidenced):
        named.update(re.findall(r"[a-z0-9]+", name.lower()))
    words = re.findall(r"[a-z][a-z'’-]{3,}", safety.fold((text or "").replace(safety.PERSON, " ")))
    out = set()
    for w in words:
        bare = re.sub(r"['’]s?$", "", w)
        # the stop list is read as before (the word and its plural fold), never through the wider stem: "reporting"
        # is a topic word even though "report" is a stop word
        if bare in GENERAL_STOP or bare in named or w in GENERAL_STOP or cluster._stem(bare) in GENERAL_STOP:
            continue
        stem = _gstem(w)
        if len(stem) >= 4:
            out.add(stem)
    return frozenset(out)


def _topic(title, names):
    """Stems of the sanitised headline's words of four letters or more, minus the names and the lane's stop words."""
    return _stems(title, names)


def _full_topic(title, excerpt, names):
    """The same stems from the headline and the excerpt together (for the jurisdiction merge rule only)."""
    return _stems(f"{title or ''} {excerpt or ''}", names)


_DAY_RX = re.compile(r"\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b",
                     re.IGNORECASE)


def _days(text):
    """Calendar days a text names ("Dec. 4", "December 15"), as "dec-4": a date two reports share."""
    return frozenset(f"{m.group(1).lower()}-{int(m.group(2))}" for m in _DAY_RX.finditer(text or ""))


def _excerpt_orgs(excerpt):
    """Known organisations an excerpt names ("Banco B3 will issue the token"): a report that names the organisation
    only there still shares it."""
    return frozenset(shown.lower() for _s, _e, shown, kind in _known_spans(excerpt or "", False) if kind == "org")


def _jurisdictions(names):
    """The places and authorities a headline names, as jurisdictions ("FSA" is Japan)."""
    out = {names.lead_place} if names.lead_place else set()
    out.update(AUTH_JURISDICTION.get(a[0], a[0]) for a in names.authorities)
    return frozenset(x.lower() for x in out if x)


def _distinct(title, names):
    """Words that tell one event from another when only an authority is named: numbers, and names of organisations,
    products and laws (never a generic word, an authority or a place)."""
    out = set()
    for match in MONEY_RE.finditer(title):
        out.add(f"${money_value(match):.0f}")
    for number in re.findall(r"(?<![\w$.])\d[\d,]*(?:\.\d+)?%?(?![\w])", ANY_DOLLAR_RE.sub(" ", title)):
        if len(number.strip("%").replace(",", "")) >= 2:
            out.add(number.replace(",", ""))
    for name in [o[0] for o in names.orgs] + names.evidenced:
        out.add(name.lower())
    return frozenset(out)


_PARTY_VERB = (r"(?:" + _LEGAL_WORD.pattern + r"|obtains?|wins?|loses?|secures?|agrees?|pays?|fights?|challenges?|responds?)")
_ORG_BEFORE_LEGAL = _rx(r"^(?:['’]s)?\s+(?:is |was |has been |gets |to be |to )?" + _PARTY_VERB + r"\b")
_LEGAL_NOUN = (r"(?:lawsuits?|suits?|cases?|charges|complaints?|settlements?|settles|settled|probes?|investigations?|"
               r"actions?|claims?|rulings?|judgments?|fines?|penalt(?:y|ies)|orders?|injunctions?|subpoenas?|sanctions|"
               r"verdicts?|trials?|appeals?|indictments?|crackdown)")
_LEGAL_BEFORE_ORG = _rx(r"\b(?:" + _LEGAL_ACTIVE.pattern + r"|" + _LEGAL_NOUN + r"\s+(?:against|with|into|of|on|from|over|for))"
                        r"\s+(?:(?:the|a|an|crypto|exchange|lender|issuer|firm|company|platform|protocol|bank|giant|"
                        r"operator|custodian|[a-z]+-based)\s+){0,3}$")
# "<Org> hack", "<Org> hackers": the organisation names an event, it is not the party
_ORG_AS_EVENT = _rx(r"^(?:['’]s)?\s+(?:hack|exploit|breach|heist|theft|attack|hackers?|exploiters?|drain)\b")
_PERSON_PARTY = _rx(
    PERSON_NOUN.pattern + r"\s+(?:\w+\s+){0,2}(?:charged|indicted|arrested|sentenced|convicted|sued|pleads?|pleaded|pled|"
    r"extradited|jailed|fined|accused|faces?|found (?:guilty|liable)|gets? \w+ (?:years|months)|pardoned|acquitted|"
    r"detained|freed|released)\b|\b(?:" + _LEGAL_ACTIVE.pattern + r")\s+(?:[\w$.,-]+\s+){0,3}?" + PERSON_NOUN.pattern)


def party_of(title, names):
    """(org_party, person_party) for a legal headline: is a known organisation the party of the legal action (right
    before the legal word, or its object, or after "against", "with", "into"), and is a person (a person noun at the
    legal word, a count of people, a redacted or unresolved name)?"""
    person = bool(names.placeholder or names.unresolved or _PERSON_PARTY.search(title) or PEOPLE_COUNT.search(title))
    org = False
    for start, end, _shown in names.org_spans:
        if _ORG_AS_EVENT.match(title[end:]):
            continue
        if _ORG_BEFORE_LEGAL.match(title[end:]) or _LEGAL_BEFORE_ORG.search(title[:start]):
            org = True
    return org, person


# ---------------------------------------------------------------- stories

AUTH_JURISDICTION = {
    "SEC": "US", "CFTC": "US", "DOJ": "US", "FBI": "US", "IRS": "US", "OFAC": "US", "FinCEN": "US", "OCC": "US",
    "FDIC": "US", "FTC": "US", "NYDFS": "US", "Federal Reserve": "US", "US Treasury": "US", "White House": "US",
    "HM Treasury": "UK",
    "US Congress": "US", "US Senate": "US", "US House": "US", "FCA": "UK", "Bank of England": "UK", "ESMA": "EU",
    "EBA": "EU", "ECB": "EU", "European Commission": "EU", "European Parliament": "EU", "MAS": "Singapore",
    "SFC": "Hong Kong", "HKMA": "Hong Kong", "FSA": "Japan", "FSC": "South Korea", "FSS": "South Korea", "RBI": "India",
    "SEBI": "India", "VARA": "UAE", "BaFin": "Germany", "AMF": "France",
}
IMPORTANCE = {
    ("regulation", "in-force"): 1.0, ("regulation", "passed"): 0.9, ("regulation", "withdrawn"): 0.7,
    ("regulation", "advanced"): 0.6, ("regulation", "proposed"): 0.5,
    ("enforcement", "decided"): 0.9, ("enforcement", "settled"): 0.85, ("enforcement", "alleged"): 0.6,
    ("regulation", "considered"): 0.45, ("regulation", "unstated"): 0.45,
    ("launch", "live"): 0.6, ("launch", "postponed"): 0.5, ("launch", "cancelled"): 0.5, ("launch", "announced"): 0.35,
    ("launch", "unstated"): 0.3,
    ("company", "completed"): 0.55, ("company", "announced"): 0.35, ("company", "reported"): 0.2, ("company", "unstated"): 0.3,
}
_TIE = ("enforcement", "regulation", "company", "launch")
NOTE_IDENTIFY = ("Legal story: people are told by role only and are never identified by a combination of details "
                 "(age, town, employer and role).")
NOTE_OWN_CLAIM = ("The company's own claim: say the company says; never repeat performance, safety, audit, backing or "
                  "first, fastest or largest claims as fact.")
NOTE_NO_TIME = "No source text dates the act inside the fresh window: do not say 'this week' or 'today'."
NOTE_SETTLED = "A settlement is not a finding of wrongdoing: never use verdict words for it."
NOTE_FOR = ("The decision favours the defending party (dismissed, acquitted, dropped, overturned or pardoned): never "
            "state the alleged conduct as fact.")
NOTE_WITHHELD = ("The outlets' own wording is withheld: a headline has a name the radar cannot place, which it treats "
                 "as a person's. The text is in the gitignored cache for the owner.")


def _amounts(m):
    return {d for d in m.distinct if d[:1] == "$"}


# act and stage verbs, modals and filler: two reports of different acts share them ("approves", "must", "will"), so
# they never count towards the same act. "allow" and "grant" are kept as topic words: in a power-grant act they are
# its content ("would allow the unit to freeze accounts", "Decree to Allow ... Freezes"), and a different act with the
# same verb is still told apart by its object (_different_modifiers) and its other words.
_ACT_FILLER_WORDS = ("approve approves approved approving approval propose proposes proposed proposal issue issues "
                     "issued issuing plan plans planned planning move moves moved moving must will would could sets "
                     "setting should shall may might").split()
_ACT_FILLER = None


def _act_filler():
    global _ACT_FILLER
    if _ACT_FILLER is None:
        _ACT_FILLER = frozenset(_gstem(w) for w in _ACT_FILLER_WORDS) | frozenset(_ACT_FILLER_WORDS)
    return _ACT_FILLER


def _stem_sequence(title, names):
    """The headline's topic stems in order (None for a word that is not a topic word), for the noun-before-noun check."""
    keep = _stems(title, names)
    out = []
    for w in re.findall(r"[a-z][a-z'’-]*", safety.fold((title or "").replace(safety.PERSON, " "))):
        stem = _gstem(w)
        out.append(stem if stem in keep else None)
    return out


# the object an act sets: two headlines that give the same such word different modifiers name two acts ("licensing
# deadline" and "reporting deadline"). Words for the body that acts ("unit", "watchdog", "power") are not objects: one
# body is told in many words ("anti-laundering unit", "Financial Intelligence Unit").
_ACT_OBJECT_WORDS = ("deadline deadlines rule rules bill bills tax taxes law laws ban bans framework frameworks regime "
                     "requirement requirements guidance standard standards limit limits cap caps regulation regulations "
                     "directive directives threshold thresholds fee fees levy levies reporting license licence licensing "
                     "registration register exemption exemptions legislation measure measures proposal proposals "
                     "markup markups").split()
_ACT_OBJECTS = None


def _act_objects():
    global _ACT_OBJECTS
    if _ACT_OBJECTS is None:
        _ACT_OBJECTS = frozenset(_gstem(w) for w in _ACT_OBJECT_WORDS)
    return _ACT_OBJECTS


# the words of an authority and its place ("Brazil central bank", "financial watchdog"): one body is told in many words,
# so they never count as the act's shared topic (2026-11-29 verifier finding)
_AUTHORITY_WORDS = ("central bank banks ministry ministries commission commissions authority authorities regulator "
                    "regulators agency agencies watchdog watchdogs financial unit units office council board "
                    "department supervisor supervisory government parliament congress senate committee "
                    "committees lawmakers senators").split()
_AUTHORITY_STEMS = None


def _authority_stems():
    global _AUTHORITY_STEMS
    if _AUTHORITY_STEMS is None:
        _AUTHORITY_STEMS = frozenset(_gstem(w) for w in _AUTHORITY_WORDS) | frozenset(_AUTHORITY_WORDS)
    return _AUTHORITY_STEMS


# the act's verb and the people it addresses ("to allow tourists", "advances ... legislation"): two different acts share
# them, so they never count towards the two shared headline words of same_act (they still count across the excerpt).
# "Thailand to allow tourists to pay with crypto" and "Thailand to allow tourists to convert crypto" are two acts
# (2026-11-29 repair round 2)
_ACT_WEAK_WORDS = ("allow allows allowed allowing let lets letting permit permits permitted grant grants granted "
                   "granting advance advances advanced advancing clear clears cleared back backs backed "
                   "tourist tourists user users investor investors customer customers resident residents citizen "
                   "citizens retail trader traders firm firms company companies business businesses consumer "
                   "consumers holder holders people").split()
_ACT_WEAK = None


def _act_weak():
    global _ACT_WEAK
    if _ACT_WEAK is None:
        _ACT_WEAK = frozenset(_gstem(w) for w in _ACT_WEAK_WORDS) | frozenset(_ACT_WEAK_WORDS)
    return _ACT_WEAK


_OBJECT_LINK = frozenset("for on of over about to".split())


def _different_modifiers(a, b, shared):
    """Each headline gives an act's object they share its own topic word: right before it ("licensing deadline" and
    "reporting deadline") or right after it through "for", "on" or "of" ("deadline for licensing" and "deadline for
    reporting", "tax on gains" and "tax on stakes"): two different acts of the same kind."""
    filler = _act_filler()
    shared = frozenset(shared) & _act_objects()
    before, after = {}, {}
    for item in (a, b):
        seq = _stem_sequence(item.title, item.names)
        words = [_gstem(w) for w in re.findall(r"[a-z][a-z'’-]*", safety.fold((item.title or "").replace(safety.PERSON, " ")))]
        mods, tails = {}, {}
        for prev, word in zip(seq, seq[1:]):
            if word in shared and prev and prev not in shared and prev not in filler:
                mods.setdefault(word, set()).add(prev)
        for i, word in enumerate(seq):
            if word not in shared:
                continue
            j = i + 1
            if j < len(words) and words[j] in _OBJECT_LINK:
                # the first topic word after the link, past filler ("deadline for crypto exchange licensing")
                for k in range(j + 1, min(len(seq), j + 5)):
                    if seq[k] and seq[k] not in filler and seq[k] not in shared:
                        tails.setdefault(word, set()).add(seq[k])
                        break
                    if seq[k] in shared:
                        break
        before[id(item)], after[id(item)] = mods, tails
    for table in (before, after):
        ma, mb = table[id(a)], table[id(b)]
        if any(ma[w] and mb.get(w) and not ma[w] & mb[w] for w in ma):
            return True
    return False


def same_act(a, b):
    """One act of one jurisdiction, told in different words: the same category (never a legal action: two cases of
    one regulator are two cases), the same country or authority, no two different named organisations or documents,
    and enough shared topic stems: three in the headlines, or two in the headlines and four across headline and
    excerpt ("Spain moves to grant financial watchdog power to freeze crypto accounts" and "Spain Issues Decree to
    Allow Temporary Crypto Account Freezes": freeze, account, decree, allow). A country alone still never merges two
    reports, and two named measures ("tax bill", "licensing bill") never merge."""
    if a.category != b.category or a.category == "enforcement" or not (a.jur and b.jur and a.jur & b.jur):
        return False
    if a.orgs and b.orgs and not a.orgs & b.orgs:
        return False
    if a.doc_ref and b.doc_ref and a.doc_ref != b.doc_ref:
        return False
    filler = _act_filler()
    authority = _authority_stems()
    same_doc = bool(a.doc_ref and a.doc_ref == b.doc_ref)
    shared_head = (a.topic & b.topic) - filler - authority
    if not same_doc and _different_modifiers(a, b, shared_head):
        return False
    objects = _act_objects()
    # two different act objects ("licensing rules" and "capital requirements", "licensing deadline" and "reporting
    # deadline"): two acts, unless one document is named
    obj_a, obj_b = (a.topic - filler) & objects, (b.topic - filler) & objects
    if not same_doc and obj_a and obj_b and (obj_a - obj_b) and (obj_b - obj_a):
        return False
    # at least two shared headline words that are neither the act's object, the authority's own words, nor the act's
    # verb or audience ("allow", "tourists")
    if len(shared_head - objects - _act_weak()) < 2:
        return False
    head, full = len(shared_head), len((a.full_topic & b.full_topic) - filler - authority)
    return head >= 3 or (head >= 2 and full >= 4)


def same_story(a, b):
    """Two items report one story: the same group, published within 72 hours, and the same document, or a shared
    organisation that is not an authority plus two topic words (or one topic word and a second shared organisation,
    the same dollar figure or the same calendar day), an organisation one names in its headline and the other in its
    excerpt plus two topic words, the same act of one jurisdiction (same_act), or, when neither names such an
    organisation, a shared authority, two topic words and a distinctive word or number. A regulator or a country
    alone never merges two reports."""
    if a.group != b.group or abs((a.published - b.published).total_seconds()) > 72 * 3600:
        return False
    if a.doc_ref and a.doc_ref == b.doc_ref:
        return True
    if a.orgs & b.orgs:
        return _strong_link(a, b)   # a shared organisation decides alone, as before: never same_act
    return _strong_link(a, b) or same_act(a, b)


def _strong_link(a, b):
    """same_story without same_act: a shared document or organisation (or, with no organisation, a shared authority
    and a distinctive word). Only such a link lets two outlets confirm each other (build_story)."""
    if a.group != b.group or abs((a.published - b.published).total_seconds()) > 72 * 3600:
        return False
    if a.doc_ref and a.doc_ref == b.doc_ref:
        return True
    shared, stems = a.orgs & b.orgs, a.topic & b.topic
    if shared:
        # one headline word is enough with a second shared organisation, the same dollar figure, or (same category) a
        # calendar day that one of the two headlines names ("Bluefin to Shut Down Perpetual Futures on Sui Dec. 4" and
        # "Bluefin to shut down perps ..." whose excerpt says Dec. 4). Never a day named only in the excerpts, nor
        # shared excerpt words: an outlet's company boilerplate ("the San Francisco-based exchange said in a
        # statement") and a common date would join a launch and an acquisition of one company (repair round 2)
        day = bool(a.days & b.days & (_days(a.title) | _days(b.title)))
        return (len(stems) >= 2 or (len(shared) >= 2 and len(stems) >= 1) or bool(_amounts(a) & _amounts(b))
                or (len(stems) >= 1 and a.category == b.category and day))
    # an organisation one names in its headline and the other only in its excerpt, but never when the two headlines
    # name different organisations ("Robinhood launches ..." whose excerpt says it competes with Kraken)
    if (((a.orgs & b.excerpt_orgs) or (b.orgs & a.excerpt_orgs)) and len(stems) >= 2
            and not (a.orgs and b.orgs and not (a.orgs & b.orgs))):
        return True
    if a.orgs or b.orgs:
        return False
    return bool(a.auth & b.auth) and len(stems) >= 2 and bool(a.distinct & b.distinct)


def cluster_items(items):
    """In publication order. An item that names a non-authority organisation joins the story in which it is the same
    story as at least half of the members (rounded up); an item that names only an authority needs every member
    (complete linkage). The story may span no more than 96 hours; with several such stories, the one with the most
    matching members, then the oldest."""
    clusters = []
    for item in sorted(items, key=lambda i: (i.published, i.sid, i.url or "")):
        best, best_hits = None, 0
        for members in clusters:
            times = [m.published for m in members] + [item.published]
            if (max(times) - min(times)).total_seconds() > 96 * 3600:
                continue
            hits = sum(1 for m in members if same_story(item, m))
            need = (len(members) + 1) // 2 if item.orgs and all(m.orgs for m in members) else len(members)
            if hits >= need and hits > best_hits:
                best, best_hits = members, hits
        if best is None:
            clusters.append([item])
        else:
            best.append(item)
    # an item that fits two stories joins the first; two stories whose union still meets the same linkage rule for
    # every member (and spans no more than 96 hours) are one story ("Ethereum devs set Glamsterdam's Hoodi rollout"
    # matched The Block's report, which had already joined CoinDesk's)
    merged = True
    while merged:
        merged = False
        for i in range(len(clusters)):
            for j in range(i + 1, len(clusters)):
                union = clusters[i] + clusters[j]
                times = [m.published for m in union]
                if (max(times) - min(times)).total_seconds() > 96 * 3600 or not _coherent(union):
                    continue
                clusters[i] = sorted(union, key=lambda m: (m.published, m.sid, m.url or ""))
                del clusters[j]
                merged = True
                break
            if merged:
                break
    return clusters


def _coherent(members):
    """Every member is the same story as enough of the others: half of them when all name a non-authority
    organisation, every one of them otherwise (the join rule of cluster_items, applied to the whole union)."""
    for m in members:
        others = [o for o in members if o is not m]
        hits = sum(1 for o in others if same_story(m, o))
        need = (len(others) + 1) // 2 if m.orgs and all(o.orgs for o in others) else len(others)
        if hits < need:
            return False
    return True


def _majority(values, order=None):
    counts = {}
    for value in values:
        counts[value] = counts.get(value, 0) + 1
    if not counts:
        return None
    top = max(counts.values())
    winners = [v for v, n in counts.items() if n == top]
    if order:
        winners.sort(key=lambda v: order.index(v) if v in order else len(order))
    else:
        winners.sort()
    return winners[0]


def _shared_names(members, pick):
    """Names at least half of the members give (at least the most common one), in first-seen order."""
    counts, order = {}, []
    for m in members:
        for name in dict.fromkeys(pick(m)):
            if name not in counts:
                order.append(name)
            counts[name] = counts.get(name, 0) + 1
    if not counts:
        return []
    need = (len(members) + 1) // 2
    chosen = [n for n in order if counts[n] >= need]
    return chosen or [max(order, key=lambda n: counts[n])]


def _join(names):
    names = list(names)[:2]
    return " and ".join(names)


def make_title(category, stage, outcome, authorities, places, orgs, status, disputed=False):
    """A label-only title: who, the category noun and the stage (with the outcome of a legal action). The role of an
    organisation in a legal action is never guessed: it is "involving". When the sources disagree on the stage the
    title says so instead of picking one."""
    label = "sources disagree on the stage" if disputed else stage_label(stage, outcome)
    noun = CATEGORY_NOUN[category]
    lead = _join(authorities or places)
    if category in ("regulation", "enforcement"):
        if lead and orgs:
            text = f"{lead}: {noun} involving {_join(orgs)}, {label}"
        elif lead or orgs:
            text = f"{lead or _join(orgs)}: {noun}, {label}"
        else:
            text = f"{noun[0].upper()}{noun[1:]}, {label}"
    else:
        who = _join(orgs) or _join(authorities)   # never a place: "Brazil's stock exchange" is not Brazil
        text = f"{who}: {noun}, {label}" if who else f"{noun[0].upper()}{noun[1:]}, {label}"
    return text + (" (developing)" if status == "developing" else "")


def _url_fields(m):
    if m.url_ref:
        return {"url": m.url_public, "urlWithheld": "names a person", "urlRef": m.url_ref}
    return {"url": m.url}


def _cite_as(m):
    when = m.published.date().isoformat() if m.published else "undated"
    return f"{m.publisher} article, {when}"


def figures_of(m):
    """Money a source states, with its role, its qualifier (how firm) and its bound (how exact); never a loss, never
    merged. Valuations, prices, revenue, percentages and amounts of coins are not figures (the second value says
    whether such a clause was seen)."""
    out, market = [], False
    if m.carried:
        return out, market
    for field, text in (("title", m.title or ""), ("excerpt", (m.excerpt or "") if m.tier in ("A", "B") else "")):
        for match in MONEY_RE.finditer(text):
            clause = _clause(text, match.start(), match.end())
            if not clause or clause not in text:
                continue
            if NO_FIGURE.search(clause):
                market = True
                continue
            amount = money_value(match)
            if amount < 1000 or any(abs(amount - f["amount"]) < 0.5 for f in out):
                continue
            role = next((name for name, pattern in FIGURE_ROLE if pattern.search(clause)), "other")
            qualifier = next((name for name, pattern in FIGURE_QUALIFIER if pattern.search(clause)), None)
            bound = next((name for name, pattern in FIGURE_BOUND if pattern.search(text[:match.start()])), None)
            out.append({"amount": amount, "currency": "USD", "role": role, "qualifier": qualifier, "bound": bound,
                        "by": m.sid, **_url_fields(m), "quote": clause, "field": field, "tier": m.tier})
            figure_ref = cluster.article_ref(m)
            if figure_ref:
                out[-1]["ref"] = figure_ref
    return out, market


def _recency(freshest, run_date):
    end = day_start(run_date) + dt.timedelta(days=1)
    age = max(0.0, (end - freshest.published).total_seconds() / 3600.0)
    value = max(0.0, min(1.0, 1.0 - max(0.0, age - 24.0) / 72.0))
    return value, f"freshest voting source {iso_z(freshest.published)} ({freshest.sid}), {age:.0f} h before the end of {run_date}"


def reach_of(category, stage, jurisdictions, text):
    """Who the story touches, from what the voting sources say."""
    users = sorted({w.lower() for w in USER_CUE.findall(text)})
    institutions = sorted({w.lower() for w in INSTITUTION_CUE.findall(text)})
    large = sorted(j for j in jurisdictions if j in LARGE_JURISDICTIONS)
    where = f"; jurisdiction {', '.join(jurisdictions)}" if jurisdictions else ""
    if category == "regulation" and stage in ("passed", "in-force") and large and users:
        return 1.0, f"a rule that is passed or in force in {', '.join(large)}; user cue: {', '.join(users[:4])}"
    if users:
        return 0.7, f"user cue: {', '.join(users[:4])}{where}; stage {stage}"
    if institutions:
        return 0.4, f"institutional cue only: {', '.join(institutions[:4])}{where}"
    return 0.25, "no source says who it affects"


# a story that matches nothing while the public history left rows about people out: what a known story with new outlets
# gets (it may be one of those rows, seen before), and never the words "new story"
NOT_IN_PUBLIC_HISTORY = score_mod.NOT_IN_PUBLIC_HISTORY    # one wording in both lanes
NOT_IN_PUBLIC_HISTORY_VALUE = 0.3


def score(story, voters, groups, run_date, previous, tier_c, history_omits=False):
    """{total, factors}: importance 30, outlets 25, recency 20, reach 15, novelty 10. No loss, harm or dollar factor:
    a figure never changes the score. history_omits: the history's public copies left rows about people out, so a
    story that matches nothing is "new to the public history", never "new story" (repair round 3)."""
    factors = {}
    base = IMPORTANCE.get((story["category"], story["stage"]), 0.35)
    if story["category"] == "enforcement" and story["stage"] == "decided" and story.get("outcome") == "unknown":
        base = 0.75
    levels = story["_levels"]
    if "national" in levels:
        weight, why = 1.0, "a national or supranational authority or legislature acts"
    elif "court" in levels or "state" in levels or story["actorsKnown"] and story["actors"]:
        weight, why = 0.9, "a court, a state authority or a known organisation"
    else:
        weight, why = 0.75, "no listed authority or organisation"
    factors["importance"] = (base * weight, f"{story['categoryLabel']}, stage {story['stage']} ({base}); {why} (x{weight})")
    best = {}
    for key, members in groups.items():
        best[key] = max(TIER_VOTE.get(m.tier, 0.0) for m in members)
    total = min(2.4, sum(best.values()))
    reason = f"{len(groups)} outlet group(s) that do not credit each other: " + ", ".join(
        sorted({m.sid for members in groups.values() for m in members})) if groups else "no voting outlet"
    if tier_c:
        reason += "; tier C adds nothing (" + ", ".join(sorted(tier_c)) + ")"
    factors["outlets"] = (total / 2.4, reason)
    if voters:
        factors["recency"] = _recency(max(voters, key=lambda m: m.published), run_date)
    else:
        factors["recency"] = (0.0, "no voting source")
    factors["reach"] = (story["reach"]["value"], story["reach"]["reason"])
    if previous is None and history_omits:
        factors["novelty"] = (NOT_IN_PUBLIC_HISTORY_VALUE, NOT_IN_PUBLIC_HISTORY)
    elif previous is None:
        factors["novelty"] = (1.0, "new story")
    elif previous.get("stage") != story["stage"]:
        factors["novelty"] = (0.8, f"known since the {story['firstRadarDate']} radar; the stage changed "
                                   f"({previous.get('stage')} -> {story['stage']})")
    elif story["_newOutlets"]:
        factors["novelty"] = (0.3, f"known since the {story['firstRadarDate']} radar; new outlets only")
    else:
        factors["novelty"] = (0.1, f"known since the {story['firstRadarDate']} radar; nothing new")
    out = {name: {"value": round(value, 3), "weight": WEIGHTS[name], "points": round(value * WEIGHTS[name], 1),
                  "reason": reason} for name, (value, reason) in factors.items()}
    return {"total": round(sum(f["value"] * f["weight"] for f in out.values()), 1), "factors": out}


# what short_ready can find missing, in its order, and why a story is held (closed vocabularies: spec 2.4)
SHORT_MISSING = ("not confirmed", "fewer than 2 independent outlets", "sources disagree on the stage",
                 "an actor is not a known organisation", "no source says who it affects")
HELD_REASONS = ("tier-c-only", "person-target", "no-known-organisation", "person-subject", "rumour-only")
# what a correction line is about (the prefix of each change string)
CHANGE_KINDS = ("status", "stage", "outcome", "figure")


def short_ready(story, groups, primary):
    missing = []
    if story["status"] != "confirmed":
        missing.append(SHORT_MISSING[0])
    if len(groups) < 2 and not primary:
        missing.append(SHORT_MISSING[1])
    if story["stageNote"]:
        missing.append(SHORT_MISSING[2])
    if not story["actorsKnown"] or story["personRisk"] or not story["actors"]:
        missing.append(SHORT_MISSING[3])
    if story["reach"]["value"] < 0.5:
        missing.append(SHORT_MISSING[4])
    return {"ready": not missing, "missing": missing}


def _carried_item(entry, sources_by_id):
    """A source of a previous run's story that has left its feed, read as a member that can still vote."""
    return GItem(
        source=sources_by_id.get(entry.get("id")) or {}, sid=entry.get("id"), tier=entry.get("tier"),
        publisher=entry.get("publisher") or entry.get("id"), item={}, title=entry.get("title") or "",
        excerpt=entry.get("excerpt") or "", published=parse_iso(entry.get("publishedUtc") or "") if entry.get("publishedUtc") else None,
        category=entry.get("category"), group=GROUP.get(entry.get("category")), stage=entry.get("stage"),
        outcome=entry.get("outcome"), flags={"rumour": bool(entry.get("rumour")), "priceWording": bool(entry.get("priceWording")),
                                             "promoWording": bool(entry.get("promoWording")),
                                             "priceSection": bool(entry.get("priceSection"))},
        orgs=frozenset(), auth=frozenset(), topic=frozenset(), distinct=frozenset(), url=entry.get("url"),
        full_topic=frozenset(), jur=frozenset(), days=frozenset(), excerpt_orgs=frozenset(),
        url_public=entry.get("url"), url_ref=entry.get("urlRef"), credit=entry.get("credits"),
        on_record=bool(entry.get("onRecord")), hedge=False, walk_back=False, person_party=False, org_party=False,
        unresolved=[], redactions={"names": 0, "code": 0, "instructions": 0}, votes=bool(entry.get("votes")),
        carried=True, entry=entry)


def _groups_linked(groups):
    """Two of the outlet groups hold members that report one story by a shared document or organisation (_strong_link),
    not only by same_act's shared topic words. A carried source was linked in an earlier run and counts as linked."""
    keys = sorted(groups)
    for i, ka in enumerate(keys):
        for kb in keys[i + 1:]:
            for a in groups[ka]:
                for b in groups[kb]:
                    if a.carried or b.carried or _strong_link(a, b):
                        return True
    return False


def build_story(members, ctx, previous=None, carried=()):
    """One cluster -> (story dict, held reason or None, private text). Members are today's items; carried are the
    previous run's sources that have left their feeds (they vote, they never set the stage)."""
    run_date = ctx["run_date"]
    ab = [m for m in members if m.tier in ("A", "B")]
    pool = ab or members
    category = _majority([m.category for m in pool], _TIE)
    same = [m for m in pool if m.category == category]
    plain = [m for m in same if not m.flags["rumour"]]
    stage_note, history, disagree = None, [], []
    if plain:
        # outlets may frame one story as a launch or as a company event: the newest report and the class of the stage
        # are read across both framings, the stage itself from the story's own category. A report that states no
        # stage neither sets the stage nor disagrees with one that does.
        around = [m for m in pool if not m.flags["rumour"]]
        newest = max(m.published for m in around)
        around = [m for m in around if (newest - m.published).total_seconds() <= 24 * 3600]
        recent = [m for m in plain if (newest - m.published).total_seconds() <= 24 * 3600] or plain
        order = STAGE_ORDER[category]
        stated = [m for m in recent if m.stage != UNSTATED] or recent
        stages = sorted({m.stage for m in stated}, key=order.index)
        stage = stages[0]
        told = [m for m in around if m.stage != UNSTATED]
        if (len({stage_class(m.category, m.stage) for m in told}) > 1
                or len({m.stage for m in told if m.category == category}) > 1):
            disagree = sorted(around, key=lambda m: (m.sid, m.url or ""))
            stage_note = "sources disagree on the stage (" + ", ".join(f"{m.sid}: {m.stage}" for m in disagree) + ")"
            if stage_class(category, stage) == "final":
                stage = DEFAULT_STAGE[category]
        deciding = [m for m in recent if m.stage == stage] or recent
        history = [{"stage": m.stage, "sourceId": m.sid, "publishedUtc": iso_z(m.published)}
                   for m in sorted(plain, key=lambda m: m.published) if m not in recent and m.stage != stage]
    else:
        stage = min((m.stage for m in same), key=STAGE_ORDER[category].index)
        deciding = [m for m in same if m.stage == stage]
    outcome = None
    if category == "enforcement":
        outcomes = {m.outcome for m in deciding if m.outcome}
        if stage == "decided" and {"for", "against"} <= outcomes:
            outcome = "unknown"
            stage_note = (stage_note + "; " if stage_note else "") + "sources disagree on who the decision favours"
        elif stage == "decided":
            outcome = "for" if "for" in outcomes else "against" if "against" in outcomes else "unknown"
        else:
            outcome = outcome_of(stage, "")
    group = GROUP[category]
    named = [m for m in pool if m.names is not None]
    # a business story's actors act: a venue or a counterparty after a preposition ("Fidelity Files for Spot Chainlink
    # Fund on Nasdaq") is never joined to them with "and"
    orgs = _shared_names(named, lambda m: [o[0] for o in m.names.orgs
                                           if not (GROUP[category] == "business" and o[0] in m.names.objects)]
                         + list(m.names.evidenced))
    authorities = _shared_names(named, lambda m: [a[0] for a in m.names.authorities])
    if not orgs and not authorities and group == "business":
        # no voting headline names who acts ("Brazil's stock exchange ..."): an organisation another member's headline
        # names ("Brazil's stock exchange B3 ...") is the actor, never a place
        # never a rumour's or a hedged headline's organisation (2026-11-29 verifier finding)
        # and only an organisation a tier-A/B member names in its headline or excerpt: a tier-C headline alone never
        # names the actor (repair round 2)
        backed = {o.lower() for m in members if m.tier in ("A", "B") for o in set(m.orgs or ()) | set(m.excerpt_orgs or ())}
        orgs = _shared_names([m for m in members if m.names is not None and m.category == category
                              and not m.flags["rumour"] and not m.hedge],
                             lambda m: [o[0] for o in m.names.orgs if o[0] not in m.names.objects
                                        and o[0].lower() in backed]
                             + [e for e in m.names.evidenced if e.lower() in backed])
    places = _shared_names(named, lambda m: [m.names.lead_place] if m.names.lead_place else [])
    # an act of several countries together ("China, Japan, South Korea and ASEAN to form working group") is no one
    # country's: the title says "Several countries" and every country is a jurisdiction
    several = [] if authorities or not named else list(dict.fromkeys(
        p for m in named for p in m.names.places)) if all(len(set(m.names.places)) > 1 for m in named) else []
    title_places = ["Several countries"] if several else places
    listed = {o[0] for m in named for o in m.names.orgs}
    actors = (authorities or (several or places)) + orgs if group == "legal" else orgs or authorities
    actors_known = bool(actors) and all(o in listed for o in orgs)
    levels = {level for m in named for name, level in m.names.authorities if name in authorities}
    if named and any(m.names.court for m in named):
        levels.add("court")
    if places and not authorities and group == "legal":
        # only a place that acts: "Russia's VTB" and "Brazil's stock exchange" are companies, not the state
        levels.add("state" if places[0] in _STATE_PLACES else "national")
    jurisdictions = list(dict.fromkeys((several or places) + [AUTH_JURISDICTION[a] for a in authorities
                                                              if a in AUTH_JURISDICTION]))
    person_risk = any(m.unresolved for m in members)

    # who votes: tier A/B, no rumour, no hedged headline, one vote per outlet; carried sources keep their vote
    voters, seen = [], set()
    walked = sorted({m.sid for m in ab if m.walk_back})
    for m in sorted(ab, key=lambda m: m.published, reverse=True) + ([] if walked else [c for c in carried if c.tier in ("A", "B")]):
        ok = (m.votes if m.carried else not m.flags["rumour"] and not m.hedge)
        outlet = (m.publisher or m.sid or "").lower()
        if not m.carried:
            m.votes = bool(ok and outlet not in seen)
        if ok and outlet not in seen:
            seen.add(outlet)
            voters.append(m)
    # the voters that name the same target (the story's document, or its most named organisation)
    ref = _majority([m.doc_ref for m in voters if not m.carried and m.doc_ref])
    counts = {}
    for m in voters:
        for org in m.orgs:
            counts[org] = counts.get(org, 0) + 1
    target = max(sorted(counts), key=lambda o: counts[o]) if counts else None
    on_target = [m for m in voters if m.carried or target is None or target in m.orgs or (ref and m.doc_ref == ref)]
    groups = {}
    for m in on_target:
        key = m.credit if m.credit == "unresolved" else f"outlet:{m.credit or (m.publisher or m.sid or '').lower()}"
        groups.setdefault(key, []).append(m)
    # the groups whose report states the stage: only they can confirm it (a report that states no stage is listed,
    # never counted toward the second outlet)
    stated_groups = {k: v for k, v in groups.items() if any(m.carried or m.stage != UNSTATED for m in v)}
    primary = sorted({m.sid for m in ab if m.tier == "A" and (m.source or {}).get("role") == "primary"
                      and not m.hedge and not m.flags["rumour"]})

    held = None
    if not ab:
        held = HELD_REASONS[0]
    elif category == "enforcement" and any(m.person_party for m in ab):
        held = HELD_REASONS[1]
    elif category == "enforcement" and not any(m.org_party for m in ab):
        held = HELD_REASONS[2]
    elif category != "enforcement" and (
            (not actors and any(m.unresolved or m.names.placeholder for m in named))
            or (named and all(m.names.lead_person for m in named))):
        # nobody but a person to name, or every headline opens with a person: a person's story, whatever else it names
        held = HELD_REASONS[3]
    elif not voters:
        held = HELD_REASONS[4]
    elif category == "company" and all(m.stage == "reported" for m in voters if not m.carried):
        held = HELD_REASONS[4]

    sids = sorted({m.sid for members_ in groups.values() for m in members_})
    reasons = []
    if walked:
        status = "developing"
        reason = ("developing: " + ", ".join(walked) + " walks the report back (a denial, a retraction or a correction); "
                  "recheck every claim before any coverage")
    elif primary:
        status, reason = "confirmed", "confirmed: primary document read by the radar: " + ", ".join(primary)
    else:
        if stage == "reported":
            reasons.append("the stage is 'reported, not announced by the company': a report is never confirmed")
        if stage == UNSTATED:
            reasons.append("stage not stated: no source says how far the act is")
        if len(groups) < 2:
            credited = sorted({m.credit for m in voters if m.credit})
            reasons.append(f"only {len(groups)} outlet group ({', '.join(sids) or 'none'})"
                           + (f"; the others credit {', '.join(credited)}" if credited and len(voters) > 1 else ""))
        elif len(stated_groups) < 2:
            reasons.append(f"only {len(stated_groups)} outlet group states the stage")
        elif not _groups_linked(stated_groups):
            # the outlets were joined by same_act alone (shared topic words of one jurisdiction): they may report two
            # acts, so they never confirm each other (repair round 2)
            reasons.append("joined by topic words only, no shared document or organisation")
        if stage_note:
            reasons.append(stage_note)
        if category in ("company", "enforcement") and not any(m.on_record for m in on_target):
            reasons.append("no outlet cites the acting organisation's own statement, a filing or a court record")
        if reasons:
            status, reason = "developing", "developing: " + "; ".join(reasons)
        elif group == "business" and any(m.on_record for m in on_target):
            status = "confirmed"
            reason = (f"confirmed: announced by the company, relayed by {len(groups)} outlets that do not credit each "
                      "other: " + ", ".join(sids))
        elif group == "business":
            # no outlet cites the company: two outlets report it, nobody quoted here says the company announced it
            status = "confirmed"
            reason = f"confirmed: reported by {len(groups)} outlets that do not credit each other: " + ", ".join(sids)
        else:
            status, reason = "confirmed", "confirmed: 2+ unhedged outlets that do not credit each other: " + ", ".join(sids)

    title = make_title(category, stage, outcome, authorities, title_places, [] if person_risk and not actors_known else orgs, status,
                       disputed=bool(disagree))
    notes = []
    problems = safety.check_generated(title)
    if problems:
        # a generated title must never carry a name the redactor would take for a person's: fall back to the label
        title = make_title(category, stage, outcome, [], [], [], status, disputed=bool(disagree))
        notes.append("Generated title flagged (" + ", ".join(problems) + "): the actors were left out of it.")
        person_risk = True if "contains a personal name" in problems else person_risk
        if "contains a personal name" in problems:
            actors, actors_known = [], False
    if person_risk:
        # the wording is withheld, so the links are too: an outlet's slug repeats its headline, and the link check
        # cannot match a name of short words ("...-approval-xu-li"). Every outlet of the story, not only the one whose
        # headline has the name: the others may carry it in a form the radar cannot see.
        for m in list(members) + list(carried):
            if m.url and not m.url_ref:
                m.url_public, m.url_ref = safety.url_origin(m.url), safety.url_ref(m.url)

    everyone = sorted(members, key=lambda m: (cluster.TIER_RANK.get(m.tier, 3), -m.published.timestamp(), m.sid))
    first_ab = min((m.published for m in ab), default=min(m.published for m in members))
    date_utc = first_ab.date().isoformat()
    fresh_pool = [m for m in ab if not m.flags["rumour"]] or ab or members
    freshest = max(fresh_pool, key=lambda m: m.published)

    private = []
    sources = []
    # an outlet that counted as a group of its own toward confirmation (it credits no other outlet): with "votes", what
    # a carried entry read back from the public copy needs to vote again (spec 4.2)
    independent = {id(m) for key, group in groups.items() if key != "unresolved" for m in group}
    for m in everyone + sorted(carried, key=lambda c: (cluster.TIER_RANK.get(c.tier, 3), c.sid or "")):
        if m.carried:
            entry = dict(m.entry)
            entry["independent"] = id(m) in independent
            if person_risk:
                entry.update(_url_fields(m))
                if not entry.get("textWithheld"):
                    entry.update(title=title, excerpt="", textWithheld="possible personal name")
            sources.append(entry)
            continue
        entry = {
            "id": m.sid, **_url_fields(m), "title": m.title, "excerpt": m.excerpt, "publishedUtc": iso_z(m.published),
            "tier": m.tier, "publisher": m.publisher, "kind": "news", "lane": LANE, "category": m.category,
            "stage": m.stage, "votes": bool(m.votes), "citeAs": _cite_as(m),
        }
        source_ref = cluster.article_ref(m)
        if source_ref:
            entry["ref"] = source_ref
        entry["independent"] = id(m) in independent
        if m.category == "enforcement":
            entry["outcome"] = m.outcome
        for flag in ("rumour", "priceWording", "promoWording", "priceSection"):
            if m.flags.get(flag):
                entry[flag] = True
        if m.credit:
            entry["credits"] = m.credit
        if m.on_record:
            entry["onRecord"] = True
        if m.redactions["names"] or m.redactions["code"] or m.redactions.get("instructions"):
            entry["redacted"] = {k: v for k, v in m.redactions.items() if v or k in ("names", "code")}
        if person_risk:
            private.append({"sourceId": m.sid, "title": m.raw_title, "excerpt": m.raw_excerpt, "url": m.url})
            entry.update(title=title, excerpt="", textWithheld="possible personal name")
            entry.pop("redacted", None)
        sources.append(entry)

    figures, market_wording = [], set()
    for m in everyone:
        if person_risk:
            break
        found, market = figures_of(m)
        figures.extend(found)
        if market:
            market_wording.add(m.publisher)
    facts = []
    order = sorted([m for m in voters if not m.carried], key=lambda m: (cluster.TIER_RANK.get(m.tier, 3), -m.published.timestamp()))
    for m in order:
        if person_risk:
            facts.append({"text": f"{m.publisher} reports this story (its wording is withheld):", "sourceId": m.sid,
                          **_url_fields(m), "quote": title, "field": "title"})
        else:
            facts.append({"text": f"{m.publisher} reports:", "sourceId": m.sid, **_url_fields(m), "quote": m.title,
                          "field": "title"})
    if not person_risk:
        by_key = {(m.sid, m.key): m for m in everyone}
        for fig in figures:
            m = by_key[(fig["by"], fig.get("urlRef") or fig["url"])]
            role = "figure" if fig["role"] == "other" else fig["role"]
            article = "an" if role[0] in "aeiou" else "a"
            facts.append({"text": f"{m.publisher} gives {article} {role} of:", "sourceId": m.sid, **_url_fields(m),
                          "quote": fig["quote"], "field": fig["field"]})
        for m in order:
            if m.stage != stage:
                continue
            _, field, clause = stage_of(category, m.title, m.excerpt)
            stored = m.title if field == "title" else m.excerpt
            if field and clause and clause in (stored or ""):
                facts.append({"text": f"{m.publisher}'s wording puts this at the stage '{stage_label(stage, outcome)}':",
                              "sourceId": m.sid, **_url_fields(m), "quote": clause, "field": field})
                break
    facts = [f for f in facts if not safety.check_generated(f["text"].split(":")[0])][:MAX_FACTS]

    # each outlet's stage with the words it rests on (a quote of the stored text, or none when the stage is not
    # stated); withheld with the wording when the story may name a person
    by_source = []
    for m in everyone:
        _, field, clause = stage_of(m.category, m.title, m.excerpt)
        stored = m.title if field == "title" else m.excerpt
        quote = clause if (field and clause and clause in (stored or "") and not person_risk) else None
        by_source.append({"sourceId": m.sid, "publisher": m.publisher, "category": m.category, "stage": m.stage,
                          "stageLabel": stage_label(m.stage, m.outcome if m.category == "enforcement" else None),
                          "quote": quote, "field": field if quote else None})
    if disagree and not person_risk:
        notes.append("Stage by source: " + "; ".join(
            f"{b['publisher']}: {b['stageLabel']}" + (f" (\"{b['quote']}\")" if b["quote"] else "")
            for b in by_source) + ".")

    text = " ".join(f"{m.title}. {m.excerpt}" for m in voters)
    raw_text = " ".join(f"{m.raw_title or ''}. {m.raw_excerpt or ''}" for m in voters if not m.carried)
    reach_value, reach_reason = reach_of(category, stage, jurisdictions, raw_text or text)
    timing = next((m.timing for m in order if m.timing), None)
    for m in members:
        if m.flags["priceWording"]:
            market_wording.add(m.publisher)
    for publisher in sorted(market_wording):
        notes.append(f"{publisher} discusses prices or market moves in its text: leave that out.")
    if any(m.flags["promoWording"] for m in members):
        notes.append("The sources use token-sale or yield wording: say what the rule does, never promote the product.")
    for publisher in sorted({m.publisher for m in members if m.flags["priceSection"]}):
        notes.append(f"{publisher} filed this under its markets section.")
    if category == "enforcement":
        notes.append(NOTE_IDENTIFY)
        if stage == "settled":
            notes.append(NOTE_SETTLED)
        if outcome == "for":
            notes.append(NOTE_FOR)
    if group == "business":
        claims = sorted({w.lower() for w in CLAIM_WORDS.findall(raw_text)})
        notes.append(NOTE_OWN_CLAIM + (f" The sources carry: {', '.join(claims[:6])}." if claims and not person_risk else ""))
    if timing is None:
        notes.append(NOTE_NO_TIME)
    if person_risk:
        notes.append(NOTE_WITHHELD)
    if stage_note:
        notes.append(stage_note[0].upper() + stage_note[1:] + ": the story takes the least final stage.")

    headline_from = next((m for m in order), freshest)
    story = {
        "id": None,
        "lane": LANE,
        "category": category, "categoryLabel": CATEGORY_LABEL[category],
        "stage": stage, "stageLabel": stage_label(stage, outcome), "stageClass": stage_class(category, stage),
        "stageNote": stage_note,
        "stageBySource": by_source,
        "stageHistory": history,
        "title": title,
        "headline": {"text": title if person_risk else headline_from.title, "sourceId": headline_from.sid,
                     "publisher": headline_from.publisher, "generated": bool(person_risk)},
        "actors": actors, "actorsKnown": actors_known, "personRisk": bool(person_risk),
        # decision D6: an actor is vetted (named in the public copy, slugged into an id) only with a structured
        # organisation record among the story's sources; a news story has none, so its actors are never public
        **dict(zip(("actorsVetted", "actorsCanonical"), vet.vet_actors(actors, bool(person_risk), None,
                                                                       vet.records({"sources": sources})))),
        "jurisdictions": jurisdictions, "docRef": ref,
        "dateUtc": date_utc,
        "timing": ({"stated": True, "sourceId": timing[0], "quote": timing[1]} if timing and not person_risk
                   else {"stated": bool(timing)}),
        "status": status, "statusReason": reason,
        "sources": sources,
        "facts": facts,
        "figures": figures,
        "notes": notes,
        "relatedIncidentIds": [], "relatedIds": [], "followUp": False, "firstRadarDate": run_date.isoformat(),
        "reach": {"value": reach_value, "reason": reach_reason},
        "keys": {"orgs": sorted({o for m in members for o in m.orgs}),
                 "authorities": sorted({a for m in members for a in m.auth}),
                 "topic": sorted({t for m in members for t in m.topic}),
                 "distinct": sorted({d for m in members for d in m.distinct})},
        "_levels": levels, "_newOutlets": True, "_groups": groups, "_voters": voters, "_primary": primary,
        "_freshest": freshest, "_held": held, "_members": members, "_carried": list(carried),
    }
    if category == "enforcement":
        story["outcome"] = outcome
    if vet.allowlisted_actors(actors) and not person_risk:
        # decision D1 on the news lane (repair round 7): an allowlisted actor that a text ties to a person ("<actor>, a
        # crypto influencer", "<actor>'s savings were frozen") makes the story a person row: omitted from the public
        # copy, counted under personRecord. The same helper as the security lanes' person_row; a story that continues
        # an omitted one stays omitted.
        # (a redaction placeholder in a text is read as the actor by the helper, so the less-redacted raw_title and
        # raw_excerpt add nothing: repair round 8)
        texts = [t for m in list(members) + list(carried)
                 for t in (getattr(m, "title", None), getattr(m, "excerpt", None)) if isinstance(t, str) and t]
        if any(vet.tied_person_signal(texts, a) for a in actors) or (
                isinstance(previous, dict) and previous.get("publicOmit") in ("personRisk", "personRecord")):
            story["publicOmit"] = "personRecord"
    return story, held, private


# ---------------------------------------------------------------- history

def load_history(directories, run_date, days=14):
    """General stories of the live radar files of the last `days` (never an offline output). directories: one path or a
    list; per date the full file wins over the public copy (history_mod.history_docs). A story read from the public
    copy has no words: its sources are known by their refs, its organisations only when its actors vetted."""
    history = {"files": [], "stories": [], "ambiguousRefs": set(), "omittedPersonRows": 0}
    for day, name, doc in history_mod.history_docs(directories, run_date, days):
        public = history_mod.is_public(doc)
        block = doc.get("general")
        if not isinstance(block, dict) or not str(block.get("schema") or "").startswith(GENERAL_SCHEMA):
            continue
        history["files"].append(name)
        history["omittedPersonRows"] += history_mod.omitted_person_rows(doc)
        # a ref on two source entries of the file is ambiguous: never used to match, carry or correct (repair round 3)
        history["ambiguousRefs"] |= cluster.duplicate_refs(
            cluster.article_ref(s) for story in list(block.get("stories") or []) + list(block.get("singles") or [])
            if isinstance(story, dict) for s in story.get("sources") or () if isinstance(s, dict))
        for story in list(block.get("stories") or []) + list(block.get("singles") or []):
            if not isinstance(story, dict) or story.get("category") not in CATEGORIES:
                continue
            sources = []
            for s in story.get("sources") or []:
                if not isinstance(s, dict):
                    continue
                ref = cluster.article_ref(s)
                if ref and s.get("ref") != ref:
                    s = dict(s, ref=ref)
                if cluster.url_key(s) or s.get("ref"):
                    sources.append(s)
            keys = story.get("keys") or {}
            history["stories"].append({
                "radarDate": day.isoformat(), "id": story.get("id"), "group": GROUP[story["category"]],
                "public": public,
                "category": story["category"], "stage": story.get("stage"), "outcome": story.get("outcome"),
                "status": story.get("status"), "docRef": story.get("docRef"), "title": story.get("title"),
                "orgs": frozenset(o.lower() for o in keys.get("orgs") or () if isinstance(o, str)),
                "auth": frozenset(a.lower() if public else a for a in keys.get("authorities") or () if isinstance(a, str)),
                "topic": frozenset(keys.get("topic") or ()), "distinct": frozenset(keys.get("distinct") or ()),
                "urls": {k for s in sources for k in cluster.entry_keys(s)}, "sources": sources,
                "figures": [f for f in story.get("figures") or [] if isinstance(f, dict)],
                "firstRadarDate": story.get("firstRadarDate") or day.isoformat(),
                "stageHistory": list(story.get("stageHistory") or []),
                # the full file's own person-row mark: a story that continues it stays omitted (repair round 7)
                "publicOmit": None if public else story.get("publicOmit"),
            })
    return history


def match_previous(story, history):
    """The most recent previous entry for the same story, at any age inside the lookback: the same group and a shared
    article, the same document, or the same keys two fresh reports would need to be one story. It never matches an
    incident: incidents are not in this history."""
    found = match_candidates(story, history)
    return max(found, key=lambda prev: prev["radarDate"]) if found else None


def _story_urls(story):
    """Every key today's story's sources are known by: link keys, the key a withheld link would have, and refs."""
    urls = {cluster.url_key(s) for s in story["sources"]}
    urls |= {safety.url_ref(s["url"]) for s in story["sources"] if s.get("url") and not s.get("urlRef")}
    urls |= {cluster.article_ref(s) for s in story["sources"]}
    return urls - {None}


def _shared_keys(story, prev, ambiguous=()):
    """The keys (link keys, refs) a fresh story shares with a previous entry that may say they are one story (repair
    round 3): an ambiguous ref never does (cluster.ref_ambiguous), and a shared ref (not a link key) never does when
    both sides name organisations and none is the same."""
    shared = {k for k in _story_urls(story) & prev["urls"] if not cluster.ref_ambiguous(k, ambiguous)}
    orgs = frozenset(o.lower() for o in story["keys"]["orgs"])
    if orgs and prev["orgs"] and not (orgs & prev["orgs"]):
        shared = {k for k in shared if not (cluster.NEWS_REF_RE.match(k) or cluster.RECORD_REF_RE.match(k))}
    return shared


def match_rank(story, prev, ambiguous=()):
    """How well a previous entry fits a fresh story: shared articles first, the same category second, recency last."""
    return (len(_shared_keys(story, prev, ambiguous)), prev.get("category") == story["category"], prev["radarDate"])


def assign_previous(stories, history):
    """{id(story): previous entry}: one to one. Each previous entry goes to at most one fresh story (the best match by
    shared articles, then the same category, then recency) and each story takes at most one entry, so one id never
    passes to two of today's stories (2026-11-29 verifier finding: a sweep gave a renamed id to the wrong story)."""
    pairs = []
    for story in stories:
        for prev in match_candidates(story, history):
            pairs.append((match_rank(story, prev, history.get("ambiguousRefs", ())), story, prev))
    pairs.sort(key=lambda p: p[0], reverse=True)
    taken_prev, out = set(), {}
    for _, story, prev in pairs:
        key = (prev["id"], prev["radarDate"])
        if id(story) in out or prev["id"] in taken_prev:
            continue
        out[id(story)] = prev
        taken_prev.add(prev["id"])
    return out


def match_candidates(story, history):
    """Every previous entry that could be the same story (see match_previous)."""
    keys, urls = story["keys"], _story_urls(story)
    orgs, auth = frozenset(keys["orgs"]), frozenset(keys["authorities"])
    topic, distinct = frozenset(keys["topic"]), frozenset(keys["distinct"])
    found = []
    for prev in history["stories"]:
        if prev["group"] != GROUP[story["category"]]:
            continue
        stems = topic & prev["topic"]
        same = bool(_shared_keys(story, prev, history.get("ambiguousRefs", ()))) or bool(
            story["docRef"] and story["docRef"] == prev["docRef"])
        if not same and prev.get("public"):
            # a public entry has no topic words: the same category and a canonical organisation, for a story whose
            # actors vetted (spec 4.3)
            same = bool(story.get("actorsVetted") and prev.get("category") == story["category"]
                        and orgs & prev["orgs"])
        elif not same and orgs & prev["orgs"]:
            same = len(stems) >= 2
        elif not same and not orgs and not prev["orgs"]:
            same = bool(auth & prev["auth"]) and len(stems) >= 2 and bool(distinct & prev["distinct"])
        if same:
            found.append(prev)
    return found


def corrections(story, previous, ambiguous=()):
    """(changes, correction candidate?) since the previous radar run. A candidate: confirmed back to developing, a
    final stage back to a provisional one (or withdrawn or postponed after passed or live), an allegation that ended
    in the party's favour, a decision whose direction changed, or the same article now stating a different figure."""
    if not previous:
        return [], False
    changes, candidate = [], False
    if previous.get("status") and previous["status"] != story["status"]:
        changes.append(f"status {previous['status']} -> {story['status']}")
        candidate = candidate or (previous["status"] == "confirmed" and story["status"] == "developing")
    before, now = previous.get("stage"), story["stage"]
    category = story["category"]
    if before and before != now:
        changes.append(f"stage {before} -> {now}")
        if previous.get("category") == category and before in STAGE_ORDER[category]:
            if stage_class(category, before) == "final" and stage_class(category, now) == "provisional":
                candidate = True
            if before in ("passed", "in-force", "live") and now in ("withdrawn", "postponed"):
                candidate = True
    if category == "enforcement" and story.get("outcome") == "for" and previous.get("outcome") in (None, "pending", "against"):
        changes.append(f"outcome {previous.get('outcome') or 'pending'} -> for: an earlier report of the allegation "
                       "needs a pinned update")
        candidate = True
    elif category == "enforcement" and previous.get("outcome") and previous["outcome"] != story.get("outcome") and before == now:
        changes.append(f"outcome {previous['outcome']} -> {story.get('outcome')}")
        candidate = True
    # the same article across runs: its link key or its ref (a public file has refs only)
    # an ambiguous ref (repair round 3) never says two figures are the same article's
    earlier = [(fig.get("by"), {k for k in cluster.entry_keys(fig) if not cluster.ref_ambiguous(k, ambiguous)},
                round(float(fig.get("amount") or 0))) for fig in previous.get("figures") or []]
    current = {}
    for n, fig in enumerate(story["figures"]):
        keys = {k for k in cluster.entry_keys(fig) if not cluster.ref_ambiguous(k, ambiguous)}
        group = current.setdefault((fig["by"], (cluster.url_key(fig) or cluster.article_ref(fig)) if keys
                                    else f"ambiguous:{n}"), [set(), set()])
        group[0].update(keys)
        group[1].add(round(fig["amount"]))
    for key in sorted(current, key=lambda k: (k[0] or "", k[1] or "")):
        keys, amounts = current[key]
        before = {amount for by, prev_keys, amount in earlier if by == key[0] and prev_keys & keys}
        added = sorted(amounts - before) if before else []
        if added:
            old = ", ".join(f"{a:,}" for a in sorted(before))
            changes.append(f"{key[0]} now states {', '.join(f'{a:,}' for a in added)} USD (previously {old} USD)")
            candidate = True
    return changes, candidate


# ---------------------------------------------------------------- collect

RULES = [
    "General stories are crypto news that is not a security incident; they never appear in top or alsoSeen.",
    "A story is confirmed by a primary document or by two unhedged outlets that do not credit each other; a rumour "
    "never votes, and a company or legal story also needs an outlet that cites the acting side's own statement, a "
    "filing or a court record.",
    "The stage (proposed, advanced, alleged, announced ...) is part of every title; a proposal is never reported as "
    "done, and a legal action carries its outcome (pending, against, for, settled or unknown).",
    "Money is listed in figures[] with its role, its qualifier, its bound and its source; nothing is a reported "
    "loss, nothing is averaged.",
    "No price, market or investment stories; no token promotion; no sponsored posts, press releases, opinion, "
    "round-ups, explainers or retrospectives.",
    "No individual's name: a capitalised word the radar cannot place is treated as a person's, the outlets' wording "
    "of that story is withheld, and legal stories without a known organisation as their party are held for the owner.",
]


def _timing(m, fresh_from, fresh_to):
    """(source id, clause) when the item's own text places the act inside the fresh window (a time word, or a date in
    the window), else None."""
    for text in (m.title or "", m.excerpt or ""):
        match = TIME_WORD.search(text)
        if match:
            return m.sid, _clause(text, match.start(), match.end())
        for value, start, end in dates_in_text(text, m.published.date(), max_back_days=30, with_spans=True):
            if fresh_from.date() <= value < fresh_to.date():
                return m.sid, _clause(text, start, end)
    return None


def _media_names(sources_by_id):
    names = {n.lower() for n in MEDIA} | set(_MEDIA_ALIAS.values()) | set(_allow("publishers", "securityFirms"))
    for source in sources_by_id.values():
        for name in (source.get("publisher"), source.get("name")):
            if name:
                names.add(name.lower())
    return frozenset(names)


def _lane_items(result):
    """A source's parsed items for this lane: its feed items plus, in offline mode, the general fixture's items; one
    per link."""
    seen, out = set(), []
    for item in list(result.get("items") or []) + list(result.get("generalOnlyItems") or []):
        key = item.get("url") or item.get("key")
        if key in seen or item.get("kind") == "structured":
            continue
        seen.add(key)
        out.append(item)
    return out


def _single_line(story):
    """A single-outlet story as one line: enough to follow it up tomorrow, without its words."""
    first = story["sources"][0]
    line = {
        "id": story["id"], "category": story["category"], "stage": story["stage"], "status": story["status"],
        "title": story["title"], "dateUtc": story["dateUtc"], "score": story["score"]["total"],
        "publisher": first["publisher"], "actors": story["actors"], "docRef": story["docRef"],
        "personRisk": story["personRisk"], "firstRadarDate": story["firstRadarDate"], "keys": story["keys"],
        "sources": [{k: first[k] for k in ("id", "url", "urlRef", "urlWithheld", "publishedUtc", "tier", "publisher",
                                           "category", "stage", "outcome", "votes", "credits", "onRecord", "rumour",
                                           "citeAs") if k in first}],
    }
    if "outcome" in story:
        line["outcome"] = story["outcome"]
    return line


def collect(results, sources_by_id, run_date, fresh_from, fresh_to, history_dir=None, run_names=None, incidents=(),
            lookback_days=14, max_age_days=120):
    """The lane's block for the radar file, the links it withholds ({urlRef: url}) and the text it keeps out of the
    committed file (held stories and withheld wording, for the gitignored cache).

    results: every source's parse result. run_names: what cluster.build_mentions learned (people, known). incidents:
    the security lanes' final candidates (top and alsoSeen), for cross-references only."""
    run_names = run_names or {}
    lane_sources = [s for sid, s in sources_by_id.items() if enabled(s) and sid in results]
    end_of_run = day_start(run_date) + dt.timedelta(days=1)
    oldest = day_start(run_date) - dt.timedelta(days=max_age_days)
    excluded = {reason: 0 for reason in EXCLUSION_REASONS}
    excluded["undated"] = 0
    rows, kept, all_items = [], [], []
    routed = []   # security items this lane leaves to the security lanes (the pipeline lists those they do not carry)
    known = set(run_names.get("known") or ())
    for source in lane_sources:
        known.update(w.lower() for w in re.findall(r"[A-Za-z][A-Za-z0-9]+", f"{source.get('name') or ''} {source.get('publisher') or ''}"))
        items = _lane_items(results[source["id"]])
        row = {"id": source["id"], "items": len(items), "kept": 0, "excluded": 0}
        for item in items:
            all_items.append(item)
            verdict = assess_general(item, source, run_date=run_date)
            published = parse_iso(item["publishedUtc"]) if item.get("publishedUtc") else None
            if verdict["keep"] and (published is None or published >= end_of_run):
                verdict = dict(verdict, keep=False, reason="undated")
            if not verdict["keep"]:
                if verdict["reason"] == "security-item":
                    routed.append((source, item))
                excluded[verdict["reason"]] = excluded.get(verdict["reason"], 0) + 1
                row["excluded"] += 1
                continue
            row["kept"] += 1
            kept.append((source, item, verdict, published))
        rows.append(row)

    # person names: everything the security path learned, plus this lane's own items (general-only sources and
    # fixtures are not seen by the security path), under the radar's existing rules
    found = []
    for item in all_items:
        when = cluster._item_when(item)
        if when is not None and when < oldest:
            continue
        for field in ("title", "excerpt", "lead"):
            safety.redact_people(item.get(field) or "", known, found=found)
    not_people = classify.not_people_names() | {p.lower() for p in classify.AI_PRODUCTS} | {n.lower() for n in KNOWN_ORGS}
    tokens = set(safety.person_tokens(found, known, not_people))
    if run_names.get("people") is not None:
        tokens |= set(run_names["people"].tokens)
    base_people = safety.People(tokens)
    vocabulary = vocabulary_of(all_items)
    media = _media_names(sources_by_id)

    # first pass: read the names of every kept headline under the existing redaction; whatever stays unresolved is
    # taken for a person and joins the lane's person tokens, so it is redacted in every other item too
    drafts = []
    for source, item, verdict, published in kept:
        publisher = source.get("publisher") or source["name"]
        title0 = safety.sanitize(item.get("title") or "", known, base_people)[0]
        excerpt0 = safety.sanitize(item.get("excerpt") or "", known, base_people)[0]
        names = read_names(title0, excerpt0, own={publisher, source["name"]}, vocabulary=vocabulary,
                           category=verdict["category"])
        drafts.append((source, item, verdict, published, publisher, title0, excerpt0, names))
    # organisation evidence counts for the whole run: a name one item writes as "exchange <Name>" is an organisation
    # in every other headline too, never a person there
    evidenced = {name.lower() for draft in drafts for name in draft[7].evidenced}
    # ... and so does a product, an upgrade or a law one headline names as such ("Glamsterdam upgrade")
    things = {name.lower() for draft in drafts for name in draft[7].things}
    for draft in drafts:
        names = draft[7]
        for name in [n for n in names.unresolved if n.lower() in evidenced or n.lower() in things]:
            names.unresolved.remove(name)
            if name.lower() in evidenced:
                names.evidenced.append(name)
            if not names.unresolved:
                names.lead_person = draft[5].lstrip("\"'‘“ ").startswith(safety.PERSON)
        for name in names.unresolved:
            tokens.add(name)
            tokens.update(w for w in name.split() if len(w) >= 3)
    lane_people = safety.People(tokens)

    # the items routed to the security lanes get the same name reading as the kept ones: a name the radar cannot place
    # (a redacted name, a name pair, or a single name anywhere but the headline's opening actor) sends the item to the
    # owner's review with its words withheld; it is never listed with its title, excerpt or link
    routed_out = []
    for source, item in routed:
        publisher = source.get("publisher") or source["name"]
        title0 = safety.sanitize(item.get("title") or "", known, lane_people)[0]
        excerpt0 = safety.sanitize(item.get("excerpt") or "", known, lane_people)[0]
        names = read_names(title0, excerpt0, own={publisher, source["name"]}, vocabulary=vocabulary)
        # no exemption for a single unknown word that opens the headline: a routed item is listed with its title,
        # excerpt and link, so a word the radar cannot place there ("Halvek Urges Immediate Wallet Upgrade") is held
        # like any other (repair round 2)
        unplaced = [n for n in names.unresolved if n.lower() not in evidenced and n.lower() not in things]
        review = None
        if safety.PERSON in title0 or safety.PERSON in excerpt0:
            review = "a person's name was redacted from the item"
        elif unplaced:
            review = "a name the radar cannot place (treated as a person's)"
        routed_out.append((source, item, review))
    routed = routed_out

    items = []
    for source, item, verdict, published, publisher, title0, excerpt0, names in drafts:
        item_names = []
        title, t_flags = safety.sanitize(item.get("title") or "", known, lane_people, found=item_names)
        excerpt, e_flags = safety.sanitize(item.get("excerpt") or "", known, lane_people, found=item_names)
        category, group = verdict["category"], GROUP[verdict["category"]]
        url = item.get("url")
        actors = [o[0] for o in names.orgs] + list(names.evidenced) + [a[0] for a in names.authorities]
        # the item's own organisations are not a person in its link ("bluefin-shut-down-perps"): a name this item's
        # own text redacted always counts
        # nor is a word the item's own published (redacted) headline still shows: the link repeats nothing new
        own_orgs = {safety.fold(a) for a in actors}
        shown = set(re.findall(r"[a-z0-9]+", safety.fold(title)))
        def repeated(name):
            words = re.findall(r"[a-z0-9]+", safety.fold(name))
            return bool(words) and (safety.fold(name) in own_orgs or all(w in shown for w in words))
        # the run's names that this item's own headline repeats are excused; a name this item's own text redacted
        # counts unless it IS one of the item's own organisations (a word the headline merely shows is not excused:
        # 2026-11-29 verifier finding)
        url_names = ({t for t in lane_people.tokens if not repeated(t)}
                     | {name for name, _ in item_names if safety.fold(name) not in own_orgs})
        url_public, url_ref = url, None
        if url and safety.url_names_person(url, url_names):
            url_public, url_ref = safety.url_origin(url), safety.url_ref(url)
        org_party, person_party = party_of(title0, names) if category == "enforcement" else (False, False)
        raw_text = f"{item.get('title') or ''}. {item.get('excerpt') or ''}"
        m = GItem(
            source=source, sid=source["id"], tier=source["tier"], publisher=publisher, item=item,
            raw_title=title0, raw_excerpt=excerpt0, title=title, excerpt=excerpt, published=published,
            category=category, group=group, stage=verdict["stage"], outcome=verdict["outcome"], flags=verdict["flags"],
            stage_field=verdict.get("stageField"), names=names,
            orgs=frozenset({o[0].lower() for o in names.orgs} | {e.lower() for e in names.evidenced}),
            auth=frozenset({a[0].lower() for a in names.authorities} | ({names.lead_place.lower()} if names.lead_place else set())),
            topic=_topic(title, names), distinct=_distinct(title, names), doc_ref=doc_ref(title, names, group),
            full_topic=_full_topic(title, excerpt, names), jur=_jurisdictions(names),
            days=_days(f"{title} {excerpt}"), excerpt_orgs=_excerpt_orgs(excerpt),
            url=url, url_public=url_public, url_ref=url_ref,
            credit=credit_of(item, item.get("title") or "", item.get("excerpt") or "", publisher, actors, media),
            on_record=bool(ON_RECORD.search(raw_text)), hedge=bool(GENERAL_HEDGE.search(item.get("title") or "")),
            walk_back=bool(WALK_BACK.search(raw_text)), person_party=person_party, org_party=org_party,
            unresolved=list(names.unresolved),
            redactions={"names": t_flags["names"] + e_flags["names"], "code": t_flags["code"] + e_flags["code"],
                        "instructions": t_flags["instructions"] + e_flags["instructions"]},
            votes=False, carried=False)
        m.timing = _timing(m, fresh_from, fresh_to)
        items.append(m)

    history = load_history(history_dir, run_date, days=lookback_days)
    # a ref on two items of today's run is ambiguous as well (repair round 3)
    history["ambiguousRefs"] |= cluster.duplicate_refs(cluster.article_ref(m) for m in items)
    by_link = {}
    for incident in incidents or ():
        for entry in incident.get("sources") or []:
            if isinstance(entry, dict) and cluster.url_key(entry):
                by_link.setdefault(cluster.url_key(entry), set()).add(incident["id"])
    ctx = {"run_date": run_date}
    candidates, held_public, held_private, withheld_text, withheld_links = [], [], [], {}, {}
    change_list, stale = [], 0
    neutral_n = 0
    built = []
    for members in cluster_items(items):
        story, held, private = build_story(members, ctx)
        freshest = story["_freshest"]
        if not (fresh_from <= freshest.published < fresh_to):
            stale += 1
            continue
        built.append((members, story, held, private))
    # history matches one to one; a carried source is never an article that is a fresh member of ANY story of this run
    assigned = assign_previous([story for _, story, held, _ in built if not held], history)
    run_now = ({m.key for m in items} | {safety.url_ref(m.url) for m in items if m.url}
               | {cluster.article_ref(m) for m in items} - {None})
    for members, story, held, private in built:
        previous = assigned.get(id(story)) if not held else None
        # the stage of a matched entry is comparable only when the two share an article, name the same document or
        # are the same category: a story of another category that took the id has no stage history here
        shares = bool(previous and (_shared_keys(story, previous, history["ambiguousRefs"])
                                    or (story["docRef"] and story["docRef"] == previous["docRef"])
                                    or previous.get("category") == story["category"]))
        if previous:
            now = run_now
            carried = []
            for entry in previous["sources"]:
                key = cluster.url_key(entry)
                if key in now or (entry.get("url") and not entry.get("urlRef") and safety.url_ref(entry["url"]) in now):
                    continue
                if entry.get("ref") and (entry["ref"] in now or (
                        previous.get("public") and cluster.ref_ambiguous(entry["ref"], history["ambiguousRefs"]))):
                    continue    # still in today's feeds, or (public, ambiguous ref) it may be: never carried
                entry = history_mod.rescrub(entry, lane_people, known)
                if previous.get("public"):
                    # the public copy keeps no wording: a carried entry votes only when it voted and was an outlet
                    # group of its own (spec 4.2); otherwise it is listed only
                    entry["votes"] = bool(entry.get("votes") and entry.get("independent"))
                    entry["textMissing"] = True
                entry["carried"] = True
                entry.setdefault("carriedFrom", previous["radarDate"])
                carried.append(_carried_item(entry, sources_by_id))
            story, held, private = build_story(members, ctx, previous=previous, carried=carried)
            story["id"] = previous["id"]
            story["followUp"] = True
            story["firstRadarDate"] = previous["firstRadarDate"]
            story["_newOutlets"] = any(m.key not in previous["urls"] and cluster.article_ref(m) not in previous["urls"]
                                       for m in members)
            earlier = [h for h in previous["stageHistory"] if isinstance(h, dict)]
            # a stage change is history only for a comparable entry (see shares above)
            if shares and previous.get("stage") and previous["stage"] != story["stage"]:
                earlier.append({"stage": previous["stage"], "radarDate": previous["radarDate"]})
            story["_sharesArticle"] = shares
            story["stageHistory"] = earlier + story["stageHistory"]
        story["_previous"] = previous
        links = sorted({iid for m in members for key in (m.key, m.url, safety.url_ref(m.url or ""))
                        for iid in by_link.get(key, ())})
        story["relatedIncidentIds"] = links
        # one id scheme in both files (spec 2.5): the slug of the CANONICAL vetted actors, else a neutral counter per run;
        # an earlier run's id is kept only when it is in public form for today's story
        base = "-".join(slugify(a) for a in story["actorsCanonical"][:2]) if story.get("actorsVetted") else ""
        slug = slugify(f"{base}-{story['category']}") if base else None
        if story["id"] and not public_story_id(story["id"], slug):
            story["id"] = None
        if not story["id"] and held and not base:
            # a held story with no organisation to name it by: a plain counter per run and date, numbered below (repair
            # round 4: the id was a hash of its links, which may spell the name it holds back)
            story["id"] = f"g-{story['dateUtc']}-held-?"
        elif not story["id"] and base:
            story["id"] = f"g-{story['dateUtc']}-{slug}"
        elif not story["id"]:
            neutral_n += 1
            story["id"] = f"{_PENDING_STORY}{neutral_n}"
        for m in list(members) + list(story.pop("_carried", ())):
            if m.url_ref and m.url and m.url != m.url_public:
                withheld_links[m.url_ref] = m.url
        if held:
            publishers = sorted({m.publisher for m in members})
            held_public.append({"id": story["id"], "category": story["category"], "stage": story["stage"],
                                "reason": held, "publishers": publishers, "dateUtc": story["dateUtc"],
                                "tiers": sorted({m.tier for m in members})})
            held_private.append({"id": story["id"], "reason": held, "category": story["category"],
                                 "stage": story["stage"], "outcome": story.get("outcome"),
                                 "sources": [{"sourceId": m.sid, "publisher": m.publisher, "tier": m.tier,
                                              "publishedUtc": iso_z(m.published), "title": m.raw_title,
                                              "excerpt": m.raw_excerpt, "url": m.url} for m in members]})
            continue
        if private:
            withheld_text[story["id"]] = private
        candidates.append(story)

    # held stories numbered per date, in an order of fields with no name in them (date, category, stage, reason,
    # outlets, tiers, earliest publication time); held_public and held_private are appended in step
    pending = [i for i, h in enumerate(held_public) if h["id"].endswith("-held-?")]
    pending.sort(key=lambda i: (held_public[i]["dateUtc"], held_public[i]["category"], held_public[i]["stage"],
                                held_public[i]["reason"], held_public[i]["publishers"], held_public[i]["tiers"],
                                min((s["publishedUtc"] or "") for s in held_private[i]["sources"])))
    per_day = {}
    for i in pending:
        day = held_public[i]["dateUtc"]
        per_day[day] = per_day.get(day, 0) + 1
        held_public[i]["id"] = held_private[i]["id"] = f"g-{day}-held-{per_day[day]}"
    # stories whose actors did not vet: "g-<date>-<category>-w<run date>-<n>", numbered in an order of fields with no
    # name in them (date, category, stage, status, earliest publication, outlets)
    pending = [s for s in candidates if s["id"].startswith(_PENDING_STORY)]
    pending.sort(key=lambda s: (s["dateUtc"], s["category"], s["stage"], s["status"],
                                min(iso_z(m.published) for m in s["_members"]), sorted({m.sid for m in s["_members"]})))
    for n, story in enumerate(pending, 1):
        new = f"g-{story['dateUtc']}-{story['category']}-w{run_date.strftime('%Y%m%d')}-{n}"
        if story["id"] in withheld_text:
            withheld_text[new] = withheld_text.pop(story["id"])
        story["id"] = new
    # ids are unique within a run (the incidents' "-2", "-3" rule), for candidates and held stories together
    seen_ids = {}
    for entry in sorted(candidates + held_public, key=lambda s: (s["dateUtc"], s["id"], s.get("title") or s.get("reason") or "")):
        base = entry["id"]
        seen_ids[base] = seen_ids.get(base, 0) + 1
        if seen_ids[base] > 1:
            renamed = f"{base}-{seen_ids[base]}"
            for private in held_private:
                if private["id"] == base and entry in held_public:
                    private["id"] = renamed
                    break
            if base in withheld_text and entry in candidates:
                withheld_text[renamed] = withheld_text.pop(base)
            entry["id"] = renamed

    for story in candidates:
        previous = story.pop("_previous")
        groups, voters, primary = story["_groups"], story["_voters"], story["_primary"]
        tier_c = {m.sid for m in story["_members"] if m.tier == "C"}
        if previous:
            story["relatedIds"] = []
        story["score"] = score(story, voters, groups, run_date, previous, tier_c,
                               history_omits=bool(history.get("omittedPersonRows")))
        story["shortReady"] = short_ready(story, groups, primary)
        shared_article = story.pop("_sharesArticle", True)
        changes, candidate = corrections(story, previous if shared_article else dict(previous, stage=None),
                                         history["ambiguousRefs"])
        if changes:
            story["notes"].append("Changed since the " + previous["radarDate"] + " radar: " + "; ".join(changes) + ".")
            change_list.append({"storyId": story["id"], "previousRadarDate": previous["radarDate"],
                                "changes": changes, "correctionCandidate": candidate})
    _cross_reference(candidates)
    for story in candidates:
        for key in [k for k in story if k.startswith("_")]:
            story.pop(key)
    candidates.sort(key=lambda s: (-s["score"]["total"], s["id"]))
    multi = [s for s in candidates if len({e.get("publisher") for e in s["sources"]}) >= 2]
    single = [s for s in candidates if len({e.get("publisher") for e in s["sources"]}) < 2]
    full = sorted(multi + single[:FULL_SINGLE_OUTLET], key=lambda s: (-s["score"]["total"], s["id"]))
    lines = [_single_line(s) for s in single[FULL_SINGLE_OUTLET:]]
    held_public.sort(key=lambda h: (h["dateUtc"], h["id"]), reverse=True)
    by_category = {c: sum(1 for s in candidates if s["category"] == c) for c in CATEGORIES}
    block = {
        "schema": GENERAL_SCHEMA,
        "lane": LANE,
        "window": {"freshFrom": iso_z(fresh_from), "freshTo": iso_z(fresh_to),
                   "days": (fresh_to - fresh_from).days, "lookbackDays": lookback_days},
        "rules": list(RULES),
        "history": {"files": history["files"], "previousStories": len(history["stories"])},
        "counts": {
            "sources": len(lane_sources), "items": sum(r["items"] for r in rows), "kept": len(kept),
            "stories": len(candidates) + len(held_public) + stale, "candidates": len(candidates),
            "confirmed": sum(1 for s in candidates if s["status"] == "confirmed"),
            "developing": sum(1 for s in candidates if s["status"] == "developing"),
            "held": len(held_public), "outsideWindow": stale, "singles": len(lines),
            "wordingWithheld": sum(1 for s in candidates if s["personRisk"]),
            "byCategory": by_category,
            "heldByReason": {r: sum(1 for h in held_public if h["reason"] == r) for r in sorted({h["reason"] for h in held_public})},
            "excluded": excluded,
        },
        "sources": rows,
        "top": [s["id"] for s in candidates[:TOP_N]],
        "stories": full,
        "singles": lines,
        "held": held_public,
        "corrections": change_list,
    }
    private = {"held": sorted(held_private, key=lambda h: h["id"]), "wordingWithheld": dict(sorted(withheld_text.items())),
               # in memory only: the pipeline pops it before anything is written
               "routed": routed}
    return block, withheld_links, private


_PENDING_STORY = "g-?w-"


def public_story_id(story_id, slug):
    """Is an earlier run's story id in public form for today's story: a neutral id, or the slug of today's canonical
    vetted actors (spec 2.5)? A held counter id is local to its run and never carried."""
    if not isinstance(story_id, str):
        return False
    if re.fullmatch(r"g-\d{4}-\d{2}-\d{2}-(?:" + "|".join(CATEGORIES) + r")-w\d{8}-\d+(?:-\d+)?", story_id):
        return True
    return bool(slug and re.fullmatch(rf"g-\d{{4}}-\d{{2}}-\d{{2}}-{re.escape(slug)}(?:-\d+)?", story_id))


NOTE_RELATED = ("Possibly the same act as {n} other report(s) in this file ({ids}): they share too little for the radar "
                "to merge them (an authority or a country alone never merges two reports). Read them together; they "
                "do not confirm each other.")


def _cross_reference(stories):
    """Stories the radar kept apart that may still report one act: the same group, and a shared authority or country
    with two topic words, or a shared organisation with one. Listed in relatedIds with a note, never merged and never
    a confirmation."""
    for i, a in enumerate(stories):
        for b in stories[i + 1:]:
            if GROUP[a["category"]] != GROUP[b["category"]]:
                continue
            if abs((dt.date.fromisoformat(a["dateUtc"]) - dt.date.fromisoformat(b["dateUtc"])).days) > 2:
                continue
            stems = set(a["keys"]["topic"]) & set(b["keys"]["topic"])
            orgs = set(a["keys"]["orgs"]) & set(b["keys"]["orgs"])
            authorities = set(a["keys"]["authorities"]) & set(b["keys"]["authorities"])
            # a launch and a company report of one act ("XRP Ledger lending ... Dec. 11" and "Ripple's lending plan
            # ... vaults on Dec. 9"): a calendar day both name, a shared topic word, and an organisation of one that
            # the other names (as an organisation or in its words)
            days_a = set().union(*(m.days for m in a.get("_members") or ()))
            days_b = set().union(*(m.days for m in b.get("_members") or ()))
            named_a = {w for o in a["keys"]["orgs"] for w in o.split() if len(w) >= 3}
            named_b = {w for o in b["keys"]["orgs"] for w in o.split() if len(w) >= 3}
            org_link = bool(orgs) or bool(named_a & (named_b | set(b["keys"]["topic"]))) or bool(
                named_b & (named_a | set(a["keys"]["topic"])))
            dated = bool(days_a & days_b) and org_link and bool(stems)
            if (orgs and stems) or (authorities and len(stems) >= 2) or dated:
                a["relatedIds"].append(b["id"])
                b["relatedIds"].append(a["id"])
    for story in stories:
        if story["relatedIds"]:
            story["relatedIds"] = sorted(set(story["relatedIds"]))
            story["notes"].append(NOTE_RELATED.format(n=len(story["relatedIds"]), ids=", ".join(story["relatedIds"])))


def empty_block(fresh_from, fresh_to, lookback_days=14):
    """The block of a run in which no source takes part in the lane."""
    block, _, _ = collect({}, {}, fresh_from.date(), fresh_from, fresh_to, lookback_days=lookback_days)
    return block
