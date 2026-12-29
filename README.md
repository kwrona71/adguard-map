# AdGuard Map

A world map in Home Assistant that shows which countries the devices in your
network talk to, live, based on the query log of AdGuard Home.

![AdGuard Map on a Home Assistant dashboard: a world map with lines from home, and the lists below it](images/screenshot.png)

*Numbers, domains and device names are blurred in this screenshot.*

- Countries colored by the number of connections, with lines from your home
- Click a country to see the domains and devices behind it
- Filter by device and period: last hour, today, 7 days or 30 days
- Live feed, and the domains AdGuard blocks most
- English and Polish

## Install

1. In the Home Assistant Marketplace (or HACS) add this repository as a custom
   repository of the type *Integration*, and install **AdGuard Map**.
   Or copy `custom_components/adguard_map` to your `custom_components` folder.
2. Restart Home Assistant.
3. Go to **Settings > Devices & services > Add integration** and pick
   **AdGuard Map**.
4. Reload the page, and add the card **AdGuard Map** to a dashboard. It looks
   best in a view of the type *Panel (single card)*:

   ```yaml
   type: custom:adguard-map-card
   ```

You need the official **AdGuard Home** integration, and the query log has to be
on in AdGuard Home. AdGuard Map uses that connection, so there is no password to
enter. Only administrators get to see the data, because it shows which sites
everyone at home visits.

## Privacy

Countries are looked up on your own server. Home Assistant downloads the free
[DB-IP Lite](https://db-ip.com/db/download/ip-to-country-lite) database once a
month (about 5 MB). Your queries and addresses are not sent anywhere.

## Good to know

- The map counts DNS queries, not the amount of data. Devices that use another
  DNS server, or connect to an IP address directly, are not visible.
- The country is where the server is. For large networks, like Cloudflare, that
  is an approximation. It does not say who owns the server.
- Blocked queries never get a real address, so they are listed without a country.
- It uses the internals of the AdGuard Home integration, so a Home Assistant
  update can break it.

## Credits

[IP Geolocation by DB-IP](https://db-ip.com), CC BY 4.0. Map shapes from
[Natural Earth](https://www.naturalearthdata.com), packaged by
[world-atlas](https://github.com/topojson/world-atlas) (ISC).
