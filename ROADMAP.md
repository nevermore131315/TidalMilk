# TidalMilk roadmap

Ideas, not promises. Started 2026-12-29.

## 1. Visualizer controls

- **Key hints:** entering fullscreen shows the keys for about 4 seconds, then fades out.
- **Hold:** stay on the current visual until released. Next and Back still work while held.
- **Back:** done, on `B`. `N` then retraces forward before dealing new visuals.

## 2. Collections

- **Favorites:** one key to add or remove the visual on screen.
- **Setlists:** named lists of visuals; the shuffle deals only from the active one.
- Favorites is a built-in setlist, so both share one storage format and one picker.
- The picker also lists blocked visuals, so a block can be undone.

## 3. Sign-in

- A first sign-in on 2026-12-29 got a CloudFront 403 "Request blocked" page, in TidalMilk's sign-in window and in
  Firefox. So the block is not specific to our window. The cause is not known.
- The sign-in code is unchanged from SONE 0.25.1, so check whether SONE has the same problem and report it upstream if so.
- Login codes work, but TIDAL limits them to AAC. The sign-in screen should say so clearly.
- Offer to reuse the login of a SONE install on the same computer, only when the user asks for it.

## 4. Imports

- **MilkDrop presets (`.milk`):** need converting to Butterchurn's format first.
- **Butterchurn presets (`.json`):** contain JavaScript that Butterchurn runs. They need a safety design before import, because the page that runs them can also reach the player and the account.
- **Images:** Butterchurn can load extra textures for presets to use. It has no MilkDrop sprite support, so sprites would be our own layer on top.

## Later

- More than 60 frames per second on 120 Hz screens.
- Remaining "SONE" wording in settings.
