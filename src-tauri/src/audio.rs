use rodio::{Decoder, OutputStream, Sink};
use std::io::Cursor;

const SOUND_BYTES: &[u8] = include_bytes!("../assets/notification-sound.mp3");

pub fn play_notification_sound() {
    std::thread::spawn(|| {
        let Ok((_stream, stream_handle)) = OutputStream::try_default() else {
            return;
        };
        let Ok(sink) = Sink::try_new(&stream_handle) else {
            return;
        };
        let Ok(source) = Decoder::new(Cursor::new(SOUND_BYTES)) else {
            return;
        };
        sink.append(source);
        sink.sleep_until_end();
    });
}

pub fn try_verify_audio_decode() -> Result<(), String> {
    Decoder::new(Cursor::new(SOUND_BYTES))
        .map(|_| ())
        .map_err(|e| format!("failed to decode embedded notification sound: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_mp3_decodes_cleanly() {
        assert!(try_verify_audio_decode().is_ok());
    }
}
