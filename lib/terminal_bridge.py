"""Bridge a real POSIX pseudoterminal to a newline-delimited control pipe."""
import base64
import errno
import fcntl
import json
import os
import pty
import select
import signal
import struct
import sys
import termios

cols, rows = (int(value) for value in sys.argv[1:3])
command = sys.argv[3:]
pid, master = pty.fork()

if pid == 0:
    fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
    os.execvpe(command[0], command, os.environ)

def stop(_signum, _frame):
    raise SystemExit(0)

signal.signal(signal.SIGTERM, stop)
signal.signal(signal.SIGHUP, stop)
pending = b""

try:
    while True:
        readable, _, _ = select.select([0, master], [], [])
        if master in readable:
            try:
                output = os.read(master, 65536)
            except OSError as error:
                if error.errno != errno.EIO:
                    raise
                break
            if not output:
                break
            sys.stdout.buffer.write(output)
            sys.stdout.buffer.flush()

        if 0 in readable:
            data = os.read(0, 65536)
            if not data:
                break
            pending += data
            while b"\n" in pending:
                line, pending = pending.split(b"\n", 1)
                message = json.loads(line)
                if message["type"] == "input":
                    data = memoryview(base64.b64decode(message["data"]))
                    while data:
                        data = data[os.write(master, data):]
                elif message["type"] == "resize":
                    size = struct.pack("HHHH", message["rows"], message["cols"], 0, 0)
                    fcntl.ioctl(master, termios.TIOCSWINSZ, size)
finally:
    os.close(master)
    try:
        os.killpg(pid, signal.SIGHUP)
    except ProcessLookupError:
        pass
    _, status = os.waitpid(pid, 0)

exit_code = os.waitstatus_to_exitcode(status)
sys.exit(exit_code if exit_code >= 0 else 128 - exit_code)
