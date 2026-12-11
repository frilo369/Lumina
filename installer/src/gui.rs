use crate::{
    assets,
    cli::Preview,
    install::{Completed, Options, Probe, Progress, Setup},
    windows_util,
};
use serde::{Deserialize, Serialize};
use std::{
    env, fs, io,
    path::{Path, PathBuf},
    thread,
    time::{Duration, Instant},
};
use tao::{
    dpi::{LogicalSize, PhysicalPosition, PhysicalSize},
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy},
    platform::{
        run_return::EventLoopExtRunReturn,
        windows::{IconExtWindows, WindowBuilderExtWindows, WindowExtWindows},
    },
    window::{Icon, Theme, WindowBuilder},
};
use wry::{WebContext, WebView, WebViewBuilder};

const BACKGROUND: (u8, u8, u8, u8) = (11, 10, 9, 255);

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "camelCase")]
enum Request {
    Ready,
    Drag,
    Minimize,
    Close,
    Probe { dir: PathBuf, revision: u32 },
    Browse { dir: PathBuf },
    Begin { options: Options },
    Finish { launch: bool },
}

enum Message {
    Browser(Request),
    Probe { revision: u32, result: Probe },
    Progress(Progress),
    Finished(Result<Completed, String>),
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum Update<'a> {
    Boot {
        path: &'a Path,
        version: &'a str,
        uninstall: bool,
        #[serde(rename = "startMenu")]
        start_menu: bool,
        desktop: bool,
        #[serde(rename = "closeRunning")]
        close_running: bool,
        #[serde(rename = "removeData")]
        remove_data: bool,
        needed: u64,
        #[serde(rename = "fileCount")]
        file_count: u32,
        notices: &'a str,
        preview: Option<&'a str>,
    },
    Probe {
        revision: u32,
        result: Probe,
    },
    Browse {
        path: &'a Path,
    },
    Progress {
        progress: Progress,
    },
    Complete {
        path: &'a Path,
    },
    Error {
        message: &'a str,
        finish: bool,
    },
}

fn send(webview: &WebView, update: Update<'_>) {
    if let Ok(data) = serde_json::to_string(&update) {
        let _ = webview.evaluate_script(&format!("window.LuminaSetup.receive({data});"));
    }
}

fn preview_name(preview: Preview) -> &'static str {
    match preview {
        Preview::Install => "install",
        Preview::Upgrade => "upgrade",
        Preview::Installing => "installing",
        Preview::Complete => "complete",
        Preview::Uninstall => "uninstall",
    }
}

fn probe(setup: &Setup, proxy: &EventLoopProxy<Message>, dir: PathBuf, revision: u32) {
    let setup = setup.clone();
    let proxy = proxy.clone();
    thread::spawn(move || {
        let _ = proxy.send_event(Message::Probe {
            revision,
            result: setup.probe(&dir),
        });
    });
}

struct Profile(Option<PathBuf>);

impl Profile {
    fn new() -> Result<Self, String> {
        if env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_some() {
            return Ok(Self(None));
        }
        let root = windows_util::temp_root();
        let base = format!("lumina-setup-wv2-{}", std::process::id());
        for suffix in 0..100 {
            let path = root.join(if suffix == 0 {
                base.clone()
            } else {
                format!("{base}-{suffix}")
            });
            match fs::create_dir(&path) {
                Ok(()) => return Ok(Self(Some(path))),
                Err(err) if err.kind() == io::ErrorKind::AlreadyExists => {}
                Err(err) => {
                    return Err(format!(
                        "Could not create the temporary setup browser folder: {err}"
                    ))
                }
            }
        }
        Err("Could not reserve a temporary setup browser folder.".into())
    }
}

impl Drop for Profile {
    fn drop(&mut self) {
        if let Some(path) = &self.0 {
            for _ in 0..20 {
                match fs::remove_dir_all(path) {
                    Ok(()) => break,
                    Err(err) if err.kind() == io::ErrorKind::NotFound => break,
                    Err(_) => thread::sleep(Duration::from_millis(75)),
                }
            }
        }
    }
}

