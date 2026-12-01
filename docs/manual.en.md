# FlowCharting React: manual

[Español](manual.es.md) · [README](../README.md) · [CHANGELOG](../CHANGELOG.md)

## Installation (unsigned plugin)

1. Unzip `flowcharting-react-panel-<version>.zip` into the Grafana plugins directory (default `/var/lib/grafana/plugins/`, or the one set in `paths.plugins` in `grafana.ini`). You should end up with `.../plugins/flowcharting-react-panel/plugin.json`. When upgrading, replace the whole folder.
2. Allow loading the unsigned plugin in `grafana.ini`:

   ```ini
   [plugins]
   allow_loading_unsigned_plugins = flowcharting-react-panel
   ```

   In Docker: `GF_PLUGINS_ALLOW_LOADING_UNSIGNED_PLUGINS=flowcharting-react-panel`. If the list already contains other plugins, separate them with commas.
3. Restart Grafana (any change to `plugin.json` or `grafana.ini` requires a restart). After upgrading, reload the browser without cache (Ctrl+F5).

Requirements: Grafana 13.x.

The "Version history" and "Changelog" tabs of the plugin page only appear for plugins published on grafana.com; the history is in the [CHANGELOG](../CHANGELOG.md).

## Quick start (Zabbix)

1. Create a **FlowCharting React** panel and add the Zabbix queries (one or more series per host; the panel uses the `host` label of each series).
2. Draw the diagram: **Flowchart → Edit Draw** opens draw.io; save and come back. Give each shape the host name as its text (or id).
3. Click **Generate rules from hosts** (below the rules): it creates a status rule for every host that matches a shape, with the Host field already set. If the shapes do not carry the host name, click a shape in the diagram and use **Create rule for this shape**.
4. Adjust the thresholds and colors of each rule. The line under the rule name shows how many shapes it applies to and its current level; 0 shapes means the shape pattern matches nothing.
5. To start from scratch use the arrow of **Add Rule**: templates *Status* (fill color by thresholds), *Value* (the shape text shows the value) and *Flow* (animated flow on an edge).

Zoom and view: +, − and reset buttons in the top-right corner of the diagram (on hover), besides Ctrl+wheel, SPACE + drag and Esc.

To try it without Zabbix: `docker compose up` in the source folder (after `npm run build`) starts Grafana with the sample dashboard of `provisioning/` (TestData data).

### Content Security Policy

If `content_security_policy = true` is enabled, Grafana's default template already includes `'unsafe-eval'` in `script-src`. If you have hardened it, the panel needs:

