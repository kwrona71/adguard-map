"""Config flow for AdGuard Map."""

from typing import Any

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import DOMAIN


class AdGuardMapConfigFlow(ConfigFlow, domain=DOMAIN):
    """There is nothing to configure, the AdGuard Home integration is reused."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for confirmation."""
        if not self.hass.config_entries.async_entries("adguard"):
            return self.async_abort(reason="adguard_missing")
        if user_input is None:
            return self.async_show_form(step_id="user")
        return self.async_create_entry(title="AdGuard Map", data={})

    async def async_step_import(self, _data: dict[str, Any]) -> ConfigFlowResult:
        """Set up from `adguard_map:` in configuration.yaml."""
        return await self.async_step_user({})
