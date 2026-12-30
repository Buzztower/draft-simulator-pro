"""Reads and checks data/gm_tenures.csv: who ran each club's drafts since 2007, and says who.

A row covers drafts, not seasons: someone fired the day after a draft still ran it. When a source
says one person had final say while another held the GM title, both get a row. The one without
final say is marked `shared`.
"""

import csv
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

from common import HERE, TEAM_CODES

CSV_FILE = HERE.parents[1] / "data/gm_tenures.csv"
FIRST_DRAFT = 2007
CONTROL = {"primary", "shared", "coach_gm"}
# stated: a source says who had final say. title: they held the job and nothing we read says
# otherwise. unclear: we could not tell who made the picks.
AUTHORITY = {"stated", "title", "unclear"}


@dataclass(frozen=True)
class Tenure:
    team: str
    name: str
    first: int
    last: int | None
    active: bool
    control: str
    authority: str
    source_url: str
    announcement_url: str | None
    notes: str

    @property
    def slug(self) -> str:
        plain = unicodedata.normalize("NFKD", self.name).encode("ascii", "ignore").decode()
        return re.sub(r"[^a-z0-9]+", "-", re.sub(r"['.]", "", plain.lower())).strip("-")

    def covers(self, season: int) -> bool:
        return self.first <= season <= (self.last or season)


def read_tenures(path: Path = CSV_FILE) -> list[Tenure]:
    with path.open(newline="") as file:
        return [
            Tenure(
                row["team_code"],
                row["gm_name"],
                int(row["first_draft"]),
                int(row["last_draft"]) if row["last_draft"] else None,
                row["active"] == "yes",
                row["control_type"],
                row["authority"],
                row["source_url"],
                row["announcement_url"] or None,
                row["notes"],
            )
            for row in csv.DictReader(file)
        ]


def problems(tenures: list[Tenure], last_draft: int) -> list[str]:
    """Everything wrong with the file. Empty means it can be published."""
    found = []
    for t in tenures:
        where = f"{t.team} {t.name} {t.first}"
        if t.team not in TEAM_CODES:
            found.append(f"{where}: unknown team")
        if t.control not in CONTROL or t.authority not in AUTHORITY:
            found.append(f"{where}: unknown control or authority")
        if t.first < FIRST_DRAFT or (t.last is not None and t.last < t.first):
            found.append(f"{where}: bad years")
        if t.last is None and not t.active:
            found.append(f"{where}: open ended, but not active")
        if urlparse(t.source_url).hostname != "en.wikipedia.org":
            found.append(f"{where}: needs a Wikipedia source")
        if not t.notes or "TODO" in t.notes:
            found.append(f"{where}: needs a note")
    for team in sorted(TEAM_CODES):
        for season in range(FIRST_DRAFT, last_draft + 1):
            here = [t for t in tenures if t.team == team and t.covers(season)]
            leads = [t for t in here if t.control != "shared"]
            if not here:
                found.append(f"{team} {season}: nobody listed")
            elif len(here) > 2 or len(leads) > 1 or len({t.name for t in here}) < len(here):
                found.append(f"{team} {season}: {', '.join(t.name for t in here)} overlap")
    return found
