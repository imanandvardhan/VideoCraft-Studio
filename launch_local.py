"""Start the editor on loopback and open it in the local browser."""
import argparse
import multiprocessing
import socket
import threading
import time
import webbrowser

import uvicorn


def main():
    parser = argparse.ArgumentParser(description="VideoCraft Studio local editor")
    parser.add_argument("--no-browser", action="store_true", help="Print the editor URL without opening it.")
    args = parser.parse_args()

    from server import app

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.bind(("127.0.0.1", 0))
        url = f"http://127.0.0.1:{listener.getsockname()[1]}"
        server = uvicorn.Server(uvicorn.Config(app, http="h11", loop="asyncio", ws="none",
                                                access_log=False, log_level="warning"))

        def open_editor():
            while not server.started and not server.should_exit:
                time.sleep(0.05)
            if server.started:
                print(f"VideoCraft Studio is ready at {url}", flush=True)
                print("Press Ctrl+C to close VideoCraft Studio.", flush=True)
                if not args.no_browser:
                    webbrowser.open(url)

        threading.Thread(target=open_editor, daemon=True).start()
        server.run(sockets=[listener])


if __name__ == "__main__":
    multiprocessing.freeze_support()
    main()
