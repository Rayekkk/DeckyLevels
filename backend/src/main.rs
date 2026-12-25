// SPDX-License-Identifier: GPL-3.0-or-later
// Additional terms under GPL section 7: see ADDITIONAL-TERMS.md
//! The plugin's backend: how the bars look, kept in settings.json with dk::fs (atomic writes, a last-good copy), and the
//! plugin's own updates. The panel (src/index.tsx) calls these methods with `callable` from @decky/api.

use std::cell::RefCell;
use std::path::{Path, PathBuf};
use std::rc::Rc;

use dk::fs::{Json, load_settings, write_json};
use dk::plugin::{Plugin, warn};
use dk::rpc::{Boundary, Ready, TypedMethods, ok, on};
use dk::update::{Channel, Config, Updates};
use dk::{Error, Value, json};

const REPOSITORY: &str = "Rayekkk/DeckyLevels";
/// The folder inside the release ZIP, and the start of its name.
const FOLDER: &str = "DeckyLevels";
const NO_HOME: &str = "Decky did not say where your home folder is.";
const MAX_CORNERS: f64 = 16.0;

/// Close to Steam's volume bar. Colors are [hue, saturation, lightness, alpha], what Decky's color window works with.
fn defaults() -> Value {
    json!({
        "show_percentage": false,
        "show_output": true,
        "fill": [205, 100, 55, 1],
        "track": [0, 0, 0, 1],
        "background": [224, 14, 16, 1],
        "icon": [0, 0, 100, 1],
        "corners": 0,
        "shadow": true
    })
}

/// Whether `value` may be kept under `name`; never for a name without a default.
fn valid(name: &str, value: &Value) -> bool {
    let within = |v: &Value, max: f64| v.as_f64().is_some_and(|n| (0.0..=max).contains(&n));
    match name {
        "show_percentage" | "show_output" | "shadow" => value.is_boolean(),
        "corners" => within(value, MAX_CORNERS),
        "fill" | "track" | "background" | "icon" => value.as_array().is_some_and(|c| {
            c.len() == 4
                && c.iter()
                    .zip([360.0, 100.0, 100.0, 1.0])
                    .all(|(v, max)| within(v, max))
        }),
        _ => false,
    }
}

struct Backend {
    settings: RefCell<Value>,
    path: PathBuf,
    home: PathBuf,
    updates: Option<Updates>,
}

impl Backend {
    fn new(path: PathBuf, home: PathBuf, version: &str) -> Self {
        Self {
            settings: RefCell::new(defaults()),
            path,
            updates: updater(&home, version),
            home,
        }
    }

    /// A damaged file is kept aside by dk::fs and its last good copy used, or the defaults without one. A single value
    /// that is wrong gets its own default.
    fn load(&self) {
        let defaults = defaults();
        let known = defaults.as_object().expect("an object");
        let saved = load_settings(&self.path, known);
        if !saved.detail.is_empty() {
            warn!("settings: {}", saved.detail);
        }
        let mut settings = saved.value;
        for (name, default) in known {
            if !valid(name, &settings[name]) {
                warn!("settings: {name} is not valid, the default is used");
                settings[name] = default.clone();
            }
        }
        *self.settings.borrow_mut() = settings;
    }

    fn state(&self) -> Value {
        let mut state = self.settings.borrow().clone();
        state["home"] = json!(self.home.to_string_lossy());
        ok(Some(state))
    }

    /// Saves, then keeps: a failed save changes nothing.
    fn keep(&self, settings: Value) -> Result<Value, Error> {
        write_json(&self.path, &settings, &Json::default()).map_err(|e| match e.errno() {
            Some(code) => {
                warn!("settings not saved: {}", e.shown());
                let why = dk::strerror(code);
                Error::refusal(format!("The change could not be saved: {why}."))
            }
            None => e,
        })?;
        *self.settings.borrow_mut() = settings;
        Ok(self.state())
    }

    async fn get_state(self: Rc<Self>, (): ()) -> Result<Value, Error> {
        Ok(self.state())
    }

    async fn set_setting(self: Rc<Self>, (name, value): (String, Value)) -> Result<Value, Error> {
        if !valid(&name, &value) {
            return Err(Error::refusal("This value cannot be used."));
        }
        let mut settings = self.settings.borrow().clone();
        settings[&name] = value;
        self.keep(settings)
    }

    async fn reset_settings(self: Rc<Self>, (): ()) -> Result<Value, Error> {
        self.keep(defaults())
    }

    async fn updates_check(self: Rc<Self>, (channel,): (Channel,)) -> Result<Value, Error> {
        Ok(self.updates()?.check_in(channel, true).await)
    }

