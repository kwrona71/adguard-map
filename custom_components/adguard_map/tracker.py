"""Follow the AdGuard Home query log and count queries per country."""

import asyncio
from collections import Counter, deque
from datetime import datetime, timedelta
import ipaddress
from pathlib import Path
from time import monotonic
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import (
    DOMAIN,
    GEOIP_CHECK_INTERVAL,
    GEOIP_MAX_AGE,
    GEOIP_MAX_BYTES,
    GEOIP_URL,
    LOGGER,
    MAX_PAGES,
    PAGE_SIZE,
    PERIOD_DAYS,
    POLL_INTERVAL,
    RETENTION_DAYS,
    SAVE_DELAY,
    STORAGE_VERSION,
    UNKNOWN_COUNTRY,
)
from .geoip import GeoIP

# Second level labels that are part of the suffix, like in example.com.pl
_SECOND_LEVEL = {"ac", "co", "com", "edu", "gov", "net", "org"}


def base_domain(name: str) -> str:
    """Return the registrable part of a host name, by a simple rule."""
    labels = name.lower().strip(".").split(".")
    keep = 2
    if len(labels) > 2 and len(labels[-1]) == 2 and labels[-2] in _SECOND_LEVEL:
        keep = 3
    return ".".join(labels[-keep:])


def public_address(entry: Any) -> str | None:
    """Return the first public address in the answer to a query."""
    for answer in entry.answer:
        if answer.type not in ("A", "AAAA"):
            continue
        try:
            if ipaddress.ip_address(answer.value).is_global:
                return answer.value
        except ValueError:
            continue
    return None


