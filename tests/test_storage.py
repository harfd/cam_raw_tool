import os
import shutil
import threading
import time
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from fastapi.testclient import TestClient

from backend import main, settings, storage
from backend.store import JOBS_DIR, get_job, save_job

AUTH = {'Authorization': 'Bearer test-session-token'}
METRICS = {'preview_version': 3, 'iso': 100, 'sensor': {'saturated_fraction': 0},
           'preview': {'median_luminance': .1, 'shadow_fraction': .1, 'highlight_fraction': 0}}


def fake_job(days_old=0, status='ready', files=None):
    job_id = uuid4().hex
    directory = JOBS_DIR / job_id
    directory.mkdir()
    for name, size in (files or {}).items():
        path = directory / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b'x' * size)
    created = datetime.now(timezone.utc) - timedelta(days=days_old)
    save_job({'id': job_id, 'filename': job_id[:6] + '.NEF', 'created_at': created.isoformat(), 'status': status,
              'template': dict(main.DEFAULT_TEMPLATE), 'error': None, 'metrics': METRICS})
    return job_id


def orphan(age_seconds):
    path = JOBS_DIR / uuid4().hex
    path.mkdir()
    (path / 'source.NEF').write_bytes(b'o' * 50)
    stamp = time.time() - age_seconds
    os.utime(path, (stamp, stamp))
    return path


def test_ai_request_does_not_block_decoding(monkeypatch):
    started, release = threading.Event(), threading.Event()

    def slow_analysis(job_id, *args):
        started.set()
        release.wait(15)

    monkeypatch.setattr(main, 'analysis_task', slow_analysis)
    monkeypatch.setattr(main, 'decode', lambda path, out: ({'width': 1, 'height': 1}, dict(METRICS), []))
    monkeypatch.setattr(settings, 'api_key', lambda: 'fake-test-key')
    analysing = fake_job()
    imported = None
    client = TestClient(app=main.app, headers=AUTH)
    try:
        assert client.post(f'/api/jobs/{analysing}/analyze', json={}).status_code == 202
        assert started.wait(5)
        response = client.post('/api/jobs', files={'raw': ('next.NEF', b'raw-bytes')})
        assert response.status_code == 202, response.text
        imported = response.json()['id']
        deadline = time.time() + 5
        while time.time() < deadline and get_job(imported)['status'] != 'ready':
            time.sleep(.05)
        # The new photo decodes while the AI request is still waiting on the network.
        assert get_job(imported)['status'] == 'ready'
        assert not release.is_set()
    finally:
        release.set()
        time.sleep(.1)
        storage.remove_job(analysing)
        if imported:
            storage.remove_job(imported)


def test_storage_report_cache_clear_and_cleanup():
    old = fake_job(100, files={'source.NEF': 1000, 'full-srgb-v2.npy': 400, 'validation/a/output.png': 30})
    busy_old = fake_job(100, status='analyzing', files={'source.NEF': 1000, 'full-srgb-v2.npy': 400})
    recent = fake_job(1, files={'source.NEF': 1000, 'full-srgb-v2.npy': 400, 'film/b/state.json': 20})
    stale_orphan, fresh_orphan = orphan(2 * storage.ORPHAN_GRACE_SECONDS), orphan(0)
    client = TestClient(app=main.app, headers=AUTH)
    try:
        report = client.get('/api/storage').json()
        entries = {item['id']: item for item in report['jobs']}
        assert entries[old]['total'] == 1430
        assert entries[old]['cache'] == 400 and entries[old]['results'] == 30
        assert entries[recent]['results'] == 20 and entries[recent]['in_library']
        assert entries[busy_old]['busy'] and not entries[old]['busy']
        assert report['totals']['orphan_count'] >= 1 and report['library_limit'] == 30

        cleared = client.post('/api/storage/cache/clear', json={}).json()
        assert cleared['freed'] >= 800 and cleared['skipped'] >= 1
        assert not (JOBS_DIR / old / 'full-srgb-v2.npy').exists()
        assert not (JOBS_DIR / recent / 'full-srgb-v2.npy').exists()
        assert (JOBS_DIR / busy_old / 'full-srgb-v2.npy').exists()
        assert (JOBS_DIR / recent / 'source.NEF').exists()

        assert client.post('/api/storage/cleanup', json={'older_than_days': 0}).status_code == 422
        result = client.post('/api/storage/cleanup', json={'older_than_days': 30, 'orphans': True}).json()
        assert old in result['deleted'] and busy_old in result['skipped']
        assert recent not in result['deleted'] and result['orphans_removed'] >= 1
        assert get_job(old) is None and not (JOBS_DIR / old).exists()
        assert get_job(busy_old) and get_job(recent)
        assert not stale_orphan.exists() and fresh_orphan.exists()

        # Busy photos cannot be removed one by one either.
        assert client.delete(f'/api/jobs/{busy_old}').status_code == 409
        assert client.delete(f'/api/jobs/{recent}').status_code == 200
        assert get_job(recent) is None
    finally:
        for job_id in (old, busy_old, recent):
            if get_job(job_id):
                storage.remove_job(job_id)
        for path in (stale_orphan, fresh_orphan):
            if path.exists():
                shutil.rmtree(path)
