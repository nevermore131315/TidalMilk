//! Audio tap for the MilkDrop visualizer.
//!
//! The audio threads hand over a copy of the samples they are about to play,
//! together with the moment those samples will be heard. The page asks for "what
//! is audible right now" once per frame. Nothing here touches the samples on
//! their way to the DAC, so bit-perfect output stays bit-perfect.
//!
//! The tap is idle unless the page has asked for a frame recently, so playback
//! with the visualizer off pays for one atomic load per buffer.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

/// Samples per channel in one frame: Butterchurn's FFT size.
pub const FRAME_SAMPLES: usize = 1024;
/// How long the tap keeps copying after the page last asked for a frame.
const IDLE_AFTER_MS: u64 = 2_000;
/// Audio already heard that is kept, enough for one frame at any rate.
const KEEP_PAST: Duration = Duration::from_millis(250);
/// Upper bound on buffered audio, should a clock ever go wrong.
const MAX_SEGMENTS: usize = 2_048;
/// A gap shorter than this between two buffers is timing jitter, not silence.
const JITTER: Duration = Duration::from_millis(60);
/// Unsigned 8-bit silence, as the Web Audio byte data uses it.
const SILENCE: u8 = 128;

struct Segment {
    start: Instant,
    rate: u32,
    left: Vec<u8>,
    right: Vec<u8>,
}

impl Segment {
    fn end(&self) -> Instant {
        self.start + Duration::from_secs_f64(self.left.len() as f64 / self.rate as f64)
    }
}

#[derive(Default)]
struct Ring {
    segments: VecDeque<Segment>,
}

impl Ring {
    fn push(&mut self, segment: Segment, now: Instant) {
        // A seek or a new track replaces audio that was queued but never heard.
        while self
            .segments
            .back()
            .is_some_and(|last| last.start >= segment.start)
        {
            self.segments.pop_back();
        }
        self.segments.push_back(segment);
        while self.segments.len() > MAX_SEGMENTS
            || self
                .segments
                .front()
                .is_some_and(|first| first.end() + KEEP_PAST < now)
        {
            self.segments.pop_front();
        }
    }

    /// The `FRAME_SAMPLES` samples per channel that end at `now`, left then
    /// right. Silence when nothing is playing.
    fn frame(&self, now: Instant) -> Vec<u8> {
        let mut out = vec![SILENCE; FRAME_SAMPLES * 2];
        let Some(index) = self.segments.iter().rposition(|s| s.start <= now) else {
            return out;
        };
        let current = &self.segments[index];
        if now > current.end() + JITTER {
            return out;
        }
        let elapsed = now.duration_since(current.start).as_secs_f64();
        let mut end = ((elapsed * current.rate as f64) as usize).min(current.left.len());
        let mut filled = FRAME_SAMPLES;
        for i in (0..=index).rev() {
            let segment = &self.segments[i];
            if i != index {
                end = segment.left.len();
            }
            let take = end.min(filled);
            let from = end - take;
            out[filled - take..filled].copy_from_slice(&segment.left[from..end]);
            out[FRAME_SAMPLES + filled - take..FRAME_SAMPLES + filled]
                .copy_from_slice(&segment.right[from..end]);
            filled -= take;
            if filled == 0 {
                break;
            }
        }
        out
    }
}

struct Tap {
    epoch: Instant,
    /// Milliseconds since `epoch` of the last request, plus one; 0 = never.
    last_request: AtomicU64,
    ring: Mutex<Ring>,
}

impl Tap {
    fn new() -> Self {
        Self {
            epoch: Instant::now(),
            last_request: AtomicU64::new(0),
            ring: Mutex::default(),
        }
    }

    fn wanted(&self) -> bool {
        let last = self.last_request.load(Ordering::Relaxed);
        last != 0 && self.epoch.elapsed().as_millis() as u64 + 1 - last < IDLE_AFTER_MS
    }

    fn request(&self) -> Vec<u8> {
        self.last_request
            .store(self.epoch.elapsed().as_millis() as u64 + 1, Ordering::Relaxed);
        self.ring
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .frame(Instant::now())
    }
}

