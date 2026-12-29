"""AdGuard Map: see which countries your network talks to."""

from pathlib import Path
from typing import Any

import voluptuous as vol

from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import SOURCE_IMPORT, ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType
from homeassistant.loader import async_get_integration

from .const import DOMAIN, PANEL_URL, PERIODS, STATIC_URL
from .tracker import Tracker

CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register what lives as long as Home Assistant runs."""
    websocket_api.async_register_command(hass, ws_summary)
    websocket_api.async_register_command(hass, ws_details)
    await hass.http.async_register_static_paths(
        [StaticPathConfig(STATIC_URL, str(Path(__file__).parent / "frontend"), True)]
    )
    if DOMAIN in config and not hass.config_entries.async_entries(DOMAIN):
        hass.async_create_task(
            hass.config_entries.flow.async_init(
                DOMAIN, context={"source": SOURCE_IMPORT}, data={}
            )
        )
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Start the tracker and add the panel to the sidebar."""
    tracker = Tracker(hass)
    await tracker.async_start()
    entry.runtime_data = tracker

    integration = await async_get_integration(hass, DOMAIN)
    polish = hass.config.language.startswith("pl")
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL,
        webcomponent_name="adguard-map-panel",
        sidebar_title="Mapa danych" if polish else "Data map",
        sidebar_icon="mdi:earth",
        module_url=f"{STATIC_URL}/panel.js?v={integration.version}",
        # The panel shows which sites everyone at home visits.
        require_admin=True,
    )
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Remove the panel and stop the tracker."""
    frontend.async_remove_panel(hass, PANEL_URL)
    await entry.runtime_data.async_stop()
    return True


def _tracker(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> Tracker | None:
    for entry in hass.config_entries.async_loaded_entries(DOMAIN):
        return entry.runtime_data
    connection.send_error(
        msg["id"], websocket_api.ERR_NOT_FOUND, "AdGuard Map is not loaded"
    )
    return None


@websocket_api.websocket_command(
    {
        vol.Required("type"): "adguard_map/summary",
        vol.Required("period"): vol.In(PERIODS),
        vol.Optional("client"): vol.Any(str, None),
    }
)
@websocket_api.require_admin
@callback
def ws_summary(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Send the totals of a period."""
    if tracker := _tracker(hass, connection, msg):
        connection.send_result(
            msg["id"], tracker.summary(msg["period"], msg.get("client"))
        )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "adguard_map/details",
        vol.Required("period"): vol.In(PERIODS),
        vol.Required("country"): str,
        vol.Optional("client"): vol.Any(str, None),
    }
)
@websocket_api.require_admin
@callback
def ws_details(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Send what is behind one country."""
    if tracker := _tracker(hass, connection, msg):
        connection.send_result(
            msg["id"],
            tracker.details(msg["period"], msg.get("client"), msg["country"]),
        )