    async fn updates_download(
        self: Rc<Self>,
        (version, channel): (String, Channel),
    ) -> Result<Value, Error> {
        Ok(self.updates()?.download_from(channel, &version).await)
    }

    fn updates(&self) -> Result<&Updates, Error> {
        self.updates.as_ref().ok_or_else(|| Error::refusal(NO_HOME))
    }
}

/// The plugin's own updater; without a home folder there is nowhere to save a download.
fn updater(home: &Path, version: &str) -> Option<Updates> {
    if !home.is_absolute() {
        return None;
    }
    let mut config = Config::new(REPOSITORY, FOLDER, "Decky Levels", version, home);
    config.package_name = Some("deckylevels".into());
    config.flags = Some(vec![]);
    Some(Updates::new(config))
}

fn plugin(backend: Backend, ready: Ready) -> Plugin {
    let rpc = Boundary::new(Some(ready.clone()));
    let backend = Rc::new(backend);
    let end = backend.clone();
    Plugin::new()
        .rpc(
            &rpc,
            "get_state",
            &[],
            &[],
            on(&backend, Backend::get_state),
        )
        .rpc(
            &rpc,
            "set_setting",
            &["name", "value"],
            &[],
            on(&backend, Backend::set_setting),
        )
        .rpc(
            &rpc,
            "reset_settings",
            &[],
            &[],
            on(&backend, Backend::reset_settings),
        )
        .rpc(
            &rpc,
            "updates_check",
            &[],
            &[("channel", json!("stable"))],
            on(&backend, Backend::updates_check),
        )
        .rpc(
            &rpc,
            "updates_download",
            &["version"],
            &[("channel", json!("stable"))],
            on(&backend, Backend::updates_download),
        )
        .on_main(move || async move {
            backend.load();
            ready.set(); // calls answer either way
        })
        .on_unload(move || async move {
            if let Some(updates) = &end.updates {
                updates.close();
            }
        })
}

fn main() {
    dk::plugin::relay_if_asked(); // first: under Decky Loader main runs twice
    let version = dk::plugin_version(
        &dk::plugin::plugin_dir().unwrap_or_default(),
        env!("CARGO_PKG_VERSION"),
    );
    let path = dk::plugin::settings_dir()
        .unwrap_or_default()
        .join("settings.json");
    let home = dk::plugin::user_home().unwrap_or_default();
    plugin(Backend::new(path, home, &version), Ready::new()).run()
}

#[cfg(test)]
mod tests {
    use super::*;
    use dk::fs::{fault, read_json};
    use dk::rpc::UNEXPECTED;

