"""Deploy committed FRONTIER releases. The operator configuration stays outside Git."""
import argparse
import contextlib
import datetime
import io
import json
import msvcrt
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
import traceback
import zipfile

FILES = ['engine.js', 'logistics.js', 'modules.js', 'contracts.js', 'planner.js']
NO_WINDOW = subprocess.CREATE_NO_WINDOW
SHA = re.compile(r'[0-9a-f]{40}')
HASH = re.compile(r'[0-9a-f]{64}')
HASH_CODE = (
    "const fs=require('fs');"
    "console.log(require('crypto').createHash('sha256').update("
    + repr(FILES) + ".map(x=>fs.readFileSync('/app/game/'+x,'utf8')).join(String.fromCharCode(10))).digest('hex'));"
)


def run(*args, capture=False, env=None, timeout=600):
    result = subprocess.run([str(x) for x in args], check=True, env=env, timeout=timeout,
                            creationflags=NO_WINDOW,
                            stdout=subprocess.PIPE if capture else sys.stdout, stderr=sys.stderr)
    return result.stdout if capture else None


def output(*args):
    return run(*args, capture=True).decode('utf-8').strip()


def inspect(container, template):
    return output('docker', 'inspect', '--format', template, container)


def atomic_write(path, data):
    temporary = path.with_suffix(path.suffix + '.new')
    temporary.write_bytes(data)
    temporary.replace(path)


@contextlib.contextmanager
def lock(path):
    with path.open('a+b') as handle:
        handle.seek(0)
        try:
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            yield False
            return
        try:
            yield True
        finally:
            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)


def archive(mirror, commit, stage, ambient):
    data = run('git', '--git-dir', mirror, 'archive', '--format=zip', commit, capture=True)
    with zipfile.ZipFile(io.BytesIO(data)) as package:
        for entry in package.infolist():
            if not (stage / entry.filename).resolve().is_relative_to(stage.resolve()):
                raise ValueError('Unsafe release archive path')
        package.extractall(stage)
    if ambient and Path(ambient).is_file():
        shutil.copyfile(ambient, stage / 'game' / 'cabin-ambience.wav')
    (stage / 'game' / 'release.json').write_text(json.dumps({'commit': commit}), encoding='ascii')
    worker = stage / 'game' / 'sw.js'
    if worker.is_file():
        text = worker.read_bytes()
        text, changes = re.subn(rb"(const cacheName\s*=\s*['\"])[^'\"]+",
                                rb'\g<1>frontier-shell-git-' + commit.encode(), text, count=1)
        if changes:
            worker.write_bytes(text)


def read_web(name, path):
    return run('docker', 'exec', name, 'wget', '-qO-', 'http://127.0.0.1:8080/' + path,
               capture=True, timeout=12)


def wait_healthy(web, commit):
    for _ in range(20):
        try:
            if json.loads(read_web(web, 'api/health')).get('ok') and (
                not commit or json.loads(read_web(web, 'release.json')).get('commit') == commit
            ):
                return
        except (ValueError, subprocess.SubprocessError):
            pass
        time.sleep(2)
    raise RuntimeError('Web and API did not report the expected release')


def backup(db, directory, branch, revision):
    directory.mkdir(exist_ok=True)
    stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
    path = directory / f'{branch}-before-{revision[:12]}-{stamp}.dump'
    with path.open('xb') as dump:
        subprocess.run(['docker', 'exec', db, 'sh', '-c',
                        'exec pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"'],
                       check=True, stdout=dump, timeout=180, creationflags=NO_WINDOW)
    with path.open('rb') as dump:
        subprocess.run(['docker', 'exec', '-i', db, 'pg_restore', '-l'],
                       input=dump.read(), stdout=subprocess.DEVNULL, check=True,
                       timeout=180, creationflags=NO_WINDOW)
    # Retain recent automatic checkpoints. Operator backups are stored separately.
    for old in sorted(directory.glob(f'{branch}-before-*.dump'), reverse=True)[10:]:
        old.unlink()