fn tap() -> &'static Tap {
    static TAP: OnceLock<Tap> = OnceLock::new();
    TAP.get_or_init(Tap::new)
}

/// Whether anyone is watching. Check before preparing arguments for [`push`].
pub fn wanted() -> bool {
    tap().wanted()
}

/// Copies interleaved PCM that will start being heard `delay` from now.
pub fn push(data: &[u8], format: &str, rate: u32, channels: u32, delay: Duration) {
    let now = Instant::now();
    let Some(segment) = segment_from(data, format, rate, channels, now + delay) else {
        return;
    };
    tap()
        .ring
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .push(segment, now);
}

fn sample_at(bytes: &[u8], format: &str) -> f32 {
    match format {
        "S16LE" => i16::from_le_bytes([bytes[0], bytes[1]]) as f32 / 32_768.0,
        "S24LE" => {
            (i32::from_le_bytes([0, bytes[0], bytes[1], bytes[2]]) >> 8) as f32 / 8_388_608.0
        }
        "S24_32LE" => {
            // The top byte is padding, so the sign comes from bit 23.
            (i32::from_le_bytes([0, bytes[0], bytes[1], bytes[2]]) >> 8) as f32 / 8_388_608.0
        }
        "S32LE" => {
            i32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) as f32 / 2_147_483_648.0
        }
        "F32LE" => f32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]),
        _ => 0.0,
    }
}

fn to_byte(sample: f32) -> u8 {
    (128.0 + sample * 128.0).round().clamp(0.0, 255.0) as u8
}

/// Reduces hi-res rates to 44.1 or 48 kHz: Butterchurn places its bass, mid and
/// treble bands for that range, so 192 kHz audio would all land in "bass".
fn segment_from(
    data: &[u8],
    format: &str,
    rate: u32,
    channels: u32,
    start: Instant,
) -> Option<Segment> {
    let width = match format {
        "S16LE" => 2,
        "S24LE" => 3,
        "S24_32LE" | "S32LE" | "F32LE" => 4,
        _ => return None,
    };
    if rate == 0 || channels == 0 {
        return None;
    }
    let frame = width * channels as usize;
    let step = (rate / 44_100).max(1) as usize;
    let right_at = if channels > 1 { width } else { 0 };
    let count = data.len() / (frame * step);
    if count == 0 {
        return None;
    }
    let mut left = Vec::with_capacity(count);
    let mut right = Vec::with_capacity(count);
    for group in data.chunks_exact(frame * step) {
        let (mut l, mut r) = (0.0, 0.0);
        for f in group.chunks_exact(frame) {
            l += sample_at(f, format);
            r += sample_at(&f[right_at..], format);
        }
        left.push(to_byte(l / step as f32));
        right.push(to_byte(r / step as f32));
    }
    Some(Segment {
        start,
        rate: rate / step as u32,
        left,
        right,
    })
}

/// Left then right channel, `FRAME_SAMPLES` unsigned bytes each.
#[tauri::command]
pub fn visualizer_frame() -> tauri::ipc::Response {
    tauri::ipc::Response::new(tap().request())
}

