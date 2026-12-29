#!/bin/bash
# Builds TidalMilk and installs it for this user, beside any installed SONE.
set -euo pipefail
cd "$(dirname "$0")/.."
app=io.github.nevermore131315.tidalmilk
pnpm install --frozen-lockfile
pnpm tauri build --no-bundle
# The file name is the window's app id, which ties it to the launcher's icon.
install -Dm755 src-tauri/target/release/sone "$HOME/.local/bin/tidalmilk"
install -Dm644 data/tidalmilk.png "$HOME/.local/share/icons/hicolor/512x512/apps/$app.png"
sed "s|^Exec=.*|Exec=$HOME/.local/bin/tidalmilk|" "data/$app.desktop" > "$HOME/.local/share/applications/$app.desktop"
update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true
gtk-update-icon-cache -q -t "$HOME/.local/share/icons/hicolor" 2>/dev/null || true
echo "Installed. Start TidalMilk from the app grid."