def deploy(root, mirror, branch, config, commit):
    marker = root / f'{branch}.revision'
    last = marker.read_text(encoding='ascii').strip() if marker.is_file() else None
    if last:
        if commit == last:
            return
        run('git', '--git-dir', mirror, 'merge-base', '--is-ancestor', last, commit)
    print(f'{branch}: preparing {commit}', flush=True)
    services = config['containers']
    compose_file = Path(config['compose'])
    overlay = root / f'{branch}.compose.override.yaml'
    previous_overlay = overlay.read_bytes() if overlay.is_file() else None
    compose = ('docker', 'compose', '-f', compose_file)
    active = compose + (('-f', overlay) if previous_overlay is not None else ())
    candidate = compose + ('-f', overlay)
    api_tag, web_tag = (f'frontier-git-{branch}-{service}:{commit}' for service in ('api', 'web'))
    with tempfile.TemporaryDirectory(prefix=branch+'-', dir=root) as work:
        stage = Path(work) / 'source'
        stage.mkdir()
        archive(mirror, commit, stage, config.get('ambient'))
        run('docker', 'build', '-q', '-t', api_tag, '-f', stage/'backend/Dockerfile', stage)
        run('docker', 'build', '-q', '-t', web_tag, '-f', stage/'deploy/web.Dockerfile', stage)
        run('docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'nginx', web_tag, '-t')
        old_hash = output('docker', 'exec', services['api'], 'node', '-e', HASH_CODE)
        new_hash = output('docker', 'run', '--rm', '--network', 'none', api_tag, 'node', '-e', HASH_CODE)
        if not (HASH.fullmatch(old_hash) and HASH.fullmatch(new_hash)):
            raise ValueError('Invalid engine signatures')
        changed = old_hash != new_hash
        network = (json.loads(inspect(services['api'], '{{json .NetworkSettings.Networks}}'))).keys()
        db_networks = json.loads(inspect(services['db'], '{{json .NetworkSettings.Networks}}')).keys()
        common = list(network & db_networks)
        if len(common) != 1:
            raise RuntimeError('Could not identify the private API database network')

        def migrate(mode):
            environment = json.loads(compose_file.read_bytes())['services']['api']['environment']
            env = dict(os.environ, DATABASE_URL=environment['DATABASE_URL'])
            previous = Path(work) / 'previous'
            helper = stage / 'deploy' / 'world.cjs'
            run('docker', 'run', '--rm', '--network', common[0], '-e', 'DATABASE_URL',
                '--mount', f'type=bind,source={previous},target=/previous,readonly',
                '--mount', f'type=bind,source={helper},target=/app/git-world.cjs,readonly',
                api_tag, 'node', 'git-world.cjs', mode, old_hash, env=env)

        if changed:
            run('docker', 'cp', services['api']+':/app/game', Path(work)/'previous')
        backup(services['db'], root/'backups', branch, commit)
        if pause_requested():
            return
        migrated = False
        installed = False
        try:
            if changed:
                run(*active, 'stop', 'api')
                migrate('migrate')
                migrated = True
            atomic_write(overlay, (
                f'services:\n  api:\n    image: {api_tag}\n'
                f'  web:\n    image: {web_tag}\n    volumes: !reset []\n'
            ).encode('ascii'))
            installed = True
            run(*candidate, 'up', '-d', '--no-deps', '--no-build', 'api', 'web')
            wait_healthy(services['web'], commit)
        except Exception:
            if migrated:
                run(*candidate if installed else active, 'stop', 'api')
                migrate('rollback')
            if installed:
                if previous_overlay is None:
                    overlay.unlink()
                else:
                    atomic_write(overlay, previous_overlay)
            if installed or changed:
                run(*active, 'up', '-d', '--no-deps', '--no-build', 'api', 'web')
                wait_healthy(services['web'], last)
            raise
        atomic_write(marker, (commit+'\n').encode('ascii'))
        print(f'{branch}: healthy at {commit}', flush=True)


def pause_requested():
    if Path('C:/WinServer2/startup/maintenance.lock').exists():
        return True
    result = output('powershell.exe', '-NoProfile', '-NonInteractive', '-Command',
                    "(Get-ScheduledTask -TaskName 'R720 Nightly App Backup' -ErrorAction SilentlyContinue).State")
    return result == 'Running'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('config', type=Path)
    parser.add_argument('--branch', choices=['beta', 'main'])
    parser.add_argument('--log', action='store_true')
    args = parser.parse_args()
    settings = json.loads(args.config.read_bytes())
    root = args.config.resolve().parent
    os.environ['GIT_TERMINAL_PROMPT'] = '0'
    os.environ['PATH'] = os.pathsep.join([*settings.get('toolPaths', []), os.environ['PATH']])
    if args.log:
        log = root / 'deploy.log'
        if log.exists() and log.stat().st_size>3*1024*1024:
            log.replace(root/'deploy.previous.log')
        with log.open('a', encoding='utf-8', buffering=1) as stream:
            with contextlib.redirect_stdout(stream), contextlib.redirect_stderr(stream):
                try:
                    poll(root, settings, args.branch)
                except Exception:
                    traceback.print_exc()
                    raise SystemExit(1)
    else:
        poll(root, settings, args.branch)


def poll(root, settings, selected):
    with lock(root/'deploy.lock') as acquired:
        if not acquired or pause_requested():
            return
        mirror = root / 'remote.git'
        if not mirror.exists():
            run('git', 'init', '--bare', mirror)
        refs = ('+refs/heads/beta:refs/heads/beta', '+refs/heads/main:refs/heads/main')
        run('git', '--git-dir', mirror, 'fetch', '--no-tags', settings['repository'], *refs, timeout=90)
        errors = []
        for branch in [selected] if selected else ['beta', 'main']:
            try:
                commit = output('git', '--git-dir', mirror, 'rev-parse', 'refs/heads/'+branch)
                if not SHA.fullmatch(commit):
                    raise ValueError('Invalid branch revision')
                deploy(root, mirror, branch, settings['branches'][branch], commit)
            except Exception as error:
                print(f'{branch}: deployment failed: {error}', flush=True)
                errors.append(branch)
        if errors:
            raise SystemExit(1)


if __name__ == '__main__':
    main()