    /// A settings file in a folder of its own, removed at the end.
    struct Folder(PathBuf);
    impl Folder {
        fn new(name: &str) -> Self {
            let folder =
                std::env::temp_dir().join(format!("backend-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&folder);
            Self(folder)
        }
        fn file(&self) -> PathBuf {
            self.0.join("settings.json")
        }
        fn saved(&self) -> Value {
            read_json(&self.file(), json!({}), &Json::default()).unwrap()
        }
        /// The plugin as it is after a start.
        fn start(&self) -> Plugin {
            let backend = Backend::new(self.file(), PathBuf::new(), "1.0.0");
            backend.load();
            let ready = Ready::new();
            ready.set();
            plugin(backend, ready)
        }
    }
    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn state(plugin: &Plugin) -> Value {
        plugin.call("get_state", vec![]).unwrap()["state"].clone()
    }

    fn with(changes: &[(&str, Value)]) -> Value {
        let mut settings = defaults();
        for (name, value) in changes {
            settings[*name] = value.clone();
        }
        settings
    }

    fn shown(mut settings: Value) -> Value {
        settings["home"] = json!("");
        settings
    }

    #[test]
    fn every_setting_is_kept_over_a_restart_and_a_reset_brings_the_defaults() {
        let folder = Folder::new("kept");
        let plugin = folder.start();
        assert_eq!(state(&plugin), shown(defaults()));
        let changes = [
            ("show_percentage", json!(true)),
            ("show_output", json!(false)),
            ("fill", json!([360, 100, 0, 0.3])),
            ("track", json!([0, 0, 0, 0])),
            ("background", json!([12, 34, 56, 1])),
            ("icon", json!([1, 2, 3, 0.5])),
            ("corners", json!(16)),
            ("shadow", json!(false)),
        ];
        assert_eq!(changes.len(), defaults().as_object().unwrap().len());
        for (name, value) in &changes {
            let answer = plugin
                .call("set_setting", vec![json!(name), value.clone()])
                .unwrap();
            assert_eq!(answer["ok"], true, "{name}");
            assert_eq!(&answer["state"][*name], value);
        }
        assert_eq!(folder.saved(), with(&changes));
        let plugin = folder.start();
        assert_eq!(state(&plugin), shown(with(&changes)));
        let answer = plugin.call("reset_settings", vec![]).unwrap();
        assert_eq!(answer, json!({"ok": true, "state": shown(defaults())}));
        assert_eq!(state(&folder.start()), shown(defaults()));
    }

    #[test]
    fn a_wrong_value_or_name_is_refused_and_nothing_is_saved() {
        let folder = Folder::new("wrong");
        let plugin = folder.start();
        for (name, value) in [
            ("show_percentage", json!("yes")),
            ("shadow", json!(1)),
            ("show_output", json!(null)),
            ("corners", json!(17)),
            ("corners", json!(-1)),
            ("corners", json!("4")),
            ("fill", json!([1, 2, 3])),
            ("fill", json!([1, 2, 3, 1, 1])),
            ("fill", json!([361, 0, 0, 1])),
            ("track", json!([0, 101, 0, 1])),
            ("background", json!([0, 0, 101, 1])),
            ("icon", json!([0, 0, 0, 1.1])),
            ("icon", json!([0, 0, null, 1])),
            ("icon", json!("#fff")),
            ("home", json!("/")),
            ("other", json!(true)),
        ] {
            let answer = plugin
                .call("set_setting", vec![json!(name), value.clone()])
                .unwrap();
            assert_eq!(answer["ok"], false, "{name} {value}");
        }
        let answer = plugin.call("set_setting", vec![json!(1), json!(true)]);
        assert_eq!(answer.unwrap()["error"], UNEXPECTED);
        assert_eq!(state(&plugin), shown(defaults()));
        assert!(!folder.file().exists());
    }

    #[test]
    fn a_full_disk_is_an_error_and_changes_nothing() {
        let folder = Folder::new("full");
        let plugin = folder.start();
        let kept = with(&[("corners", json!(8))]);
        plugin
            .call("set_setting", vec![json!("corners"), json!(8)])
            .unwrap();
        for (method, args) in [
            ("set_setting", vec![json!("corners"), json!(12)]),
            ("reset_settings", vec![]),
        ] {
            fault::fail_after_bytes(0, fault::ENOSPC);
            let answer = plugin.call(method, args);
            fault::clear();
            assert_eq!(
                answer.unwrap()["error"],
                "The change could not be saved: No space left on device.",
                "{method}"
            );
            assert_eq!(state(&plugin), shown(kept.clone()), "{method}");
            assert_eq!(folder.saved(), kept, "{method}");
        }
    }

    #[test]
    fn a_damaged_file_gives_the_defaults_and_a_wrong_value_only_its_own() {
        let folder = Folder::new("damaged");
        std::fs::create_dir_all(&folder.0).unwrap();
        // a file without the later settings, and a value edited by hand
        std::fs::write(
            folder.file(),
            r#"{"show_percentage": true, "fill": [999, 0, 0, 1], "corners": 4}"#,
        )
        .unwrap();
        let expected = with(&[("show_percentage", json!(true)), ("corners", json!(4))]);
        assert_eq!(state(&folder.start()), shown(expected));
        for file in std::fs::read_dir(&folder.0).unwrap() {
            std::fs::write(file.unwrap().path(), "{ broken").unwrap();
        }
        assert_eq!(state(&folder.start()), shown(defaults()));
    }

    #[test]
    fn an_update_needs_a_home_folder_and_takes_the_zip_that_package_json_names() {
        let plugin = Folder::new("updates").start();
        for (name, args) in [
            ("updates_check", vec![]),
            ("updates_download", vec![json!("1.0.0")]),
        ] {
            let answer = plugin.call(name, args).unwrap();
            assert_eq!(answer["ok"], false, "{name}");
            assert_eq!(answer["error"], NO_HOME, "{name}");
        }
        assert!(updater(Path::new(""), "1.0.0").is_none());
        assert!(updater(&std::env::temp_dir(), "1.0.0").is_some());
        let read = |text: &str| dk::json::parse(text.as_bytes(), None).unwrap();
        let package: Value = read(include_str!("../../package.json"));
        assert_eq!(package["decky"]["folder"], FOLDER);
        assert_eq!(package["name"], "deckylevels");
        let named: Value = read(include_str!("../../plugin.json"));
        assert_eq!(named["name"], "Decky Levels");
        assert_eq!(named["flags"], json!([]));
    }
}