class Tracker:
    """Keep counters per day, client, country and domain."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize the tracker."""
        self.hass = hass
        self.geoip: GeoIP | None = None
        self.error: str | None = None
        self.last_seen: datetime | None = None
        self.complete = False
        # day -> client -> country -> domain -> queries
        self.days: dict[str, dict[str, dict[str, dict[str, int]]]] = {}
        # day -> client -> domain -> blocked queries
        self.blocked: dict[str, dict[str, dict[str, int]]] = {}
        # (time, client, domain, country or None when blocked), oldest first
        self.recent: deque[tuple[datetime, str, str, str | None]] = deque()
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, DOMAIN)
        self._geoip_path = Path(hass.config.path(DOMAIN, "dbip-country-lite.csv.gz"))
        self._save_at = 0.0
        self._lock = asyncio.Lock()
        self._unsub: list[Any] = []
        self._task: asyncio.Task[None] | None = None

    async def async_start(self) -> None:
        """Load what was stored and start following the query log."""
        if stored := await self._store.async_load():
            self.days = stored["days"]
            self.blocked = stored["blocked"]
            self.last_seen = dt_util.parse_datetime(stored["last_seen"])
            self.complete = True
        self._task = self.hass.async_create_background_task(
            self._async_prepare(), f"{DOMAIN} start"
        )
        self._unsub = [
            async_track_time_interval(
                self.hass, self._async_tick, POLL_INTERVAL, cancel_on_shutdown=True
            ),
            async_track_time_interval(
                self.hass,
                self._async_update_geoip,
                GEOIP_CHECK_INTERVAL,
                cancel_on_shutdown=True,
            ),
        ]

    async def async_stop(self) -> None:
        """Stop following the query log and store the counters."""
        for unsub in self._unsub:
            unsub()
        if self._task:
            self._task.cancel()
        if self.complete:
            await self._store.async_save(self._data_to_store())

    async def _async_prepare(self) -> None:
        await self._async_update_geoip()
        await self._async_tick()

    # GeoIP database

    async def _async_update_geoip(self, _now: datetime | None = None) -> None:
        """Load the database, and download it when it is missing or old."""
        if self.geoip is None:
            self.geoip = await self.hass.async_add_executor_job(self._load_geoip)
        if self.geoip and not await self.hass.async_add_executor_job(self._geoip_old):
            return
        now = dt_util.utcnow()
        # A new file is published in the first days of a month.
        for day in (now, now.replace(day=1) - timedelta(days=1)):
            try:
                self.geoip = await self._async_download(day.strftime("%Y-%m"))
            except Exception as err:  # noqa: BLE001
                LOGGER.warning("Could not download the GeoIP database: %s", err)
            else:
                return

    def _load_geoip(self) -> GeoIP | None:
        try:
            return GeoIP.load(self._geoip_path)
        except FileNotFoundError:
            return None
        except (OSError, ValueError, EOFError) as err:
            LOGGER.warning("Ignoring the stored GeoIP database: %s", err)
            return None

    def _geoip_old(self) -> bool:
        age = dt_util.utcnow().timestamp() - self._geoip_path.stat().st_mtime
        return age > GEOIP_MAX_AGE.total_seconds()

    async def _async_download(self, month: str) -> GeoIP:
        session = async_get_clientsession(self.hass)
        async with asyncio.timeout(120):
            async with session.get(GEOIP_URL.format(month=month)) as response:
                response.raise_for_status()
                content = bytearray()
                async for chunk in response.content.iter_chunked(65536):
                    content += chunk
                    if len(content) > GEOIP_MAX_BYTES:
                        raise ValueError("the file is too large")

        def _save() -> GeoIP:
            self._geoip_path.parent.mkdir(exist_ok=True)
            temporary = self._geoip_path.with_suffix(".tmp")
            temporary.write_bytes(content)
            geoip = GeoIP.load(temporary)
            temporary.replace(self._geoip_path)
            return geoip

        return await self.hass.async_add_executor_job(_save)

    # Query log

    def _client(self) -> Any:
        """Return the client of the official AdGuard Home integration."""
        for entry in self.hass.config_entries.async_loaded_entries("adguard"):
            if client := getattr(entry.runtime_data, "client", None):
                return client
        return None

    async def _async_tick(self, _now: datetime | None = None) -> None:
        if self._lock.locked() or self.geoip is None:
            return
        async with self._lock:
            if (client := self._client()) is None:
                self.error = "adguard_not_loaded"
                return
            try:
                await self._async_poll(client)
            except Exception as err:  # noqa: BLE001
                if self.error is None:
                    LOGGER.warning("Could not read the AdGuard query log: %s", err)
                self.error = "adguard_error"
            else:
                self.error = None

    async def _async_poll(self, client: Any) -> None:
        """Read everything newer than the last query that was counted."""
        cutoff = dt_util.utcnow() - timedelta(days=RETENTION_DAYS)
        since = max(self.last_seen or cutoff, cutoff)
        newest: datetime | None = None
        rows: list[tuple[datetime, str, str, str | None]] = []
        cursor: str | None = None
        for _ in range(MAX_PAGES):
            page = await client.querylog.get(limit=PAGE_SIZE, older_than=cursor)
            new = [entry for entry in page.entries if entry.time > since]
            if new and newest is None:
                newest = new[0].time
            rows += [row for entry in new if (row := self._row(entry))]
            if len(new) < len(page.entries) or not page.cursor or not page.entries:
                break
            cursor = page.cursor
            # Leave room for the rest of Home Assistant during a long read.
            await asyncio.sleep(0.05)

        # Count only now: a failed read above is repeated without duplicates.
        for index, row in enumerate(reversed(rows)):
            self._count(*row)
            if index % 2000 == 1999:
                await asyncio.sleep(0)
        if newest:
            self.last_seen = newest
        self.complete = self.last_seen is not None
        self._purge()
        # Not async_delay_save: every poll would postpone the write again.
        if newest and monotonic() >= self._save_at:
            await self._store.async_save(self._data_to_store())
            self._save_at = monotonic() + SAVE_DELAY

    def _row(self, entry: Any) -> tuple[datetime, str, str, str | None] | None:
        """Reduce a query to (time, client, domain, country or None if blocked)."""
        if entry.question.type not in ("A", "AAAA"):
            return None
        country: str | None = None
        if not entry.filtered:
            if (address := public_address(entry)) is None:
                return None
            country = self.geoip.country(address) or UNKNOWN_COUNTRY
        info = entry.client_info
        client = (info.name if info else "") or entry.client_ip
        name = entry.question.name.lower().strip(".")
        # Blocked: the full name, often only a telemetry host of a known domain
        return entry.time, client, base_domain(name) if country else name, country

    def _count(
        self, time: datetime, client: str, domain: str, country: str | None
    ) -> None:
        day = dt_util.as_local(time).date().isoformat()
        if country is None:
            domains = self.blocked.setdefault(day, {}).setdefault(client, {})
        else:
            countries = self.days.setdefault(day, {}).setdefault(client, {})
            domains = countries.setdefault(country, {})
        domains[domain] = domains.get(domain, 0) + 1
        self.recent.append((time, client, domain, country))

    def _purge(self) -> None:
        hour_ago = dt_util.utcnow() - timedelta(hours=1)
        while self.recent and self.recent[0][0] < hour_ago:
            self.recent.popleft()
        first = (dt_util.now().date() - timedelta(days=RETENTION_DAYS - 1)).isoformat()
        for days in (self.days, self.blocked):
            for day in [day for day in days if day < first]:
                del days[day]

    def _data_to_store(self) -> dict[str, Any]:
        return {
            "days": self.days,
            "blocked": self.blocked,
            "last_seen": self.last_seen.isoformat() if self.last_seen else None,
        }

    # What the panel asks for

    def _rows(self, period: str) -> Any:
        """Yield (client, country or None when blocked, domain, queries)."""
        if period == "hour":
            for _, client, domain, country in self.recent:
                yield client, country, domain, 1
            return
        first = dt_util.now().date() - timedelta(days=PERIOD_DAYS[period] - 1)
        for day, clients in self.days.items():
            if day >= first.isoformat():
                for client, countries in clients.items():
                    for country, domains in countries.items():
                        for domain, count in domains.items():
                            yield client, country, domain, count
        for day, clients in self.blocked.items():
            if day >= first.isoformat():
                for client, domains in clients.items():
                    for domain, count in domains.items():
                        yield client, None, domain, count

    def summary(self, period: str, only: str | None) -> dict[str, Any]:
        """Return the totals of a period, optionally for one client."""
        self._purge()
        countries: Counter[str] = Counter()
        clients: Counter[str] = Counter()
        blocked: Counter[str] = Counter()
        for client, country, domain, count in self._rows(period):
            clients[client] += count
            if only is not None and client != only:
                continue
            if country is None:
                blocked[domain] += count
            else:
                countries[country] += count
        live = [
            {
                "time": time.timestamp(),
                "client": client,
                "domain": domain,
                "country": country,
            }
            for time, client, domain, country in self.recent
            if only is None or client == only
        ]
        return {
            "ready": self.complete,
            "error": self.error,
            "since": min((*self.days, *self.blocked), default=None),
            "countries": dict(countries),
            "clients": clients.most_common(),
            "blocked_total": blocked.total(),
            "blocked": blocked.most_common(12),
            "live": live[-40:][::-1],
        }

    def details(self, period: str, only: str | None, wanted: str) -> dict[str, Any]:
        """Return the domains and clients behind one country."""
        domains: Counter[str] = Counter()
        clients: Counter[str] = Counter()
        for client, country, domain, count in self._rows(period):
            if country == wanted and (only is None or client == only):
                domains[domain] += count
                clients[client] += count
        return {
            "total": domains.total(),
            "domains": domains.most_common(15),
            "clients": clients.most_common(10),
        }
