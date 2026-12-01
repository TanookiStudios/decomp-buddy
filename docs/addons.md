# Making a Decomp Buddy add-on

An add-on is a small web page (HTML, JavaScript, CSS, pictures) that adds something to Decomp Buddy:

- **its own screen**, with a button in the sidebar under Add-Ons,
- **a panel on every game page**,
- **a list in Browse** (the List filter),

or any mix of the three. Anyone can make one, and players install them from a zip file, a folder or a GitHub link.

The quickest start is to copy the sample, [`addons/play-log`](../addons/play-log), and change it.

## The walls

An add-on runs in its own sandboxed frame, walled off from the rest of the app:

- It can't open files, start programs or see the computer.
- It can't reach the Decomp Buddy page around it. Everything goes through `window.DecompBuddy` (below).
- It can't load anything from the internet by itself. `DecompBuddy.net.fetch` reaches only the websites listed in
  `hosts`, and pictures may load from those websites too. Players see that list before they install.
- It can't navigate itself to another add-on's page or to a website.

These walls aren't negotiable. Please don't build an add-on that downloads games or helps anyone get games they don't
own. Add-ons like that will never be listed by Decomp Buddy.

## The files

```
my-addon/
  addon.json      what it is, and what it needs
  index.html      the page (any name: see "entry")
  main.js         your code
  style.css       ...and anything else: pictures, fonts, sounds
```

Only web files are allowed (`.html .js .mjs .css .json .txt .md`, pictures, fonts, sounds), with 500 files and 20 MB at
most. Hidden files and links are refused.

### addon.json

```json
{
  "id": "play-log",
  "name": "Play Log",
  "version": "1.0.0",
  "description": "What it does, in a sentence or two (300 characters at most).",
  "author": "Your name",
  "homepage": "https://github.com/you/play-log",
  "entry": "index.html",
  "hosts": ["https://example.com"],
  "screen": { "title": "Play Log" },
  "gamePanel": { "title": "Your Notes" }
}
```

| Field | |
|---|---|
| `id` | 2 to 41 lowercase letters, digits and dashes. It must never change: it's how updates find the old version. |
| `name`, `description`, `author` | What players see. |
| `version` | Numbers and dots. Installing a new version replaces the old one and keeps what it saved. |
| `homepage` | Optional, `https://` only. |
| `entry` | The page to open. Defaults to `index.html`. |
| `hosts` | Optional. Up to 10 websites, each just `https://` and a name. |
| `screen`, `gamePanel` | At least one. `title` is what the sidebar button or the panel heading says. |

Anything else in `addon.json` is refused. A typo shouldn't quietly turn into a permission.

## The page

Load the SDK first. It's served by Decomp Buddy itself:

```html
<script src="/__db/sdk.js"></script>
<script src="main.js" defer></script>
```

The same page is used for the screen and for the game-page panel. Ask `DecompBuddy.info()` which one you are.
Inline `<script>` blocks are blocked, so keep your code in `.js` files.

The app's colors arrive as CSS variables, so your add-on matches light mode, dark mode and the seasonal looks:
`--db-bg`, `--db-fg`, `--db-card`, `--db-line`, `--db-muted`, `--db-accent`, `--db-accentfg`.

A game-page panel grows to fit its content, up to 2,000 pixels.

## window.DecompBuddy

Every call returns a Promise.

| Call | Gives you |
|---|---|
| `info()` | `{ app, version, place }`, where `place` is `"screen"` or `"gamePanel"`. |
| `games.list()` | Every game in the catalog: `{ id, slug, title, console, platforms, completeness, features, genres, repo, url }`. |
| `games.current()` | On a game-page panel, the game being shown. On a screen, `null`. |
| `library.list()` | Games installed on this computer: `{ id, title, console, minutesPlayed, lastPlayed }`. `id` is `null` for a game the catalog doesn't know. |
| `storage.get(key)` / `storage.set(key, value)` | Your own storage on this computer, 1 MB in all. Values are anything JSON can hold. `set(key, null)` deletes. Keys starting `__db` are reserved. |
| `net.fetch(url, { method, headers, body })` | Only `https://` addresses on your `hosts`. `GET` or `POST`. Resolves to `{ status, headers, body }`, with the body as text (`JSON.parse` it for JSON) and 5 MB at most. Redirects come back as a 3xx with `headers.location`; follow them yourself. Cookies are never sent. |
| `ui.openGame(id)` | Opens that game's page in Decomp Buddy. |
| `ui.openLink(url)` | Opens an `https://` link in the player's browser. |
| `ui.toast(text)` | A short message at the bottom of the window, 140 characters at most. |
| `browse.setList({ title, ids })` | Your own list in Browse's List filter, made of game ids from `games.list()`. Pass `null` to remove it. It's remembered across restarts. |
| `on(event, callback)` | `"gamePlayed"` gives `{ id, title, minutes }` when a game closes. `"gameShown"` gives `{ id }` when a game-page panel moves to another game. `"theme"` fires when the colors change. |

## Working on it

1. In Decomp Buddy, open **Add-Ons → Make Your Own → Load A Folder While I Work On It…** and choose your add-on's folder.
2. It shows up right away and reloads every time you save a file in that folder.
3. To see your add-on's errors, open its screen and look in the developer tools (View → Toggle Developer Tools).

When it's ready, share it in either of these ways:

- **As a zip:** zip the folder, with `addon.json` at the top of the zip or inside one folder.
- **On GitHub:** players paste your project's link into **Install From GitHub**. Decomp Buddy takes the latest release's
  `.zip` with "addon" in its name, or your main branch if there isn't one.
