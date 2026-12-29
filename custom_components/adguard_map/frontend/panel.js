// AdGuard Map panel. Plain web component, no build step.
// Names of domains and devices come from the network: only ever use textContent.

const BASE = new URL(".", import.meta.url);
const SVG = "http://www.w3.org/2000/svg";
const REFRESH_MS = 10000;

const TEXT = {
  pl: {
    title: "Mapa danych", hour: "Ostatnia godzina", today: "Dziś", week: "7 dni", month: "30 dni",
    all: "Wszystkie urządzenia", world: "Świat", europe: "Europa", queries: "Połączenia", countries: "Kraje",
    blocked: "Zablokowane", top: "Dokąd trafia najwięcej", live: "Na żywo", blockedTop: "Najczęściej blokowane",
    domains: "Domeny", devices: "Urządzenia", unknown: "Nieznany kraj", none: "Brak danych w tym okresie",
    loading: "Wczytuję historię z AdGuarda. Pierwszy raz może to potrwać kilka minut.",
    adguard_not_loaded: "Integracja AdGuard Home nie działa. Sprawdź ją w ustawieniach.",
    adguard_error: "Nie mogę odczytać dziennika AdGuarda. Próbuję ponownie.",
    failed: "Nie udało się pobrać danych. Próbuję ponownie.",
    note: "Liczba zapytań DNS, a nie ilość danych. Kraj to położenie serwera, przy dużych sieciach (np. Cloudflare) przybliżone.",
    since: "Dane od", close: "Zamknij", blockedTag: "zablokowane", fewer: "mniej", more: "więcej",
  },
  en: {
    title: "Data map", hour: "Last hour", today: "Today", week: "7 days", month: "30 days",
    all: "All devices", world: "World", europe: "Europe", queries: "Connections", countries: "Countries",
    blocked: "Blocked", top: "Top destinations", live: "Live", blockedTop: "Most blocked",
    domains: "Domains", devices: "Devices", unknown: "Unknown country", none: "No data in this period",
    loading: "Reading the history from AdGuard. The first time can take a few minutes.",
    adguard_not_loaded: "The AdGuard Home integration is not running. Check it in the settings.",
    adguard_error: "Cannot read the AdGuard query log. Trying again.",
    failed: "Could not get the data. Trying again.",
    note: "Number of DNS queries, not the amount of data. The country is where the server is, approximate for large networks such as Cloudflare.",
    since: "Data since", close: "Close", blockedTag: "blocked", fewer: "fewer", more: "more",
  },
};

// ISO 3166 numeric (used by the map) to alpha-2 (used by the GeoIP database)
const ISO = Object.fromEntries(
  ("004AF008AL010AQ012DZ024AO031AZ032AR036AU040AT044BS050BD051AM056BE064BT068BO070BA072BW076BR084BZ090SB096BN100BG104MM108BI" +
   "112BY116KH120CM124CA140CF144LK148TD152CL156CN158TW170CO178CG180CD188CR191HR192CU196CY203CZ204BJ208DK214DO218EC222SV226GQ" +
   "231ET232ER233EE238FK242FJ246FI250FR260TF262DJ266GA268GE270GM275PS276DE288GH300GR304GL320GT324GN328GY332HT340HN348HU352IS" +
   "356IN360ID364IR368IQ372IE376IL380IT384CI388JM392JP398KZ400JO404KE408KP410KR414KW417KG418LA422LB426LS428LV430LR434LY440LT" +
   "442LU450MG454MW458MY466ML478MR484MX496MN498MD499ME504MA508MZ512OM516NA524NP528NL540NC548VU554NZ558NI562NE566NG578NO586PK" +
   "591PA598PG600PY604PE608PH616PL620PT624GW626TL630PR634QA642RO643RU646RW682SA686SN688RS694SL703SK704VN705SI706SO710ZA716ZW" +
   "724ES728SS729SD732EH740SR748SZ752SE756CH760SY762TJ764TH768TG780TT784AE788TN792TR795TM800UG804UA807MK818EG826GB834TZ840US" +
   "854BF858UY860UZ862VE887YE894ZM").match(/\d{3}[A-Z]{2}/g).map((x) => [x.slice(0, 3), x.slice(3)]));

