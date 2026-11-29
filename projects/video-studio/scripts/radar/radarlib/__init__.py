"""News radar for the crypto-security channel (working slug `zoora-security`).

Python 3 standard library only. See ../README.md for the pipeline, the source
policy and the accuracy rules every generated line follows.
"""

VERSION = "0.1"
SCHEMA = "zoora-security/radar@1"
# the "general" block of the radar file (the crypto news lane) has its own schema string: a breaking change to the
# block bumps only this one, and the file's own schema stays what every reader checks
GENERAL_SCHEMA = "zoora-security/radar-general@1"
