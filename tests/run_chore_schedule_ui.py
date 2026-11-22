"""Run the real-card DOM regressions in installed Chromium, with networking blocked."""
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

chrome = os.environ.get('CHROME') or shutil.which('google-chrome') or '/opt/google/chrome/chrome'
page = Path(__file__).with_name('test_chore_schedule_ui.html').resolve().as_uri()
with tempfile.TemporaryDirectory(prefix='fh-schedule-browser-') as profile:
    result = subprocess.run([chrome, '--headless', '--no-sandbox', '--disable-gpu',
                             '--disable-dev-shm-usage', '--disable-background-networking',
                             '--host-resolver-rules=MAP * ~NOTFOUND', '--no-first-run',
                             '--user-data-dir=' + profile, '--dump-dom', page],
                            capture_output=True, text=True, timeout=45)
    match = re.search(r'<pre id="results">(.*?)</pre>', result.stdout, re.S)
    message = match.group(1) if match else result.stderr[-1500:]
    print(message)
    raise SystemExit(0 if result.returncode == 0 and message.startswith('PASS:') else 1)