// Places too small for the map outline, as [longitude, latitude]
const SMALL = {
  SG: [103.8, 1.35], HK: [114.2, 22.3], MO: [113.5, 22.2], MT: [14.4, 35.9], LI: [9.5, 47.2], MC: [7.4, 43.7], AD: [1.6, 42.5],
  SM: [12.5, 43.9], VA: [12.5, 41.9], GI: [-5.4, 36.1], IM: [-4.5, 54.2], JE: [-2.1, 49.2], GG: [-2.6, 49.5], BH: [50.5, 26],
  MU: [57.6, -20.2], SC: [55.5, -4.7], MV: [73.2, 3.2], CV: [-23.6, 15.1], KM: [43.3, -11.7], RE: [55.5, -21.1], YT: [45.2, -12.8],
  VG: [-64.6, 18.4], VI: [-64.9, 18.3], KY: [-81.2, 19.3], BM: [-64.8, 32.3], CW: [-69, 12.2], AW: [-70, 12.5], BB: [-59.5, 13.2],
  AG: [-61.8, 17.1], DM: [-61.4, 15.4], GD: [-61.7, 12.1], KN: [-62.7, 17.3], LC: [-61, 13.9], VC: [-61.2, 13.2], AI: [-63, 18.2],
  GP: [-61.5, 16.2], MQ: [-61, 14.6], GF: [-53, 4], GU: [144.8, 13.4], MP: [145.7, 15.2], PF: [-149.4, -17.7], WS: [-172, -13.7],
  TO: [-175.2, -21.2], PW: [134.5, 7.5], FO: [-6.9, 62], AX: [20, 60.2], ST: [6.6, 0.2], XK: [20.9, 42.6],
};

const RAMP = {
  light: ["#cce3fd", "#9dc8f7", "#519ced", "#2370cd", "#0e3d7e"],
  dark: ["#0e3d7e", "#1757ac", "#257de0", "#6aabf1", "#b6d5f8"],
};

// Natural Earth projection
const project = ([lon, lat]) => {
  const l = (lon * Math.PI) / 180, p = (lat * Math.PI) / 180, p2 = p * p, p4 = p2 * p2;
  const x = l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)));
  const y = p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)));
  return [500 + x * 182, 262 - y * 182];
};
const VIEWS = { world: "0 0 1000 470", europe: "425 35 245 117" };

let shapesPromise;
const loadShapes = () => (shapesPromise ??= (async () => {
  const response = await fetch(new URL("countries-110m.json", BASE));
  if (!response.ok) throw new Error(`map ${response.status}`);
  const topo = await response.json();
  const { scale, translate } = topo.transform;
  const arcs = topo.arcs.map((arc) => {
    let x = 0, y = 0;
    return arc.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]);
  });
  const ringOf = (ids) => ids.flatMap((id, i) => {
    const points = id < 0 ? [...arcs[~id]].reverse() : arcs[id];
    return i ? points.slice(1) : points;
  });
  // Russia and Fiji cross the date line: keep their outline in one piece
  const unwrap = (ring) => {
    let shift = 0;
    const points = ring.map(([lon, lat], i) => {
      if (i) { const step = lon - ring[i - 1][0]; if (step > 180) shift -= 360; else if (step < -180) shift += 360; }
      return [lon + shift, lat];
    });
    const extra = Math.min(...points.map((p) => p[0])) < -180.5 ? 360 : 0;
    return points.map(([lon, lat]) => project([lon + extra, lat]));
  };
  return topo.objects.countries.geometries.filter((g) => g.id !== "010" && g.arcs).map((g) => {
    const rings = (g.type === "Polygon" ? [g.arcs] : g.arcs).flat().map(ringOf).map(unwrap);
    let best = 0, center = null;
    for (const ring of rings) {
      let area = 0, cx = 0, cy = 0;
      for (let i = 0; i < ring.length - 1; i++) {
        const [x0, y0] = ring[i], [x1, y1] = ring[i + 1], k = x0 * y1 - x1 * y0;
        area += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k;
      }
      if (Math.abs(area) > best) { best = Math.abs(area); center = [cx / (3 * area), cy / (3 * area)]; }
    }
    const d = rings.map((r) => "M" + r.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("L") + "Z").join("");
    return { code: ISO[g.id] ?? (g.properties?.name === "Kosovo" ? "XK" : null), d, center };
  });
})().catch((error) => { shapesPromise = undefined; throw error; }));

const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key in node) node[key] = value; else node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c != null));
  return node;
};
const svg = (tag, attributes = {}) => {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
};

