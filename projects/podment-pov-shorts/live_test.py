"""Two independent paced TCP producers and decoded media assertions."""
import argparse
import json
import math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import socket
import struct
import subprocess as sp
import tempfile
import time

from PIL import Image, ImageDraw

PORT = 49320
HERE = Path(__file__).resolve().parent
tone = b''.join(struct.pack('<h', round(12000 * math.sin(math.pi * i / 24)))
                for i in range(1600))


def produce(game, epoch, start):
    def connect():
        return socket.create_connection(('127.0.0.1', PORT + (not game)), 3)

    sock = connect()
    try:
        for i in range(180):
            delay = 0 if game else .125
            time.sleep(max(0, start + i / 30 + delay - time.monotonic()))
            if not game:
                if 45 <= i < 75:
                    continue  # connected but stalled
                if i == 105:
                    sock.close()
                if 105 <= i < 135:
                    continue
                if i == 135:
                    sock = connect()
            if game and 153 <= i < 168:
                continue
            size = (576, 1024) if game else (448, 252)
            color = 'blue' if game else ('lime' if i < 135 else 'red')
            frame = Image.new('RGB', size, color)
            draw = ImageDraw.Draw(frame)
            draw.rectangle((0, 0, size[0]-1, size[1]-1), outline='white', width=12)
            x = 20 + i * 2
            draw.rectangle((x, 50, x+12, 100), fill='white')
            pts = epoch + i * 1000 / 30 + (0 if game else -6)
            sock.sendall(struct.pack('>d', pts) + frame.tobytes() + (tone if game else b''))
    finally:
        sock.close()


def check(path):
    def decode(*args):
        return sp.check_output(['ffmpeg', '-v', 'error', '-xerror', '-i', path, *args, '-'])

    streams = json.loads(sp.check_output(['ffprobe', '-v', 'error', '-show_streams',
                                         '-of', 'json', path]))['streams']
    assert [s['codec_name'] for s in streams] == ['h264', 'aac']
    assert streams[0]['avg_frame_rate'] == '30/1'
    assert all(abs(float(s['duration']) - 6) < .04 for s in streams)
    audio = decode('-f', 's16le')
    assert max(struct.unpack_from('<1600h', audio, 3200*30)) > 8000
    assert max(map(abs, struct.unpack_from('<1600h', audio, 3200*162))) < 100
    video = decode('-vf', 'scale=360:640', '-pix_fmt', 'rgb24', '-f', 'rawvideo')
    size = 360 * 640 * 3
    assert len(video) == size * 180
    for i, channel in [(30, 1), (60, None), (90, 1), (120, None),
                       (145, 0), (162, None), (175, 0)]:
        im = Image.frombytes('RGB', (360, 640), video[i*size:(i+1)*size])
        pixel = im.getpixel
        if i == 162:
            assert max(pixel((180, 300))) < 35
        else:
            assert pixel((180, 300))[2] > 200
            for x in (38, 321):
                for y in (130, 637):
                    assert min(pixel((x, y))) > 190
            assert min(pixel((49+i, 165))) > 190
        if channel is None:
            assert max(pixel((180, 70))) < 35
        else:
            assert pixel((180, 70))[channel] > 200
            assert min(pixel((81+i, 37))) > 190


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--keep', type=Path, help='new MP4 path outside the repository')
    args = parser.parse_args()
    if args.keep and (args.keep.exists() or args.keep.suffix != '.mp4'):
        parser.error('Choose a new .mp4 file')
    with tempfile.TemporaryDirectory() as tmp:
        path = args.keep or Path(tmp) / 'paced.mp4'
        proc = sp.Popen(['node', HERE / 'live.mjs', path, '6', str(PORT)],
                        stdout=sp.PIPE, text=True)
        try:
            assert {proc.stdout.readline().split()[0] for _ in range(2)} == {'game', 'pov'}
            start, epoch = time.monotonic() + .1, time.time()*1000 + 100
            with ThreadPoolExecutor(2) as pool:
                futures = [pool.submit(produce, game, epoch, start) for game in (True, False)]
                for future in futures:
                    future.result()
            out, _ = proc.communicate(timeout=10)
            assert proc.returncode == 0
            print(out)
            stats = json.loads(out)
            assert stats['sessions'] == {'game': 1, 'pov': 2}
            assert stats['frames'] == 180 and stats['worstSkew'] <= 33.34
            assert stats['elapsedMs'] < 7000
            check(path)
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait()


if __name__ == '__main__':
    main()
