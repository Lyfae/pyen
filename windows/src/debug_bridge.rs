//! Lets the scripts in `checks/` run JavaScript in Lumina's windows. WebKit has no
//! DevTools port like the one WebView2 opens, so debug builds on macOS serve a tiny
//! stand-in on 127.0.0.1:9223. Not compiled into release builds.
//!
//! Every request needs the `x-lumina-debug` header, which a web page cannot send
//! cross-origin, so a browser tab cannot reach this port.
//!
//!   GET  /windows          -> ["studio", "wall-1", ...]
//!   POST /eval/<label>     -> the JSON value of the expression in the body
//!   GET  /shot/<label>     -> a PNG of the page, as WebKit draws it
//!   GET  /window/<label>   -> a PNG of the whole window, native video included

use block2::RcBlock;
use objc2::{msg_send, runtime::AnyObject};
use objc2_app_kit::{NSBitmapImageFileType, NSBitmapImageRep, NSImage};
use objc2_foundation::NSDictionary;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::mpsc::channel;
use std::time::Duration;
use tauri::{AppHandle, Manager};

pub fn start(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let Ok(listener) = TcpListener::bind("127.0.0.1:9223") else {
            crate::store::log("debug bridge: port 9223 is in use");
            return;
        };
        for stream in listener.incoming().flatten() {
            let app = app.clone();
            std::thread::spawn(move || {
                let _ = serve(&app, stream);
            });
        }
    });
}

fn serve(app: &AppHandle, mut stream: TcpStream) -> std::io::Result<()> {
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut line = String::new();
    reader.read_line(&mut line)?;
    let path = line.split_whitespace().nth(1).unwrap_or("").to_string();
    let (mut length, mut allowed) = (0usize, false);
    loop {
        let mut header = String::new();
        reader.read_line(&mut header)?;
        let header = header.trim().to_ascii_lowercase();
        if header.is_empty() {
            break;
        }
        if let Some(v) = header.strip_prefix("content-length:") {
            length = v.trim().parse().unwrap_or(0);
        }
        allowed |= header.starts_with("x-lumina-debug:");
    }
    let mut body = vec![0; length.min(4 << 20)];
    reader.read_exact(&mut body)?;

    let (status, reply) = if !allowed {
        ("403 Forbidden", b"{}".to_vec())
    } else if path == "/windows" {
        let labels: Vec<String> = app.webview_windows().into_keys().collect();
        ("200 OK", serde_json::to_vec(&labels).unwrap_or_default())
    } else if let Some(label) = path.strip_prefix("/window/") {
        match capture(app, label) {
            Some(png) => ("200 OK", png),
            None => ("404 Not Found", b"{}".to_vec()),
        }
    } else if let Some(label) = path.strip_prefix("/shot/") {
        match snapshot(app, label) {
            Some(png) => ("200 OK", png),
            None => ("404 Not Found", b"{}".to_vec()),
        }
    } else {
        let label = path.strip_prefix("/eval/").unwrap_or("");
        match eval(app, label, &String::from_utf8_lossy(&body)) {
            Some(value) => ("200 OK", value.into_bytes()),
            None => ("404 Not Found", b"{}".to_vec()),
        }
    };
    write!(
        stream,
        "HTTP/1.1 {status}\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
        reply.len()
    )?;
    stream.write_all(&reply)
}

fn eval(app: &AppHandle, label: &str, script: &str) -> Option<String> {
    let window = app.get_webview_window(label)?;
    let (tx, rx) = channel();
    window
        .eval_with_callback(script, move |value| {
            let _ = tx.send(value);
        })
        .ok()?;
    rx.recv_timeout(Duration::from_secs(10)).ok()
}

fn snapshot(app: &AppHandle, label: &str) -> Option<Vec<u8>> {
    let window = app.get_webview_window(label)?;
    let (tx, rx) = channel();
    window
        .with_webview(move |webview| {
            let done = RcBlock::new(move |image: *mut NSImage, _error: *mut AnyObject| {
                // SAFETY: WebKit passes a valid image or null.
                let png = unsafe { image.as_ref() }
                    .and_then(|image| image.TIFFRepresentation())
                    .and_then(|tiff| NSBitmapImageRep::imageRepWithData(&tiff))
                    .and_then(|rep| unsafe {
                        rep.representationUsingType_properties(
                            NSBitmapImageFileType::PNG,
                            &NSDictionary::new(),
                        )
                    })
                    .map(|data| data.to_vec());
                let _ = tx.send(png);
            });
            let view = webview.inner() as *mut AnyObject;
            let config: *mut AnyObject = std::ptr::null_mut();
            // SAFETY: `view` is the live WKWebView and this runs on the main thread.
            let _: () = unsafe {
                msg_send![view, takeSnapshotWithConfiguration: config, completionHandler: &*done]
            };
        })
        .ok()?;
    rx.recv_timeout(Duration::from_secs(10)).ok()?
}

/// An app may capture its own windows without the screen recording permission.
#[allow(deprecated)]
fn capture(app: &AppHandle, label: &str) -> Option<Vec<u8>> {
    use objc2_core_graphics::{CGRectNull, CGWindowImageOption, CGWindowListCreateImage, CGWindowListOption};
    let window = app.get_webview_window(label)?;
    let (tx, rx) = channel();
    let target = window.clone();
    window
        .run_on_main_thread(move || {
            let png = target.ns_window().ok().and_then(|raw| {
                // SAFETY: the live NSWindow of `target`, on the main thread.
                let number = unsafe { &*(raw as *const objc2_app_kit::NSWindow) }.windowNumber();
                let image = CGWindowListCreateImage(
                    unsafe { CGRectNull },
                    CGWindowListOption::OptionIncludingWindow,
                    number as u32,
                    CGWindowImageOption::BoundsIgnoreFraming | CGWindowImageOption::NominalResolution,
                )?;
                let rep = NSBitmapImageRep::initWithCGImage(objc2::AnyThread::alloc(), &image);
                // The page's own pictures are sRGB; match them so the two can be compared.
                let rep = rep.bitmapImageRepByConvertingToColorSpace_renderingIntent(
                    &objc2_app_kit::NSColorSpace::sRGBColorSpace(),
                    objc2_app_kit::NSColorRenderingIntent::Default,
                )?;
                let data = unsafe {
                    rep.representationUsingType_properties(NSBitmapImageFileType::PNG, &NSDictionary::new())
                }?;
                Some(data.to_vec())
            });
            let _ = tx.send(png);
        })
        .ok()?;
    rx.recv_timeout(Duration::from_secs(10)).ok()?
}