#[cfg(test)]
pub fn request_for_test() -> Vec<u8> {
    tap().request()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn constant(start: Instant, value: u8, samples: usize) -> Segment {
        Segment {
            start,
            rate: 48_000,
            left: vec![value; samples],
            right: vec![value.wrapping_add(1); samples],
        }
    }

    #[test]
    fn every_format_reads_the_same_half_scale_sample() {
        let start = Instant::now();
        let cases: [(&str, Vec<u8>); 5] = [
            ("S16LE", (-16_384i16).to_le_bytes().to_vec()),
            ("S24LE", (-4_194_304i32).to_le_bytes()[..3].to_vec()),
            // Padding left at zero, as some decoders write it.
            ("S24_32LE", {
                let mut b = (-4_194_304i32).to_le_bytes().to_vec();
                b[3] = 0;
                b
            }),
            ("S32LE", (-1_073_741_824i32).to_le_bytes().to_vec()),
            ("F32LE", (-0.5f32).to_le_bytes().to_vec()),
        ];
        for (format, sample) in cases {
            let stereo = [sample.clone(), sample].concat();
            let s = segment_from(&stereo, format, 44_100, 2, start).unwrap();
            assert_eq!((s.left[0], s.right[0]), (64, 64), "{format}");
        }
    }

    #[test]
    fn hi_res_is_reduced_to_a_rate_butterchurn_expects() {
        let start = Instant::now();
        for (rate, expected) in [
            (44_100, 44_100),
            (48_000, 48_000),
            (96_000, 48_000),
            (176_400, 44_100),
            (192_000, 48_000),
        ] {
            let second = vec![0u8; rate as usize * 4];
            let s = segment_from(&second, "S16LE", rate, 2, start).unwrap();
            assert_eq!(s.rate, expected);
            assert_eq!(s.end().duration_since(start).as_millis(), 1_000);
        }
    }

    #[test]
    fn mono_fills_both_channels_and_unknown_formats_are_skipped() {
        let start = Instant::now();
        let s = segment_from(&16_384i16.to_le_bytes(), "S16LE", 44_100, 1, start).unwrap();
        assert_eq!((s.left[0], s.right[0]), (192, 192));
        assert!(segment_from(&[0; 8], "F64LE", 44_100, 1, start).is_none());
    }

    #[test]
    fn a_frame_ends_at_what_is_audible_now_and_spans_buffers() {
        let t0 = Instant::now();
        let mut ring = Ring::default();
        ring.push(constant(t0, 10, 4_800), t0);
        ring.push(constant(t0 + Duration::from_millis(100), 20, 4_800), t0);
        // 10 ms into the second buffer: its first 480 samples, the rest before.
        let f = ring.frame(t0 + Duration::from_millis(110));
        assert_eq!(f.len(), FRAME_SAMPLES * 2);
        let fresh = f[..FRAME_SAMPLES].iter().filter(|&&b| b == 20).count();
        assert!((478..=481).contains(&fresh), "{fresh}");
        assert_eq!(f[0], 10);
        assert_eq!(f[FRAME_SAMPLES], 11);
    }

    #[test]
    fn audio_still_in_the_dac_buffer_is_not_shown_early() {
        let t0 = Instant::now();
        let mut ring = Ring::default();
        ring.push(constant(t0 + Duration::from_millis(500), 10, 4_800), t0);
        assert!(ring.frame(t0).iter().all(|&b| b == SILENCE));
    }

    #[test]
    fn silence_after_playback_stops() {
        let t0 = Instant::now();
        let mut ring = Ring::default();
        ring.push(constant(t0, 10, 4_800), t0);
        let f = ring.frame(t0 + Duration::from_secs(1));
        assert!(f.iter().all(|&b| b == SILENCE));
    }

    #[test]
    fn a_seek_replaces_audio_that_was_never_heard() {
        let t0 = Instant::now();
        let mut ring = Ring::default();
        for i in 0..5 {
            ring.push(constant(t0 + Duration::from_millis(100 * i), 10, 4_800), t0);
        }
        ring.push(constant(t0 + Duration::from_millis(150), 99, 4_800), t0);
        assert_eq!(ring.segments.len(), 3);
        let f = ring.frame(t0 + Duration::from_millis(200));
        assert_eq!(f[FRAME_SAMPLES - 1], 99);
    }

    #[test]
    fn heard_audio_is_dropped() {
        let t0 = Instant::now();
        let mut ring = Ring::default();
        for i in 0..100 {
            let at = t0 + Duration::from_millis(100 * i);
            ring.push(constant(at, 10, 4_800), at);
        }
        assert!(ring.segments.len() < 6, "{}", ring.segments.len());
    }

    #[test]
    fn the_tap_is_idle_until_a_frame_is_asked_for() {
        let tap = Tap::new();
        assert!(!tap.wanted());
        assert_eq!(tap.request().len(), FRAME_SAMPLES * 2);
        assert!(tap.wanted());
    }
}