const CSS = `
:host { display:block; height:100%; overflow:auto; box-sizing:border-box;
  background:var(--primary-background-color,#f9f9f9); color:var(--primary-text-color,#191919);
  font-family:var(--ha-font-family-body,Roboto,system-ui,sans-serif); font-size:14px;
  --card:var(--ha-card-background,var(--card-background-color,#fff)); --muted:var(--secondary-text-color,#666);
  --line:var(--divider-color,#e7e7e7); --land:#e4e4e4; --accent:#257de0; --bad:#dc3c3d; }
:host([dark]) { color-scheme:dark; --land:#383838; --accent:#338ced; }
header { position:sticky; top:0; z-index:3; display:flex; align-items:center; gap:8px; min-height:56px; padding:0 12px;
  background:var(--app-header-background-color,var(--card)); color:var(--app-header-text-color,inherit); border-bottom:1px solid var(--line); }
h1 { font-size:20px; font-weight:400; margin:0; }
main { max-width:1400px; margin:0 auto; padding:12px; display:grid; gap:12px; }
.bar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.seg { display:inline-flex; border:1px solid var(--line); border-radius:8px; overflow:hidden; background:var(--card); }
.seg button { border:0; background:none; color:inherit; font:inherit; padding:8px 12px; min-height:40px; cursor:pointer; }
.seg button[aria-pressed=true] { background:var(--accent); color:#fff; }
select { font:inherit; color:inherit; background:var(--card); border:1px solid var(--line); border-radius:8px; min-height:42px; padding:0 8px; max-width:100%; }
option { background:var(--card); color:var(--primary-text-color,#191919); }
button:focus-visible, select:focus-visible, .row:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
.card { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:14px; min-width:0; }
.card h2 { font-size:15px; font-weight:500; margin:0 0 10px; display:flex; justify-content:space-between; gap:8px; align-items:center; }
.stats { display:grid; grid-template-columns:repeat(3,1fr); gap:12px; }
.stats b { display:block; font-size:26px; font-weight:500; } .stats span, .muted { color:var(--muted); }
.map { position:relative; padding:0; overflow:hidden; } .map svg { display:block; width:100%; height:auto; }
.land { fill:var(--land); stroke:var(--card); stroke-width:.5; vector-effect:non-scaling-stroke; }
.has { cursor:pointer; } .has:hover, .sel { stroke:var(--primary-text-color,#191919); stroke-width:1.5; }
.arc { fill:none; stroke:var(--accent); opacity:.55; vector-effect:non-scaling-stroke; pointer-events:none; }
.pulse { fill:var(--accent); stroke:var(--card); stroke-width:.6; pointer-events:none; } .home { fill:var(--primary-text-color,#191919); stroke:var(--card); }
.tip { position:absolute; pointer-events:none; background:var(--primary-text-color,#191919); color:var(--primary-background-color,#fff); padding:6px 10px; border-radius:6px; white-space:nowrap; font-size:13px; }
.legend { display:flex; flex-wrap:wrap; align-items:center; gap:4px 6px; padding:0 14px 12px; color:var(--muted); font-size:12px; }
.legend i { width:26px; height:10px; border-radius:2px; }
.grid { display:grid; gap:12px; grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr)); align-items:start; }
.list { display:grid; gap:2px; } .scroll { max-height:420px; overflow:auto; }
.row { position:relative; display:flex; justify-content:space-between; gap:10px; padding:7px 8px 9px; border:0; background:none; color:inherit; font:inherit; text-align:left; border-radius:6px; width:100%; box-sizing:border-box; }
button.row { cursor:pointer; } button.row:hover, .row.on { background:color-mix(in srgb,var(--accent) 12%,transparent); }
.row span:first-child { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; } .row span:last-of-type { font-variant-numeric:tabular-nums; flex:none; }
.row i { position:absolute; left:8px; bottom:3px; height:3px; border-radius:2px; background:var(--accent); } .row.bad i { background:var(--bad); }
.feed { display:grid; grid-template-columns:auto 1fr auto; gap:2px 10px; padding:6px 8px; border-bottom:1px solid var(--line); }
.feed > * { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; } .feed small { grid-column:2/4; color:var(--muted); }
.x { border:0; background:none; color:inherit; font:inherit; cursor:pointer; min-width:40px; min-height:32px; text-decoration:underline; }
.msg { border-left:4px solid var(--accent); } [hidden] { display:none !important; }
`;

class AdGuardMapPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._period = "today"; this._client = null; this._view = "world"; this._country = null;
    this._seen = null; this._request = 0;
  }

  set hass(hass) {
    this._hass = hass;
    this.toggleAttribute("dark", !!hass.themes?.darkMode);
    if (this._menu) this._menu.hass = hass;
    if (this._dark !== undefined && this._dark !== !!hass.themes?.darkMode) this._drawMap();
    this._dark = !!hass.themes?.darkMode;
  }
  set narrow(value) { this._narrow = value; if (this._menu) this._menu.narrow = value; }
  set panel(_value) {}
  set route(_value) {}

  connectedCallback() {
    if (!this._built) this._build();
    this._timer = setInterval(() => { if (!document.hidden) this._refresh(); }, REFRESH_MS);
    this._visible = () => { if (!document.hidden) this._refresh(); };
    document.addEventListener("visibilitychange", this._visible);
    this._refresh();
  }
  disconnectedCallback() {
    clearInterval(this._timer);
    document.removeEventListener("visibilitychange", this._visible);
  }

  _name(code) {
    if (!code || code === "??") return this._t.unknown;
    try { return this._names.of(code) ?? code; } catch { return code; }
  }
  _num(value) { return this._format.format(value); }

  _segment(options, current, pick) {
    const box = el("div", { className: "seg", role: "group" });
    for (const [key, label] of options) {
      const button = el("button", { type: "button", textContent: label });
      button.setAttribute("aria-pressed", key === current);
      button.onclick = () => {
        for (const other of box.children) other.setAttribute("aria-pressed", other === button);
        pick(key);
      };
      box.append(button);
    }
    return box;
  }

  _build() {
    this._built = true;
    const language = this._hass?.locale?.language ?? this._hass?.language ?? "en";
    this._t = TEXT[language.slice(0, 2)] ?? TEXT.en;
    this._names = new Intl.DisplayNames([language], { type: "region" });
    this._format = new Intl.NumberFormat(language);
    this._clock = new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const t = this._t;
    this._menu = document.createElement("ha-menu-button");
    this._menu.hass = this._hass; this._menu.narrow = this._narrow;

    this._select = el("select", { ariaLabel: t.devices });
    this._select.onchange = () => { this._client = this._select.value || null; this._seen = null; this._refresh(); };
    this._message = el("div", { className: "card msg", hidden: true, role: "status" });
    const stat = (label) => { const b = el("b", { textContent: "–" }); return [el("div", { className: "card" }, b, el("span", { textContent: label })), b]; };
    const [s1, total] = stat(t.queries), [s2, places] = stat(t.countries), [s3, blocked] = stat(t.blocked);
    this._stats = { total, places, blocked };

    this._svg = svg("svg", { viewBox: VIEWS.world, role: "img", "aria-label": t.title });
    this._tip = el("div", { className: "tip", hidden: true });
    this._legend = el("div", { className: "legend" });
    this._mapBox = el("div", { className: "card map" }, this._svg, this._tip, this._legend);

    const list = (title, scroll) => { const body = el("div", { className: scroll ? "list scroll" : "list" }); return [el("section", { className: "card" }, el("h2", { textContent: title }), body), body]; };
    const [topCard, top] = list(t.top, true), [liveCard, live] = list(t.live, true), [blockedCard, blockedList] = list(t.blockedTop, true);
    this._lists = { top, live, blocked: blockedList };
    this._detail = el("section", { className: "card", hidden: true });
    this._foot = el("p", { className: "muted" });

    this.shadowRoot.append(
      el("style", { textContent: CSS }),
      el("header", {}, this._menu, el("h1", { textContent: t.title })),
      el("main", {},
        el("div", { className: "bar" },
          this._segment(["hour", "today", "week", "month"].map((k) => [k, t[k]]), this._period, (k) => { this._period = k; this._refresh(); }),
          this._select,
          this._segment([["world", t.world], ["europe", t.europe]], this._view, (k) => { this._view = k; this._svg.setAttribute("viewBox", VIEWS[k]); this._drawMap(); })),
        this._message,
        el("div", { className: "stats" }, s1, s2, s3),
        this._mapBox,
        el("div", { className: "grid" }, this._detail, topCard, liveCard, blockedCard),
        this._foot));
    loadShapes().then((shapes) => { this._shapes = shapes; this._drawMap(); })
      .catch((error) => { console.error("adguard-map", error); this._say(t.failed); });
  }

  _say(text) { this._message.textContent = text ?? ""; this._message.hidden = !text; }

  async _refresh() {
    if (!this._hass) return;
    const request = ++this._request;
    const query = { period: this._period, client: this._client };
    try {
      const [data, detail] = await Promise.all([
        this._hass.callWS({ type: "adguard_map/summary", ...query }),
        this._country ? this._hass.callWS({ type: "adguard_map/details", country: this._country, ...query }) : null,
      ]);
      if (request !== this._request) return; // A newer choice is on its way
      this._data = data;
      this._say(data.error ? this._t[data.error] : data.ready ? null : this._t.loading);
      this._draw(detail);
    } catch (error) {
      if (request !== this._request) return;
      console.error("adguard-map", error);
      this._say(this._t.failed);
    }
  }

  _rows(box, rows, { pick, bad } = {}) {
    const max = Math.max(1, ...rows.map((r) => r[1]));
    box.replaceChildren(...(rows.length ? rows.map(([key, count, label]) => {
      const row = el(pick ? "button" : "div", { className: `row${bad ? " bad" : ""}${pick && key === this._country ? " on" : ""}`, title: label ?? key },
        el("span", { textContent: label ?? key }), el("span", { textContent: this._num(count) }), el("i"));
      row.lastChild.style.width = `calc((100% - 16px) * ${count / max})`;
      if (pick) row.onclick = () => pick(key);
      return row;
    }) : [el("div", { className: "muted", textContent: this._t.none })]));
  }

  _draw(detail) {
    const { countries, clients, live } = this._data;
    const sorted = Object.entries(countries).sort((a, b) => b[1] - a[1]);
    this._stats.total.textContent = this._num(sorted.reduce((sum, c) => sum + c[1], 0));
    this._stats.places.textContent = this._num(sorted.filter(([c]) => c !== "??").length);
    this._stats.blocked.textContent = this._num(this._data.blocked_total);

    const names = clients.map((c) => c[0]);
    if (this._client && !names.includes(this._client)) names.push(this._client);
    const signature = names.join("\n");
    if (signature !== this._clientNames) {
      this._clientNames = signature;
      this._select.replaceChildren(el("option", { value: "", textContent: this._t.all }),
        ...names.map((name) => el("option", { value: name, textContent: name })));
      this._select.value = this._client ?? "";
    }

    this._rows(this._lists.top, sorted.map(([code, n]) => [code, n, this._name(code)]), { pick: (code) => this._pick(code) });
    this._rows(this._lists.blocked, this._data.blocked, { bad: true });
    this._lists.live.replaceChildren(...(live.length ? live.map((e) => el("div", { className: "feed" },
      el("span", { className: "muted", textContent: this._clock.format(e.time * 1000) }),
      el("span", { textContent: e.domain, title: e.domain }),
      el("span", { textContent: e.country ? this._name(e.country) : `⛔ ${this._t.blockedTag}` }),
      el("small", { textContent: e.client }))) : [el("div", { className: "muted", textContent: this._t.none })]));

    this._drawDetail(detail);
    const since = this._data.since ? `${this._t.since} ${new Date(`${this._data.since}T12:00`).toLocaleDateString(this._names.resolvedOptions().locale)}. ` : "";
    this._foot.replaceChildren(since + this._t.note + " ", el("a", { href: "https://db-ip.com", target: "_blank", rel: "noreferrer", textContent: "IP Geolocation by DB-IP" }));
    this._drawMap();
    this._pulse(live);
  }

  _pick(code) {
    this._country = code === this._country ? null : code;
    this._refresh();
  }

  _drawDetail(detail) {
    this._detail.hidden = !detail || !this._country;
    if (this._detail.hidden) return;
    const close = el("button", { className: "x", type: "button", textContent: this._t.close });
    close.onclick = () => this._pick(this._country);
    const domains = el("div", { className: "list" }), devices = el("div", { className: "list" });
    this._rows(domains, detail.domains); this._rows(devices, detail.clients);
    this._detail.replaceChildren(
      el("h2", {}, el("span", { textContent: `${this._name(this._country)} · ${this._num(detail.total)}` }), close),
      el("p", { className: "muted", textContent: this._t.domains }), domains,
      el("p", { className: "muted", textContent: this._t.devices }), devices);
  }

  _place(code) {
    return this._shapes?.find((s) => s.code === code)?.center ?? (SMALL[code] ? project(SMALL[code]) : null);
  }
  _home() {
    const { longitude, latitude } = this._hass.config ?? {};
    return longitude || latitude ? project([longitude, latitude]) : null;
  }
  _path(to) {
    const [x0, y0] = this._home(), [x1, y1] = to;
    const lift = Math.min(90, Math.hypot(x1 - x0, y1 - y0) * 0.28);
    return `M${x0},${y0}Q${(x0 + x1) / 2},${(y0 + y1) / 2 - lift} ${x1},${y1}`;
  }

  _drawMap() {
    if (!this._shapes || !this._data) return;
    const { countries } = this._data;
    const known = Object.entries(countries).filter(([c]) => c !== "??").sort((a, b) => b[1] - a[1]);
    const ramp = RAMP[this.hasAttribute("dark") ? "dark" : "light"];
    const max = known[0]?.[1] ?? 1;
    // Counts differ by orders of magnitude, so the steps are logarithmic.
    const limits = ramp.map((_, i) => Math.ceil(max ** (i / ramp.length)));
    const color = (n) => ramp[limits.findLastIndex((limit) => n >= limit)] ?? ramp[0];
    const total = known.reduce((sum, c) => sum + c[1], 0);
    const size = this._view === "europe" ? 0.3 : 1;

    const mark = (node, code) => {
      const count = countries[code];
      if (!count) return node;
      node.style.fill = color(count);
      node.classList.add("has");
      node.classList.toggle("sel", code === this._country);
      node.onclick = () => this._pick(code);
      node.onpointermove = (event) => {
        const box = this._mapBox.getBoundingClientRect();
        this._tip.textContent = `${this._name(code)}: ${this._num(count)} (${Math.round((count / total) * 100)}%)`;
        this._tip.hidden = false;
        const left = Math.min(event.clientX - box.left + 12, box.width - this._tip.offsetWidth - 6);
        this._tip.style.left = `${Math.max(6, left)}px`;
        this._tip.style.top = `${Math.max(4, event.clientY - box.top - 38)}px`;
      };
      node.onpointerleave = () => { this._tip.hidden = true; };
      return node;
    };
    const nodes = this._shapes.map((s) => mark(svg("path", { d: s.d, class: "land" }), s.code));
    const drawn = new Set(this._shapes.map((s) => s.code));
    const home = this._home();
    if (home) {
      for (const [code, count] of known.slice(0, 15)) {
        const to = this._place(code);
        if (to) nodes.push(svg("path", { d: this._path(to), class: "arc", "stroke-width": (1 + 3 * (Math.log(count + 1) / Math.log(max + 1))).toFixed(1) }));
      }
    }
    for (const [code] of known) {
      if (drawn.has(code) || !SMALL[code]) continue;
      const [cx, cy] = project(SMALL[code]);
      nodes.push(mark(svg("circle", { cx, cy, r: 4 * size, class: "land" }), code));
    }
    if (home) nodes.push(svg("circle", { cx: home[0], cy: home[1], r: 3.5 * size, class: "home", "stroke-width": size }));
    this._layer = svg("g");
    this._svg.replaceChildren(...nodes, this._layer);

    this._legend.replaceChildren(el("span", { textContent: this._t.fewer }), ...ramp.map((c, i) => {
      const step = el("i", { title: `≥ ${this._num(limits[i])}` });
      step.style.background = c;
      return step;
    }), el("span", { textContent: `${this._t.more} (${this._num(max)})` }));
  }

  // A dot travels to the country of every query that is new since the last refresh
  _pulse(live) {
    const newest = live[0]?.time ?? 0, before = this._seen;
    this._seen = Math.max(newest, before ?? 0);
    if (before === null || !this._layer || !this._home() || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    live.filter((e) => e.country && e.time > before).slice(0, 14).reverse().forEach((e, i) => {
      const to = this._place(e.country);
      if (!to) return;
      setTimeout(() => {
        if (!this.isConnected) return;
        const dot = svg("circle", { r: this._view === "europe" ? 1 : 3, class: "pulse" });
        const motion = svg("animateMotion", { dur: "1.5s", path: this._path(to), begin: "indefinite", fill: "freeze" });
        dot.append(motion);
        this._layer.append(dot);
        motion.beginElement();
        setTimeout(() => dot.remove(), 1700);
      }, i * 550);
    });
  }
}

customElements.define("adguard-map-panel", AdGuardMapPanel);
