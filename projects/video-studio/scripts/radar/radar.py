#!/usr/bin/env python3
"""News radar CLI (Python 3 standard library only).

    python3 scripts/radar/radar.py collect --date 2026-11-24
    python3 scripts/radar/radar.py collect --date 2026-11-24 --offline-fixtures
    python3 scripts/radar/radar.py publish --date 2026-11-24 [--full-dir] [--public-dir] [--check]

Live runs write the FULL file (titles, excerpts, links) to .cache/radar/full/<date>.json
and <date>.md (gitignored, stays on this machine) and the PUBLIC copy (no source text)
to content/zoora-security/radar/<date>.json, and keep a polite cache in .cache/radar/.
Offline runs read scripts/radar/fixtures/ and write to .cache/radar/offline-out/ (public
copy in its public/ folder) unless --out-dir is given. The full file never goes under
content/: such an --out-dir is refused (exit 2).
"""

import argparse
import datetime as dt
import os
import sys

sys.path.append(os.path.dirname(os.path.abspath(__file__)))  # after the standard library: a module here never shadows it

from radarlib import fetch, pipeline, publish  # noqa: E402


def _date(text):
    try:
        return dt.date.fromisoformat(text)
    except ValueError:
        raise argparse.ArgumentTypeError(f"not a YYYY-MM-DD date: {text!r}") from None


def main(argv=None):
    parser = argparse.ArgumentParser(prog="radar.py", description=__doc__.split("\n\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    collect = sub.add_parser("collect", help="fetch, cluster, rank and write the daily brief")
    collect.add_argument("--date", type=_date, default=dt.datetime.now(dt.timezone.utc).date(),
                         help="run date (UTC), default today")
    collect.add_argument("--offline-fixtures", action="store_true",
                         help="read scripts/radar/fixtures/ instead of the network")
    collect.add_argument("--out-dir", help="directory of the FULL file (default: .cache/radar/full; offline: "
                                           ".cache/radar/offline-out); never under content/")
    collect.add_argument("--cache-dir", default=pipeline.DEFAULT_CACHE, help="cache directory (gitignored)")
    collect.add_argument("--no-cache", action="store_true", help="do not read or write the cache")
    collect.add_argument("--fixtures-dir", default=pipeline.DEFAULT_FIXTURES)
    collect.add_argument("--history-dir", action="append",
                         help="previous radar outputs; repeatable, per date the first readable full file wins, else a "
                              "public one (default: the output and public directories; offline: none)")
    collect.add_argument("--public-dir", help="directory of the public copy (no source text; default: "
                                              "content/zoora-security/radar, but <out-dir>/public when --out-dir "
                                              "is given or the run is offline)")
    collect.add_argument("--no-public", action="store_true", help="do not write the public copy")
    collect.add_argument("--sources", default=pipeline.DEFAULT_SOURCES, help="sources.json path")
    collect.add_argument("--window-days", type=int, default=3, help="fresh window in days, ending on --date")
    collect.add_argument("--lookback-days", type=int, default=14, help="history and novelty window")
    collect.add_argument("--max-age-days", type=int, default=120, help="oldest incident a follow-up can attach to")
    collect.add_argument("--only", help="comma-separated source ids")
    collect.add_argument("--user-agent", help="override the User-Agent (default from sources.json or RADAR_USER_AGENT)")
    collect.add_argument("--no-network", action="store_true",
                         help="never open a connection: read the cache only (audits and replays of a cached day)")
    collect.add_argument("--quiet", action="store_true")
    pub = sub.add_parser("publish", help="write (or --check) the public copy of a full radar file")
    pub.add_argument("--date", type=_date, required=True)
    pub.add_argument("--full-dir", default=publish.DEFAULT_FULL, help="directory of the full file")
    pub.add_argument("--public-dir", default=publish.DEFAULT_PUBLIC, help="directory of the public copy")
    pub.add_argument("--sources", default=pipeline.DEFAULT_SOURCES, help="sources.json path")
    pub.add_argument("--check", action="store_true",
                     help="write nothing: validate the existing public JSON of --date (exit 0 pass, 1 fail, 2 input)")
    args = parser.parse_args(argv)
    if args.command == "publish":
        return _publish(args)

    log = (lambda msg: None) if args.quiet else (lambda msg: print(msg, file=sys.stderr))
    if args.window_days < 1 or args.lookback_days < 1 or args.max_age_days < args.window_days:
        parser.error("window, lookback and max-age must be positive and max-age >= window")
    only = {s.strip() for s in args.only.split(",")} if args.only else None
    out_dir = args.out_dir or (pipeline.DEFAULT_OFFLINE_OUT if args.offline_fixtures else pipeline.DEFAULT_FULL)
    # the committed public directory is the default only when --out-dir is left at its default too: an audit or replay
    # with its own --out-dir never overwrites a committed public file (repair round 2)
    public_dir = None if args.no_public else (
        args.public_dir or (os.path.join(out_dir, "public") if args.offline_fixtures or args.out_dir
                            else pipeline.DEFAULT_PUBLIC))
    try:
        doc, json_path, md_path = pipeline.run_collect(
            args.date,
            offline=args.offline_fixtures,
            out_dir=out_dir,
            cache_dir=None if args.no_cache else args.cache_dir,
            sources_path=args.sources,
            fixtures_dir=args.fixtures_dir,
            history_dir=args.history_dir,
            window_days=args.window_days,
            lookback_days=args.lookback_days,
            max_age_days=args.max_age_days,
            user_agent=args.user_agent,
            only=only,
            log=log,
            client=fetch.NoNetworkClient() if args.no_network else None,
            public_dir=public_dir,
        )
    except (OSError, ValueError) as err:
        print(f"radar: {err}", file=sys.stderr)
        return 2
    counts = doc["counts"]
    print(f"radar {doc['runDate']} ({doc['mode']}): {counts['sourcesOk']}/{counts['sourcesTotal']} sources ok, "
          f"{counts['items']} items, {counts['securityRelevant']} security-relevant, "
          f"{counts['candidates']} candidate incidents")
    lane = (doc.get("general") or {}).get("counts")
    if lane:
        print(f"general: {lane['candidates']} stories, {lane['confirmed']} confirmed, {lane['held']} held, "
              f"{sum(lane['excluded'].values())} items excluded")
    for row in doc["sources"]:
        print(f"  {row['id']:<18} {row['tier']} {str(row['status']):<13} items={row['items']:<4} "
              f"relevant={row['relevant']:<3} {('; '.join(row['warnings'][:1]))[:90]}")
    for rank, inc in enumerate(doc["top"], 1):
        print(f"  #{rank} {inc['score']['total']:>5}  {inc['status']:<10} {inc['title']}")
    print(f"wrote {json_path}\nwrote {md_path}")
    if public_dir:
        print(f"wrote {os.path.join(public_dir, args.date.isoformat() + '.json')} (public copy)")
    if counts["sourcesOk"] == 0:
        return 1
    return 0


def _publish(args):
    date = args.date.isoformat()
    try:
        if args.check:
            problems = publish.check_file(date, args.public_dir, args.sources)
            for problem in problems:
                print(f"radar publish --check: {problem}", file=sys.stderr)
            print(f"public copy {date}: {'FAIL' if problems else 'ok'}")
            return 1 if problems else 0
        path = publish.publish(date, args.full_dir, args.public_dir, args.sources)
    except (OSError, ValueError) as err:
        # a PublishError names paths only; an OSError names the file
        print(f"radar publish: {err}", file=sys.stderr)
        return 2
    print(f"wrote {path} (public copy)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