pub fn run(setup: Setup) -> Result<(), String> {
    let profile = Profile::new()?;
    let context_path = profile
        .0
        .clone()
        .or_else(|| env::var_os("WEBVIEW2_USER_DATA_FOLDER").map(Into::into));
    let mut context = WebContext::new(context_path);
    let mut event_loop = EventLoopBuilder::<Message>::with_user_event().build();
    let icon = |pixels| Icon::from_resource(1, Some(PhysicalSize::new(pixels, pixels))).ok();
    let window = WindowBuilder::new()
        .with_title(if setup.uninstall {
            "Uninstall Lumina"
        } else {
            "Lumina Setup"
        })
        .with_inner_size(LogicalSize::new(860, 540))
        .with_resizable(false)
        .with_maximizable(false)
        .with_decorations(false)
        .with_visible(false)
        .with_theme(Some(Theme::Dark))
        .with_background_color(BACKGROUND)
        .with_window_icon(icon(32))
        .with_taskbar_icon(icon(64))
        .build(&event_loop)
        .map_err(|error| format!("Could not open the Lumina Setup window: {error}"))?;
    windows_util::polish_window(window.hwnd() as _);
    if let Some(monitor) = event_loop.primary_monitor() {
        let origin = monitor.position();
        let screen = monitor.size();
        let size = window.outer_size();
        window.set_outer_position(PhysicalPosition::new(
            origin.x + (screen.width as i32 - size.width as i32) / 2,
            origin.y + (screen.height as i32 - size.height as i32) / 2,
        ));
    }

    let proxy = event_loop.create_proxy();
    let ipc = proxy.clone();
    let webview = WebViewBuilder::new_with_web_context(&mut context)
        .with_background_color(BACKGROUND)
        .with_devtools(false)
        .with_hotkeys_zoom(false)
        .with_custom_protocol("lumina-setup".into(), |_, request| assets::respond(request))
        .with_navigation_handler(|url| assets::is_app_url(&url))
        .with_ipc_handler(move |request| {
            let Ok(message) = serde_json::from_str::<Request>(request.body()) else {
                return;
            };
            if assets::is_app_url(&request.uri().to_string()) {
                let _ = ipc.send_event(Message::Browser(message));
            }
        })
        .with_url(assets::URL)
        .build(&window)
        .map_err(|error| format!("Could not start Microsoft Edge WebView2. Lumina Setup needs the WebView2 Runtime.\n\n{error}"))?;
    window.set_visible(true);

    let mut busy = false;
    let mut started = false;
    let mut completed = None;
    let mut close_result = Ok(());
    let defaults = setup.defaults();
    let preview = setup.args.preview.map(preview_name);
    let startup_deadline = Instant::now() + Duration::from_secs(15);
    event_loop.run_return(|event, _, flow| {
        *flow = if started {
            ControlFlow::Wait
        } else {
            ControlFlow::WaitUntil(startup_deadline)
        };
        if !started && Instant::now() >= startup_deadline {
            close_result = Err("The Lumina Setup interface did not load in WebView2.".into());
            *flow = ControlFlow::Exit;
            return;
        }
        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            }
            | Event::UserEvent(Message::Browser(Request::Close))
                if !busy =>
            {
                if let Some(done) = &completed {
                    close_result = setup.finish(done, false);
                }
                *flow = ControlFlow::Exit;
            }
            Event::UserEvent(Message::Browser(Request::Ready)) if !started => {
                started = true;
                let meta = setup.package.as_ref().map(|(_, meta)| meta);
                send(
                    &webview,
                    Update::Boot {
                        path: &setup.dir,
                        version: setup.version(),
                        uninstall: setup.uninstall,
                        start_menu: defaults.start_menu,
                        desktop: defaults.desktop,
                        close_running: defaults.close_running,
                        remove_data: defaults.remove_data,
                        needed: setup.needed(),
                        file_count: meta.map_or(0, |m| m.file_count),
                        notices: meta.map_or(include_str!("../../THIRD-PARTY-NOTICES.txt"), |m| {
                            &m.notices
                        }),
                        preview,
                    },
                );
            }
            Event::UserEvent(Message::Browser(Request::Drag)) => {
                let _ = window.drag_window();
            }
            Event::UserEvent(Message::Browser(Request::Minimize)) => window.set_minimized(true),
            Event::UserEvent(Message::Browser(Request::Probe { dir, revision }))
                if !busy && preview.is_none() =>
            {
                probe(&setup, &proxy, dir, revision);
            }
            Event::UserEvent(Message::Browser(Request::Browse { dir }))
                if !busy && !setup.uninstall && preview.is_none() =>
            {
                let mut picker = rfd::FileDialog::new()
                    .set_title("Choose the Lumina install folder")
                    .set_parent(&window);
                if let Some(parent) = dir.ancestors().find(|p| p.is_dir()) {
                    picker = picker.set_directory(parent);
                }
                if let Some(path) = picker.pick_folder() {
                    send(&webview, Update::Browse { path: &path });
                }
            }
            Event::UserEvent(Message::Browser(Request::Begin { mut options }))
                if !busy && completed.is_none() =>
            {
                busy = true;
                let setup = setup.clone();
                let proxy = proxy.clone();
                if setup.uninstall {
                    options.dir.clone_from(&setup.dir);
                }
                thread::spawn(move || {
                    let result = setup.run(&options, |progress| {
                        let _ = proxy.send_event(Message::Progress(progress));
                    });
                    let _ = proxy.send_event(Message::Finished(result));
                });
            }
            Event::UserEvent(Message::Probe { revision, result }) => {
                send(&webview, Update::Probe { revision, result })
            }
            Event::UserEvent(Message::Progress(progress)) => {
                send(&webview, Update::Progress { progress })
            }
            Event::UserEvent(Message::Finished(result)) => {
                busy = false;
                match result {
                    Ok(done) => {
                        send(&webview, Update::Complete { path: &done.dir });
                        completed = Some(done);
                    }
                    Err(error) => send(
                        &webview,
                        Update::Error {
                            message: &error,
                            finish: false,
                        },
                    ),
                }
            }
            Event::UserEvent(Message::Browser(Request::Finish { launch })) if !busy => {
                if let Some(done) = &completed {
                    match setup.finish(done, launch) {
                        Ok(()) => *flow = ControlFlow::Exit,
                        Err(error) => send(
                            &webview,
                            Update::Error {
                                message: &error,
                                finish: true,
                            },
                        ),
                    }
                } else if preview.is_some() {
                    *flow = ControlFlow::Exit;
                }
            }
            _ => {}
        }
    });
    drop(webview);
    drop(window);
    drop(context);
    drop(profile);
    close_result
}
