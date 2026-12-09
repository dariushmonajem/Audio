# import sys

# import os
# import aiohttp
# from pylance import async


# from pipecat.services.piper.tts import PiperHttpTTSService

# if len(sys.argv) < 3:
#     print("Usage: worker.py <input.txt> <output.wav>")
#     sys.exit(1)

# input_file = sys.argv[1]
# output_file = sys.argv[2]

# # خواندن متن از فایل
# with open(input_file, 'r', encoding='utf-8') as f:
#     text = f.read()

# # مسیر مدل Piper
# model_path = os.path.join(os.path.dirname(__file__), '../models/en_US-ljspeech-high.onnx')

# # اجرای Piper
# cmd = ['python', '-m', 'piper', '--model', model_path, '--output_file', output_file]
# result = subprocess.run(cmd, input=text.encode('utf-8'), capture_output=True)

# if result.returncode != 0:
#     print(f"Error: {result.stderr.decode()}")
#     sys.exit(1)

# print(f"✅ Audio saved to {output_file}")



#  aiohttp.ClientSession() as session:
#     tts = PiperHttpTTSService(
#         base_url="http://localhost:5000",
#         aiohttp_session=session,
#         settings=PiperHttpTTSService.Settings(
#             voice="en_US-ryan-high",
#         ),
#     )
import sys
import asyncio
import edge_tts

async def main():
    if len(sys.argv) < 3:
        print("Usage: worker.py <input.txt> <output.wav> [voice]")
        sys.exit(1)

    input_file = sys.argv[1]
    output_file = sys.argv[2]
    voice = sys.argv[3] if len(sys.argv) > 3 else "en-US-JennyNeural"

    # خواندن متن
    with open(input_file, 'r', encoding='utf-8') as f:
        text = f.read()

    # تبدیل به صدا
    communicate = edge_tts.Communicate(text, voice)
    await communicate.save(output_file)
    print(f"✅ Audio saved to {output_file}")

if __name__ == "__main__":
    asyncio.run(main())