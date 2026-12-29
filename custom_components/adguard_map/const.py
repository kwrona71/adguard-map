"""Constants for AdGuard Map."""

from datetime import timedelta
import logging

DOMAIN = "adguard_map"
LOGGER = logging.getLogger(__package__)

PANEL_URL = "adguard-map"
STATIC_URL = "/adguard_map_static"

POLL_INTERVAL = timedelta(seconds=15)
PAGE_SIZE = 500
# Upper bound for one catch-up after downtime: 200 pages of 500 queries.
MAX_PAGES = 200

RETENTION_DAYS = 30
SAVE_DELAY = 300
STORAGE_VERSION = 1

GEOIP_URL = "https://download.db-ip.com/free/dbip-country-lite-{month}.csv.gz"
GEOIP_MAX_BYTES = 30 * 1024 * 1024
GEOIP_MAX_AGE = timedelta(days=35)
GEOIP_CHECK_INTERVAL = timedelta(hours=24)

UNKNOWN_COUNTRY = "??"
PERIOD_DAYS = {"today": 1, "week": 7, "month": 30}
PERIODS = ["hour", *PERIOD_DAYS]
