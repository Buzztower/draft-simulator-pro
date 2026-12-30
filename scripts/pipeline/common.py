"""Shared pieces for the pipeline scripts: team codes, positions, CLI and Supabase access."""

import argparse
import json
import os
import re
import sys
import unicodedata
from pathlib import Path
from typing import Any

import httpx

DRAFT_YEAR = 2027
HERE = Path(__file__).parent
TEAMS: list[dict[str, str]] = json.loads((HERE / "teams.json").read_text())
TEAM_CODES = {t["code"] for t in TEAMS}

# nflverse schedules use one style of code and its draft picks another. Relocated clubs
# map to the franchise that exists today.
CODE_ALIASES = {
    "LA": "LAR", "STL": "LAR", "RAM": "LAR", "SD": "LAC", "SDG": "LAC", "OAK": "LV",
    "LVR": "LV", "RAI": "LV", "GNB": "GB", "KAN": "KC", "NOR": "NO", "NWE": "NE",
    "SFO": "SF", "TAM": "TB",
}  # fmt: skip

POSITION_ALIASES = {
    "HB": "RB", "FB": "RB", "T": "OT", "G": "IOL", "OG": "IOL", "C": "IOL", "OL": "IOL",
    "DE": "EDGE", "OLB": "EDGE", "NT": "DT", "DL": "DT", "ILB": "LB", "DB": "CB",
    "CB/WR": "CB", "FS": "S", "SS": "S", "SAF": "S",
}  # fmt: skip


def team_code(raw: str) -> str:
    code = CODE_ALIASES.get(raw, raw)
    if code not in TEAM_CODES:
        raise ValueError(f"Unknown team code {raw!r}")
    return code


def position_group(raw: str) -> str:
    return POSITION_ALIASES.get(raw, raw)


def name_key(name: str) -> str:
    """'Marvin Harrison Jr.' and 'marvin harrison' compare equal."""
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    plain = re.sub(r"[^a-z ]", "", plain.replace("-", " "))
    return re.sub(r"\s+(jr|sr|ii|iii|iv|v)$", "", plain.strip()).replace(" ", "")


SCHOOL_ALIASES = {
    "miamifl": "miami", "olemiss": "mississippi", "southerncalifornia": "usc",
    "centralflorida": "ucf", "pitt": "pittsburgh", "louisianastate": "lsu",
}  # fmt: skip


def school_key(school: str) -> str:
    """'Ohio St.' and 'Ohio State' compare equal."""
    plain = unicodedata.normalize("NFKD", school).encode("ascii", "ignore").decode().lower()
    plain = re.sub(r"\bst\b\.?$", "state", plain.replace("col.", "college").strip())
    plain = re.sub(r"[^a-z]", "", plain)
    return SCHOOL_ALIASES.get(plain, plain)


def parse_args(description: str, *extra: tuple[str, dict[str, Any]]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=description)
    parser.add_argument(
        "--dry-run", action="store_true", help="fetch and compute, but write nothing"
    )
    for flag, options in extra:
        parser.add_argument(flag, **options)
    return parser.parse_args()


class Supabase:
    """The few Data API calls the pipeline needs, made with the secret key."""

    PAGE = 1000

    def __init__(self, url: str, key: str, transport: httpx.BaseTransport | None = None) -> None:
        self.http = httpx.Client(
            base_url=f"{url.rstrip('/')}/rest/v1/",
            headers={"apikey": key},
            timeout=60,
            transport=transport,
        )

    @classmethod
    def from_env(cls) -> "Supabase | None":
        url = os.environ.get("PUBLIC_SUPABASE_URL")
        key = os.environ.get("SUPABASE_SECRET_KEY")
        return cls(url, key) if url and key else None

    def _send(self, method: str, path: str, **kwargs: Any) -> httpx.Response:
        response = self.http.request(method, path, **kwargs)
        if response.is_error:
            raise RuntimeError(f"{method} {path} failed: {response.status_code} {response.text}")
        return response

    def select(self, table: str, order: str, **filters: str) -> list[dict[str, Any]]:
        rows: list[dict[str, Any]] = []
        while True:
            params = {
                "select": "*", "order": order, "limit": self.PAGE, "offset": len(rows), **filters
            }  # fmt: skip
            page = self._send("GET", table, params=params).json()
            rows += page
            if len(page) < self.PAGE:
                return rows

    def upsert(
        self, table: str, rows: list[dict[str, Any]], on_conflict: str, ignore: bool = False
    ) -> None:
        resolution = "ignore-duplicates" if ignore else "merge-duplicates"
        for start in range(0, len(rows), 500):
            self._send(
                "POST",
                table,
                params={"on_conflict": on_conflict},
                headers={"Prefer": f"resolution={resolution},return=minimal"},
                json=rows[start : start + 500],
            )

    def update(self, table: str, values: dict[str, Any], **filters: str) -> None:
        self._send(
            "PATCH", table, params=filters, headers={"Prefer": "return=minimal"}, json=values
        )

    def delete(self, table: str, **filters: str) -> None:
        if not filters:
            raise ValueError("Refusing to delete every row")
        self._send("DELETE", table, params=filters, headers={"Prefer": "return=minimal"})

    def rpc(self, name: str, **args: Any) -> Any:
        response = self._send("POST", f"rpc/{name}", json=args)
        return response.json() if response.content else None


def connect(dry_run: bool) -> Supabase | None:
    """A client, or None on a dry run without credentials. Exits when a real run has none."""
    client = Supabase.from_env()
    if client is None and not dry_run:
        sys.exit("Set PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY, or pass --dry-run.")
    if client is None:
        print("No Supabase credentials: using built-in data only.")
    return client
