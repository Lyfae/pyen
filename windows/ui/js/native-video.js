// The page's side of the macOS video player (src/platform/macos/native_video.rs).
// AVPlayer costs far less power than a <video>, so the renderer uses it whenever it can
// do what the wallpaper asks for.

const READY_POLL_MS = 40;
const READY_TIMEOUT_MS = 8000;
let nextId = 1;

/// True when a filter is needed, which only the web engine can draw.
export function hasColourEdit(a) {
  return !!a.grayscale || Math.abs((a.saturation ?? 1) - 1) > 0.01 || Math.abs(a.hue ?? 0) > 0.5;
}

/// True when AVPlayer can show this assignment exactly as the web engine would.
export function canPlayNatively(a) {
  // A GIF has no video settings to honour. It plays from a converted copy (gif_video.rs).
  if (a.mediaType === 'animatedImage') return /\.gif$/i.test(a.filePath || '') && !hasColourEdit(a);
  return (
    a.mediaType === 'video' &&
    /\.(mp4|m4v|mov)$/i.test(a.filePath || '') &&
    (a.loopMode ?? 'loop') === 'loop' &&
    !(a.useStaticVideoFrame && a.videoFrameTime != null) &&
    !a.loopFadeEnabled &&
    !hasColourEdit(a)
  );
}

/// True once the app holds a video copy of the GIF. Without `convert` it only looks;
/// with it, the app makes the copy first, and false means it cannot.
export function gifVideo(invoke, path, convert) {
  return invoke('gif_video', { path, convert }).catch(() => false);
}

export class NativeVideo {
  /// `at` is the first frame in seconds (past the end it wraps); `fraction` (0..1 of the length) wins if given.
  constructor(invoke, path, at, fraction) {
    this.invoke = invoke;
    this.id = nextId++;
    this.look = null;
    this.sent = '';
    this.queue = Promise.resolve();
    this.send('load', { path, at, fraction });
  }

  /// Requests go out one at a time, so they arrive in the order they were made.
  send(op, args = {}) {
    const run = () => this.invoke('native_video', { op: { op, id: this.id, ...args } });
    const reply = this.queue.then(run, run);
    this.queue = reply.catch(() => {});
    return reply;
  }

  quietly(op, args) {
    this.send(op, args).catch(() => {});
  }

  /// Resolves to the status once the first frame can be shown, or null if it never can.
  async ready() {
    const deadline = performance.now() + READY_TIMEOUT_MS;
    while (performance.now() < deadline) {
      const status = await this.status();
      if (status.state === 'ready') return status;
      if (status.state !== 'loading') return null;
      await new Promise((resolve) => setTimeout(resolve, READY_POLL_MS));
    }
    return null;
  }

  status() {
    return this.send('status').catch(() => ({ state: 'failed', time: 0, duration: 0 }));
  }

  /// `force` re-sends an unchanged look, for when the player may have stopped by itself.
  update(look, force = false) {
    const key = JSON.stringify(look);
    if (key === this.sent && !force) return;
    this.sent = key;
    this.look = look;
    this.quietly('update', { look });
  }

  pause() {
    if (this.look) this.update({ ...this.look, paused: true });
  }

  fade(visible, seconds, easing) {
    this.quietly('fade', { visible, seconds, easing });
  }

  seek(seconds) {
    this.quietly('seek', { seconds });
  }

  dispose() {
    this.quietly('unload');
  }
}

/// Has the app run `retry` in this page. WebKit treats that like a click.
export function requestPlay(invoke) {
  return (retry) => {
    (window.__luminaRetries ||= []).push(retry);
    invoke('allow_playback').catch(() => {});
  };
}
