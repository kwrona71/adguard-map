"""Offline IP address to country lookup, using the DB-IP Lite database."""

from array import array
from bisect import bisect_right
import gzip
import ipaddress
from pathlib import Path
import socket

# Far below the real size, only there to reject a truncated or wrong file.
MIN_RANGES = 100_000


def _v4(value: str) -> int:
    return int.from_bytes(socket.inet_pton(socket.AF_INET, value))


def _v6(value: str) -> int:
    """Return the network half, no country range is smaller than a /64."""
    return int.from_bytes(socket.inet_pton(socket.AF_INET6, value)[:8])


class GeoIP:
    """IP ranges in sorted arrays, about 15 MB in memory."""

    def __init__(self) -> None:
        """Initialize an empty database."""
        self._codes: list[str] = []
        # Family: (range starts, range ends, index of the country code)
        self._ranges = {
            4: (array("I"), array("I"), array("H")),
            6: (array("Q"), array("Q"), array("H")),
        }

    @classmethod
    def load(cls, path: Path, min_ranges: int = MIN_RANGES) -> GeoIP:
        """Read the gzipped CSV. Blocking, run it in the executor."""
        geoip = cls()
        index: dict[str, int] = {}
        with gzip.open(path, "rt", encoding="ascii") as file:
            for line in file:
                start, end, code = line.rstrip().replace('"', "").split(",")[:3]
                family, parse = (6, _v6) if ":" in start else (4, _v4)
                starts, ends, codes = geoip._ranges[family]
                starts.append(parse(start))
                ends.append(parse(end))
                codes.append(index.setdefault(code, len(index)))
        geoip._codes = list(index)
        if len(geoip) < min_ranges:
            raise ValueError(f"only {len(geoip)} ranges in the GeoIP database")
        return geoip

    def __len__(self) -> int:
        """Return the number of ranges."""
        return sum(len(starts) for starts, _, _ in self._ranges.values())

    def country(self, address: str) -> str | None:
        """Return the two letter country code of an address."""
        ip = ipaddress.ip_address(address)
        value = int(ip) if ip.version == 4 else int(ip) >> 64
        starts, ends, codes = self._ranges[ip.version]
        position = bisect_right(starts, value) - 1
        if position < 0 or value > ends[position]:
            return None
        code = self._codes[codes[position]]
        return None if code == "ZZ" else code
