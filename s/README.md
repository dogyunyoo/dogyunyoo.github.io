# Sky Toss score card page

The page a phone opens after scanning the QR code on the Sky Toss Results screen. It reads the score from the link,
checks its short checksum and draws a 1080x1920 Instagram-story image with **SHARE** and **SAVE** buttons.
Plain HTML and JS: no build step, no CDN, no network requests apart from its own files.

| File | Purpose |
|------|---------|
| `index.html` | The page: canvas, SHARE / SAVE buttons, "No score found" state. |
| `card.js` | Link parser, Web Crypto checksum check, card renderer. Works in browsers and in Node. |
| `vectors.json` | Shared test vectors, read by this folder's tests and by `Assets/Tests/EditMode/ScoreCardLinkTests.cs`. |
| `card.test.mjs`, `test.html` | The JS tests (Node, or any browser). |
| `fonts/` | Cinzel Bold, Barlow Regular, Barlow Condensed Bold and SemiBold, with their SIL OFL texts (web embedding is allowed). |

## Publish

Copy this whole folder (except the tests if you like) to the public site so that it is served at the address the game
uses, by default `https://dogyunyoo.github.io/skytoss-site/c/` (a short path keeps the QR small). If you keep a longer
path such as `/card/`, set `cardBaseUrl` in the game's staff settings (see `docs/STAFF_GUIDE.md`); every extra byte leaves
less room for pro names in the link. Open `<address>?n=Test&s=1234&t=1&d=261203` to check that the card draws.

Share and Save need a secure page (https or localhost). SHARE uses the Web Share API with the image file where the
browser supports it (most phones) and falls back to a download otherwise.

## Test

- Node 18 or newer: `node web/card/card.test.mjs`
- Browser: serve this folder, for example `python -m http.server` inside `web/card`, and open `test.html`
  (it must be served over http because it loads `vectors.json` and Web Crypto needs a secure context; `localhost` counts).

## Rotate the key

The key is public (it is in `card.js`), so it only stops casual edits of a score. To change it, edit all of these and
recompute every `k=` in `vectors.json` (the "valid", "build" and "tampered" URLs), then run both test sets:

1. `KEY` in `card.js`
2. `Key` in `Assets/Scripts/ScoreCardLink.cs`
3. `key` in `vectors.json`

The checksum is the first 7 base32 (a-z, 2-7) characters of the first 5 bytes of HMAC-SHA256(key, text), where text is
the whole query from `?` up to, but not including, `&k=`. In PowerShell:

```powershell
$h = [Security.Cryptography.HMACSHA256]::new([Text.Encoding]::UTF8.GetBytes($key))
$b = $h.ComputeHash([Text.Encoding]::UTF8.GetBytes($query))
$bits = ($b[0..4] | ForEach-Object { [Convert]::ToString($_, 2).PadLeft(8, '0') }) -join ''
-join (0..6 | ForEach-Object { 'abcdefghijklmnopqrstuvwxyz234567'[[Convert]::ToInt32($bits.Substring($_ * 5, 5), 2)] })
```

Old QR codes made with the previous key then show `UNVERIFIED`; they still draw.
