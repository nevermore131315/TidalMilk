# TidalMilk roadmap

Ideas, not promises. Started 2026-12-29.

## 1. Visualizer controls

- **Key hints:** done. Fullscreen shows the keys as it opens, then fades them.
- **Hold:** done, on `H`. Next and Back still work while held. Turning the visualizer off ends the hold.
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
- Done: the sign-in screen says login codes are limited to AAC, and can copy the login of a SONE on the same computer.

## 4. Imports

- **MilkDrop presets (`.milk`):** need converting to Butterchurn's format first.
- **Butterchurn presets (`.json`):** contain JavaScript that Butterchurn runs. They need a safety design before import, because the page that runs them can also reach the player and the account.
- **Images:** Butterchurn can load extra textures for presets to use. It has no MilkDrop sprite support, so sprites would be our own layer on top.

## Later

- More than 60 frames per second on 120 Hz screens.
- Remaining "SONE" wording in settings.
