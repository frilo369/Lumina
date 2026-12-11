use std::{ffi::OsString, path::PathBuf};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Preview {
    Install,
    Upgrade,
    Installing,
    Complete,
    Uninstall,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Args {
    pub silent: bool,
    pub dir: Option<PathBuf>,
    pub uninstall: bool,
    pub no_desktop: bool,
    pub no_start_menu: bool,
    pub no_registry: bool,
    pub remove_data: bool,
    pub close_running: bool,
    pub preview: Option<Preview>,
}

pub fn is_silent(arg: &std::ffi::OsStr) -> bool {
    arg == "--silent" || arg.eq_ignore_ascii_case("/S")
}

impl Args {
    pub fn parse(items: impl IntoIterator<Item = OsString>) -> Result<Self, String> {
        let mut items = items.into_iter().peekable();
        let mut args = Self::default();
        while let Some(item) = items.next() {
            if is_silent(&item) {
                args.silent = true;
                continue;
            }
            match item.to_str().unwrap_or_default() {
                "--dir" => {
                    let path = items.next().ok_or("--dir requires a folder path.")?;
                    if path.is_empty() || path.to_string_lossy().starts_with("--") {
                        return Err("--dir requires a folder path.".into());
                    }
                    args.dir = Some(path.into());
                }
                "--uninstall" => args.uninstall = true,
                "--no-desktop" => args.no_desktop = true,
                "--no-start-menu" => args.no_start_menu = true,
                "--no-registry" => args.no_registry = true,
                "--remove-data" => args.remove_data = true,
                "--close-running" => args.close_running = true,
                "--preview-mode" => {
                    args.preview = Some(match items.next().as_deref().and_then(|s| s.to_str()) {
                        Some("install") => Preview::Install,
                        Some("upgrade") => Preview::Upgrade,
                        Some("installing") => Preview::Installing,
                        Some("complete") => Preview::Complete,
                        Some("uninstall") => Preview::Uninstall,
                        _ => return Err("Choose a preview mode: install, upgrade, installing, complete, or uninstall.".into()),
                    });
                }
                value
                    if value
                        .get(..3)
                        .is_some_and(|s| s.eq_ignore_ascii_case("/D=")) =>
                {
                    let path = &value[3..];
                    if path.is_empty() {
                        return Err("/D= requires a folder path.".into());
                    }
                    // NSIS also accepts an unquoted path with spaces when /D= is last.
                    let mut path = OsString::from(path);
                    while let Some(piece) = items.next_if(|item| {
                        let item = item.to_string_lossy();
                        !item.starts_with("--") && !item.starts_with('/')
                    }) {
                        path.push(" ");
                        path.push(piece);
                    }
                    args.dir = Some(path.into());
                }
                _ => {
                    return Err(format!(
                        "Unknown setup argument: {}",
                        item.to_string_lossy()
                    ))
                }
            }
        }
        Ok(args)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(args: &[&str]) -> Result<Args, String> {
        Args::parse(args.iter().map(OsString::from))
    }

    #[test]
    fn parses_silent_install_options_and_unicode_path() {
        let args = parse(&[
            "--silent",
            "--dir",
            r"C:\Luminë Test",
            "--no-desktop",
            "--no-start-menu",
            "--no-registry",
            "--close-running",
        ])
        .unwrap();
        assert_eq!(
            args,
            Args {
                silent: true,
                dir: Some(r"C:\Luminë Test".into()),
                no_desktop: true,
                no_start_menu: true,
                no_registry: true,
                close_running: true,
                ..Args::default()
            }
        );
    }

    #[test]
    fn parses_nsis_aliases_and_uninstall() {
        let args = parse(&["/s", r"/D=C:\My", "Apps", "--uninstall", "--remove-data"]).unwrap();
        assert!(args.silent && args.uninstall && args.remove_data);
        assert_eq!(args.dir, Some(r"C:\My Apps".into()));
        assert!(!parse(&[]).unwrap().remove_data);
    }

    #[test]
    fn parses_all_previews_and_rejects_bad_arguments() {
        for (text, mode) in [
            ("install", Preview::Install),
            ("upgrade", Preview::Upgrade),
            ("installing", Preview::Installing),
            ("complete", Preview::Complete),
            ("uninstall", Preview::Uninstall),
        ] {
            assert_eq!(
                parse(&["--preview-mode", text]).unwrap().preview,
                Some(mode)
            );
        }
        for args in [
            &["--dir"][..],
            &["/D="],
            &["--dir", "--silent"],
            &["--preview-mode"],
            &["--preview-mode", "invalid"],
            &["--unknown"],
        ] {
            assert!(parse(args).is_err());
        }
    }
}
