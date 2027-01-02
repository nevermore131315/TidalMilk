//! Finds the login of a SONE installed for the same user, so TidalMilk can
//! reuse it. SONE's files are only ever read.

use std::path::{Path, PathBuf};

use serde::Deserialize;

use crate::crypto::Crypto;
use crate::tidal_api::AuthTokens;
use crate::{AuthMethod, SoneError};

/// The parts of SONE's settings that make up a login. The client credentials
/// and the method belong to the tokens: a refresh fails with any others.
#[derive(Deserialize)]
pub struct SoneLogin {
    pub auth_tokens: Option<AuthTokens>,
    #[serde(default)]
    pub auth_method: AuthMethod,
    #[serde(default)]
    pub client_id: String,
    #[serde(default)]
    pub client_secret: String,
}

/// Where SONE keeps its settings: native packages, Flatpak and Snap.
fn places() -> Vec<PathBuf> {
    let home = dirs::home_dir();
    let in_home = |path: &str| home.as_ref().map(|h| h.join(path));
    [
        dirs::config_dir().map(|d| d.join("sone")),
        in_home(".var/app/io.github.lullabyX.sone/config/sone"),
        in_home("snap/sone/current/.config/sone"),
    ]
    .into_iter()
    .flatten()
    .collect()
}

/// Whether there is a SONE to ask. Opens nothing, so it can't tell whether
/// that SONE is signed in.
pub fn installed() -> bool {
    places().iter().any(|dir| dir.join("settings.json").is_file())
}

/// The login of the SONE used last, among those that are signed in.
pub fn find() -> Result<SoneLogin, SoneError> {
    find_in(&places())
}

fn find_in(places: &[PathBuf]) -> Result<SoneLogin, SoneError> {
    let mut found: Vec<_> = places
        .iter()
        .filter_map(|dir| {
            let changed = dir.join("settings.json").metadata().ok()?.modified().ok()?;
            Some((changed, dir))
        })
        .collect();
    found.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, dir) in found {
        match read(dir) {
            Ok(login) if login.auth_tokens.is_some() => return Ok(login),
            Ok(_) => log::info!("[sone_login] the SONE in {dir:?} is signed out"),
            Err(e) => log::warn!("[sone_login] cannot read the SONE in {dir:?}: {e}"),
        }
    }
    Err(SoneError::user("auth.soneLogin"))
}

fn read(dir: &Path) -> Result<SoneLogin, SoneError> {
    let data = std::fs::read(dir.join("settings.json"))?;
    let plain = if crate::crypto::is_encrypted(&data) {
        Crypto::from_key_file(&dir.join("sone.key"))?.decrypt(&data)?
    } else {
        data
    };
    // Not the parser's own message: it can quote the value it choked on.
    serde_json::from_slice(&plain).map_err(|_| SoneError::Parse("unexpected settings".into()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, SystemTime};

    fn sone(dir: &Path, key: &[u8; 32], settings: serde_json::Value, age_secs: u64) {
        std::fs::create_dir_all(dir).unwrap();
        std::fs::write(dir.join("sone.key"), key).unwrap();
        let crypto = Crypto::from_key_file(&dir.join("sone.key")).unwrap();
        let path = dir.join("settings.json");
        std::fs::write(&path, crypto.encrypt(settings.to_string().as_bytes()).unwrap()).unwrap();
        std::fs::File::options()
            .write(true)
            .open(&path)
            .unwrap()
            .set_modified(SystemTime::now() - Duration::from_secs(age_secs))
            .unwrap();
    }

    fn signed_in(token: &str) -> serde_json::Value {
        serde_json::json!({
            "auth_tokens": {
                "access_token": token, "refresh_token": "r",
                "expires_in": 1, "token_type": "Bearer"
            },
            "auth_method": "pkce",
            "a_setting_from_a_newer_sone": { "x": 1 }
        })
    }

    fn token(login: SoneLogin) -> String {
        login.auth_tokens.unwrap().access_token
    }

    #[test]
    fn reads_the_login_with_sones_own_key_and_changes_nothing() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("sone");
        sone(&dir, &[7; 32], signed_in("a"), 0);
        let before = std::fs::read(dir.join("settings.json")).unwrap();
        let login = find_in(&[tmp.path().join("absent"), dir.clone()]).unwrap();
        assert_eq!(login.auth_method, AuthMethod::Pkce);
        assert_eq!(token(login), "a");
        assert_eq!(std::fs::read(dir.join("settings.json")).unwrap(), before);
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 2);
    }

    #[test]
    fn prefers_the_last_used_and_passes_over_signed_out_ones() {
        let tmp = tempfile::tempdir().unwrap();
        let [old, new, out] = ["old", "new", "out"].map(|n| tmp.path().join(n));
        sone(&old, &[1; 32], signed_in("old"), 500);
        sone(&new, &[2; 32], signed_in("new"), 100);
        sone(&out, &[3; 32], serde_json::json!({ "auth_tokens": null }), 0);
        assert_eq!(token(find_in(&[old, new, out]).unwrap()), "new");
    }

    #[test]
    fn says_so_when_no_sone_is_signed_in_or_readable() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("sone");
        sone(&dir, &[1; 32], signed_in("a"), 0);
        std::fs::write(dir.join("sone.key"), [9; 32]).unwrap();
        for places in [vec![], vec![dir]] {
            let err = find_in(&places).err().unwrap();
            assert!(matches!(err, SoneError::User { code: "auth.soneLogin", .. }));
        }
    }
}
