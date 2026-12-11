#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(any(windows, test))]
mod archive;
#[cfg(windows)]
mod assets;
#[cfg(any(windows, test))]
mod cli;
#[cfg(windows)]
mod gui;
#[cfg(windows)]
mod install;
#[cfg(any(windows, test))]
mod manifest;
#[cfg(windows)]
mod shortcuts;
#[cfg(windows)]
mod windows_util;

#[cfg(windows)]
fn main() -> std::process::ExitCode {
    use std::process::ExitCode;

    let args = match cli::Args::parse(std::env::args_os().skip(1)) {
        Ok(args) => args,
        Err(error) => {
            eprintln!("{error}");
            if !std::env::args_os().any(|arg| cli::is_silent(&arg)) {
                windows_util::show_error(&error);
            }
            return ExitCode::from(2);
        }
    };
    let silent = args.silent;
    let result = install::Setup::open(args).and_then(|setup| {
        if silent {
            setup.run_silent()
        } else {
            gui::run(setup)
        }
    });
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            if !silent {
                windows_util::show_error(&error);
            }
            ExitCode::FAILURE
        }
    }
}

#[cfg(not(windows))]
fn main() {
    eprintln!("Lumina Setup runs on Windows.");
}