- `script-src` with `'self'` (it loads the plugin's own `libs/drawio/js/viewer.min.js`) and `'unsafe-eval'` (the expressions in event/animation values, as in 0.9.0).
- `connect-src` to the URLs used in "Download source".
- `img-src` to the URLs of images in the diagram or in "Bg Image".

## Differences from FlowCharting 0.9.0

Kept features: draw.io XML (compressed or not) and CSV diagrams, source download from a URL, dashboard variables in the diagram and in rules, rules with number/string/date thresholds, gradient, colors, texts, links, tooltips with graph, state icons, events/animations (shape, rotation, blink, visibility, size, opacity, arrows, animated flow, etc.), value and range mappings, shape selection by clicking in the diagram, editing in draw.io, inspector and ID renaming, anonymize, zoom with Ctrl+wheel / double click / Esc, shared crosshair (graph hover).

Changes:

- **draw.io editor**: JSON embed protocol. Default URL: `https://embed.diagrams.net`. Current draw.io format (uncompressed `<mxfile>`) supported.
- **Per-panel timers**: in 0.9.0 they were global; two panels with the same shape IDs cancelled each other's animations.
- **Tables**: statistics computed per column (in 0.9.0 `count` accumulated previous columns).
- **Queries with several series in a single frame** (one time column and several numeric ones, "wide" format): besides a table, each numeric column is exposed as a series with its name, so it can be used in "Series" rules.
- **Suggestion lists** (metrics, tables, columns, shapes): an arrow button next to the field shows all received values even when the field holds a regular expression such as `.*`. Under "Metrics type" the panel shows how many series and tables it receives.
- **"Apply to metrics" with live filter**: typing in the field shows below it a scrollable list (mouse wheel or arrows, Page Up / Page Down, Enter to pick, Esc to close) of the matching series. Plain text: series whose name or labels (host) contain it. Regular expression `/.../` (with or without flags such as `i`): exactly the series the rule will apply to; while the closing `/` is missing, the list shows what the text typed so far finds. Text with regex characters but no slashes (`CPU.*`): the rule compares it with the whole name, as in 0.9.0. Series the rule applies to come first, marked with ✓, and a line shows how many there are; an invalid expression is reported in red. The text is saved on Enter or when leaving the field; the rule semantics do not change.
- **Default colors** (Flowchart → Display → "Default colors"): the 0.9.0 viewer paints text and lines without an explicit color in black and gives edge labels a white background (like draw.io light). With "Grafana theme" (default) or "Dark", those elements are painted as in draw.io dark: white text and lines, label background in the panel color (or the dashboard color if the panel is transparent, or "Bg Color" if set). "Light" reproduces the 0.9.0 colors. The `default` and `light-dark(light, dark)` colors written by recent draw.io are also understood.
- **Background image** (Flowchart → Display → "Bg Image"): a URL or a file uploaded with "Upload" (embedded as base64 in the dashboard JSON; keep it small, a warning appears above 512 KB). "Image fit": Cover (fills and crops), Contain (whole image), Stretch or Tile. "Image opacity" from 0 to 100 only affects the image, not the shapes. The URL accepts dashboard variables and must be reachable from the viewer's browser (and allowed in `img-src` if CSP is enabled). "Bg Color" is painted over the image: leave it empty to see the image. Not available in 0.9.0.
- **Editing in the panel** (Flowchart → "Edit in panel", only XML diagrams stored in the panel): move and resize shapes, move edge points and edit texts with a double click (click outside to finish), with undo/redo (Ctrl+Z / Ctrl+Y or the buttons of the bar). While editing, rules are paused and the original diagram is shown. "Save" writes into the XML only the changed positions, sizes and texts (never the colors or texts applied by the rules) and keeps the format of the source (`<mxfile>`, compressed or not); "Discard" leaves it as it was. Texts containing variables (`$...`) cannot be edited in the panel, so the variable is not lost. Creating, deleting, connecting shapes and changing styles is still done in draw.io. Not available in 0.9.0 (there, with "Lock" off, shapes could be moved but nothing was saved).
- **Map background** (Flowchart → "Map background"): shows a map behind the diagram and places every shape at the coordinates of its host. The host name of each shape is read, depending on "Host of a shape", from its text, its id, a property of the shape (draw.io: Edit → Edit Data, `host` by default) or the **name of the rule** applied to it; with the last two the text of the shape is free and can be changed without losing the location; edges between those shapes, rules and animations work as usual. When the map is moved or zoomed (wheel, also over the shapes) the shapes follow their hosts and keep their size. Providers: OpenStreetMap, Google Maps (*Map Tiles API* key) or your own XYZ tiles. Coordinates come from a query of the panel with one row per host and host, latitude and longitude columns (detected by name: `host`/`name`, `lat`/`latitude`/`location_lat`, `lon`/`lng`/`longitude`/`location_lon`; text values and decimal commas are accepted). The initial view fits all the hosts, or a fixed center and zoom ("Use current view" copies the current view). Below, the editor shows how many hosts were placed and which ones have no shape. With "Edit in panel" host shapes can be moved (e.g. several hosts in the same city): their offset from the host is saved and kept when the map moves ("Reset positions" removes it); size and text are saved in the diagram as usual. Edges that end over a shape in draw.io without being connected are connected to it while the map is on, and edges between hosts are drawn straight (without their bends), so that they follow the shapes. Not available in 0.9.0.
- **View zoom and pan**: in the panel editor and in "view panel" the wheel zooms without Ctrl (in the dashboard it is still Ctrl/Alt+wheel, so the page scroll is not blocked). While SPACE is held and the pointer is over the diagram, dragging with the mouse pans the view (like Photoshop); shapes are not selected or moved meanwhile. Esc resets the view. Not applied when the map background is on (the map has its own zoom and pan). Not available in 0.9.0.
- **Change color with an event**: in Event/Animation Mappings, the actions "Shape : Change fill color", "Shape : Change border/line color" and "Label : Change font color" change the fill, border (or line of an edge) or text color of the shape when the metric is at the chosen level ("All": always). When chosen, the Grafana color picker (palette and "Custom") appears next to the value, which also accepts a typed color (`#rrggbb`, `rgba(...)`) or a variable such as `${_color}`. They share the color state of the color mappings: the original color comes back when the level is left and, if a shape receives several colors, the highest level wins. Not available in 0.9.0.
- **Flow both ways**: event "Arrow : Animate flow both ways (double line)": the edge is drawn as two parallel lines with the flow animated in opposite directions (two-way communication). Not available in 0.9.0.
- **Tooltip graph**: uses the whole width of the tooltip, with a fixed height and a thin line; the host of the series (`host` label) and the name of the series (or column) are shown under the label when the label is different.
- **Metrics per host in rules**: if the name of a rule is the name of a host (`host` label of the series, like Zabbix ones), the "Apply to metrics" list shows only the series of that host; "Show all hosts" shows them all. The list does not change which series the rule applies to; for that there is the **Host** field of the rule (list of the received hosts): the rule only uses the series of that host even if other hosts have series with the same name, so the tooltip, value and color are only those of that host. Below, the editor shows how many series the rule uses and from which hosts. With the map in "Rule name" mode, if the rule has a Host, that host gives the location.
- **Several metrics per rule** ("Add metric" button of the rule): every metric has its own complete settings, as a single-metric rule: type (series or table), "Apply to metrics", Host, table and column, aggregation, value type, unit, decimals, date format, thresholds and colors (invert, gradient, state icon), tooltip with its label and graph, and value or range mappings. The mappings of the rule (Color/Tooltip, Label/Text, Link and Event/Animation) select the shapes and are shared; with more than one metric each mapping has a "Metric" selector: "All metrics" (default) or one metric, and its "When" uses the levels of that metric. Each metric is evaluated on the shapes of the rule as if it were a separate rule, in order, and on every shape the highest level (worst state) wins, as with several rules on the same shape; the tooltip shows one line (and graph) per metric that enables it. Each metric can be disabled (eye), duplicated, moved and removed; when a metric is removed its mappings change to "All metrics". The rule header shows the result of the metric with the highest level and each metric shows its own. With a single metric the editor is the usual one. In the JSON metric 1 stays at the root of the rule (0.9.0 format) and the others are in `metrics`; an older version of the plugin ignores the additional metrics. Not available in 0.9.0.
- **Rules of a shape** (panel editor): clicking a shape in the diagram makes the "Rules" editor open the rules that apply to it, close the others, scroll to the mapping that matches the shape (highlighted with a blue border), and a line shows the shape and its rules ("Shape [srv1]: rules 1 (CPU)"; "no rule applies to it" when none does, and then nothing is closed). Clicking the same shape again reopens its rule. It does not act during "Edit in panel" (clicks select and move shapes) or with the "Select the object in the graph" button. If the "Mapping" category of the Grafana options is collapsed, expand it. Not available in 0.9.0.
- **Language** (ES / EN / FR / PT buttons at the top of the "Flowchart" category of the options): translates into Spanish, English, French or Portuguese (Portugal) the editors of the plugin, the option lists, the notices and the messages of the panel. The choice is saved in the browser (not in the dashboard, so each user sees their own language); when nothing was chosen, the language of the Grafana user is used when it is one of those four, otherwise English. The titles of the Grafana categories ("Flowchart", "Mapping", "Inspect") may not change until the editor is opened again or the page is reloaded. Error messages already shown are translated the next time they are produced. Nothing that is saved changes. Not available in 0.9.0.
- **Collapsible mapping sections**: in each rule, the Color/Tooltip, Label/Text, Link and Event/Animation sections are collapsed, with the number of mappings in brackets; a click on the title opens or closes them. The "Add" button is in the header and opens the section when adding. The (i) icon shows a short explanation of the section on hover. Clicking a shape in the diagram opens the sections with mappings that apply to it. Each mapping can be duplicated with the copy button of its row: the copy appears just below, with the same shape, metric, state and action. Hovering a rule marks all its objects; hovering a mapping marks only the objects of that mapping (honouring the "Regular expression" switch). Fields whose text does not fit (shape id, URL, value, drop-down lists) show the whole text when the pointer rests on them.
- **Series names**: besides the list showing the host of each series (data source labels), the panel supports the standard "Display name" option (and overrides). With Zabbix, `${__field.labels.host}: ${__field.labels.item}` gives distinct names per host (`HOST02: CPU Usage for all process`), which are the names used in "Apply to metrics".
- **Creating rules** (1.9.0): templates in the arrow of "Add Rule" (Status, Value, Flow), "Create rule for this shape" after clicking a shape, and "Generate rules from hosts" (one status rule for every received host whose name matches the text or id of a shape and that has no rule yet). Under the name of each rule the editor shows how many shapes it applies to and its current level (yellow when none matches). Not available in 0.9.0.
- **View toolbar** (1.9.0): +, − and reset zoom buttons in the corner of the diagram on hover; hidden with the map background and during "Edit in panel". Not available in 0.9.0.
- **Import a FlowCharting 0.9.0 panel** (1.9.0): Flowchart → "Import from FlowCharting 0.9.0": paste the JSON of the old panel (the whole panel object of the dashboard or only its options) and click Import; after confirming it replaces the rules and the diagram of this panel. The JSON is only read as data. The plugin still does not load the original panels automatically.
- **Options that were not saved** in 0.9.0 and now are: "Tooltip" disabled, hidden rule (crossed-out eye).
- **Inspector**: ID renaming is applied to the stored XML, not to the displayed model (0.9.0 also saved the colors applied by the rules).
- **Sanitize HTML** (string type) is kept but has no effect, as in 0.9.0: draw.io already sanitizes HTML labels.
- **Dates** (Date type): formatted with the dashboard time zone (0.9.0 always used the browser's). With the default zone ("Browser") the result is the same.
- **Tables**: "Last (not null)" / "First (not null)" return a value (in 0.9.0 they were always null for tables).
- **Width and height events** on the same shape are applied together (in 0.9.0 the second one cancelled the first).
- **Event values**: variable values (`${_value}`, `${_formated}`, dashboard variables) enter the expression as data, never as code (see Security). Expressions like `${_value} > 50 ? 0 : 1` or `'${_formated}' == 'OK' ? 1 : 0` work as in 0.9.0. If a text value ends up outside quotes (`$site-$rack`, `${_rule}/$host`), the expression is not evaluated and the substituted text is used, as in 0.9.0 (where it raised an evaluation error). Variables inside regular expressions (`/${_formated}/`) or template literals `` `...` `` are not evaluated: the substituted text is used. Inside quotes the value is kept literally (`'${_value}'` with `2.00` gives `"2.00"`); outside quotes a numeric value is a number (`-${_value}` with `-5` gives `5`; in 0.9.0 it raised an error and returned the text `--5`).
- **Local variables** (`${_value}`…): every occurrence is replaced (0.9.0 replaced only the first one).
- **Graph hover** on a single-point series returns that value (0.9.0 returned null). In tables, a hover at or before the first timestamp returns the first row (0.9.0 returned null).
- **Literal values in events**: outside quotes, `null`, `NaN`, `true`/`false`, `+5` and hexadecimals (`0x10`) are evaluated as in 0.9.0. An `undefined` result returns the substituted text. Numbers with leading zeros (`010`, `007`) are read as decimal (0.9.0 read them as octal or, next to another number as in `1${_value}`, as text: `1007`).
- **Invalid diagram** (malformed XML, root other than `<mxGraphModel>`, duplicate cell IDs, no decodable shape): an error is shown in the panel instead of an empty panel.
- **Esc** only resets the zoom if the user had changed it.
- The state icon no longer opens an alert when clicked.
- The **"Allow draw.io source"** option is global (it affects all FlowCharting React panels on the page), as in 0.9.0.
- "Trace perf" is replaced by "Debug logs" (console).
- Tooltip labels and values are HTML-escaped. Shape label texts are sanitized by draw.io, as in 0.9.0.

The code keeps the conversion of the 0.9.x options format (`rulesData` / `flowchartsData`): if the options JSON of an old panel is pasted into a panel of this plugin, it is read the same way.

## Map background with Zabbix hosts

The Zabbix plugin for Grafana does not return host inventory (its query types are Metrics, Text, Services, Item ID, Triggers, Problems and User macros). The inventory coordinates (`location_lat`, `location_lon`) are read from the Zabbix database with a MySQL or PostgreSQL data source (with a read-only user), adding this query to the panel in **Table** format:

```sql
SELECT h.host AS host, i.location_lat AS lat, i.location_lon AS lon
FROM hosts h
JOIN host_inventory i ON i.hostid = h.hostid
WHERE h.status IN (0, 1) AND i.location_lat <> '' AND i.location_lon <> ''
```

**Without SQL access** (1.9.0), two alternatives that combine with the query (the query wins for the same host):

- **Locations (host;lat;lon)** in the map options: one line per host, e.g. `HOST02;40.4168;-3.7038`. `,` or tab are accepted as separator when unambiguous, as well as decimal comma, empty lines and `#` comments; invalid lines are reported with their number.
- **Shape properties**: in draw.io, Edit → Edit Data, add the properties `lat` and `lon` to the shape (names set in "Latitude property"/"Longitude property"). A shape with valid coordinates is placed there even if it matches no host, and they win over the host coordinates. If an older diagram already had `lat`/`lon` properties on its shapes, they are used when the map is enabled.

Use `h.name` instead of `h.host` if the shapes carry the visible host name. In the diagram, each shape must carry the host name (case insensitive) in its text, its id, the `host` property, or in the name of the rule applied to it; shapes inside groups are not placed. Shapes that are not hosts (legends, titles) keep their screen position.

**Google Maps**: requires a Google Cloud API key with the *Map Tiles API* enabled and billing. The key is stored in the dashboard JSON: restrict it in Google Cloud to the address of your Grafana (HTTP referrer) and to the Map Tiles API. Tile usage is subject to Google's terms (the Google logo is shown on the map).

**OpenStreetMap**: tiles from `tile.openstreetmap.org` are meant for moderate use (OSM tile usage policy); for many users, use your own tile server with "Custom tiles (XYZ)".

If CSP is enabled: `img-src` with `tile.openstreetmap.org`, `*.googleapis.com` and `developers.google.com` (logo), and `connect-src` with `tile.googleapis.com`.

## Security

Event mapping values are evaluated as JavaScript expressions after variable substitution (`${_value} > 50 ? 1 : 0`), as in 0.9.0. The expression is written by whoever edits the dashboard. Unlike 0.9.0, values coming from the data source or from dashboard variables (which may come from the URL) are not inserted into the code: the expression is parsed with a JavaScript tokenizer and each reference is passed as a parameter, or as escaped content when it is inside a string. Numeric values are inserted as numbers; a text value is only accepted inside a quoted string (escaped). A value cannot inject code or read browser variables.

Dashboard variables inside the diagram XML are substituted as text, without XML escaping (as in 0.9.0): a value containing `<`, `&` or `"` can break the diagram (the error is shown in the panel). draw.io sanitizes label HTML, so no way to run scripts has been found, but a crafted value can add shapes or images that load external URLs. Use variables with controlled values.

The XYZ tile attribution ("Attribution") is shown as text: HTML tags are removed (entities such as `&copy;` are kept).
