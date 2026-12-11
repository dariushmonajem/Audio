import asyncio
import os
import re
import subprocess
import sys

import edge_tts

DEFAULT_VOICE = "fa-IR-DilaraNeural"
MAX_CHUNK = 3000  # characters per request to the TTS service

LATIN = re.compile(r"[A-Za-z]")
PERSIAN = re.compile(r"[\u0600-\u06FF]")


def split_text(text, max_len=MAX_CHUNK):
    """Split text into chunks at sentence boundaries (works for Persian and English)."""
    sentences = re.split(r"(?<=[.!?؟۔])\s+", text)
    chunks, current = [], ""

    for sentence in sentences:
        while len(sentence) > max_len:
            cut = sentence.rfind(" ", 0, max_len)
            cut = cut if cut > 0 else max_len
            if current:
                chunks.append(current)
                current = ""
            chunks.append(sentence[:cut])
            sentence = sentence[cut:].lstrip()

        if len(current) + len(sentence) + 1 > max_len:
            if current:
                chunks.append(current)
            current = sentence
        else:
            current = f"{current} {sentence}".strip()

    if current:
        chunks.append(current)
    return chunks


def segment_by_script(text):
    """Return [(key, text)]: 'en' for runs of Latin-script words, 'fa' for the rest."""
    segments = []
    for token in text.split():
        key = "en" if LATIN.search(token) and not PERSIAN.search(token) else "fa"
        if segments and segments[-1][0] == key:
            segments[-1][1].append(token)
        else:
            segments.append((key, [token]))
    return [(k, " ".join(t)) for k, t in segments]


async def synth(out, text, voice):
    for chunk in split_text(text):
        communicate = edge_tts.Communicate(chunk, voice)
        async for message in communicate.stream():
            if message["type"] == "audio":
                out.write(message["data"])


def synth_espeak(text_file, output_file, espeak_lang):
    """Offline voice via espeak-ng (e.g. Latin). Needs espeak-ng and ffmpeg installed."""
    wav_file = output_file + ".wav"
    subprocess.run(
        ["espeak-ng", "-v", espeak_lang, "-s", "140", "-f", text_file, "-w", wav_file],
        check=True,
    )
    subprocess.run(["ffmpeg", "-y", "-i", wav_file, output_file], check=True, capture_output=True)
    os.remove(wav_file)


async def main():
    if len(sys.argv) < 3:
        print("Usage: worker.py <input.txt> <output.mp3> [voice] [english_voice]")
        sys.exit(1)

    input_file = sys.argv[1]
    output_file = sys.argv[2]
    voice = sys.argv[3] if len(sys.argv) > 3 else DEFAULT_VOICE
    english_voice = sys.argv[4] if len(sys.argv) > 4 else None  # mixed mode if given

    with open(input_file, "r", encoding="utf-8") as f:
        text = f.read().strip()

    if not text:
        print("Input text is empty", file=sys.stderr)
        sys.exit(2)

    if voice.startswith("espeak:"):
        synth_espeak(input_file, output_file, voice.split(":", 1)[1])
        print(f"Audio saved to {output_file}")
        return

    # MP3 data can be concatenated, so everything is appended to one file
    with open(output_file, "wb") as out:
        if english_voice:
            for key, part in segment_by_script(text):
                await synth(out, part, english_voice if key == "en" else voice)
        else:
            await synth(out, text, voice)

    print(f"Audio saved to {output_file}")


if __name__ == "__main__":
    asyncio.run(main())
    
