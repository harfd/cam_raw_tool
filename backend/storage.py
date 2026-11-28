"""Local disk usage and safe cleanup of private job data. User source files are never touched."""
import re
import shutil
import time
from datetime import datetime, timedelta, timezone

from pydantic import Field

from . import film, photoshop
from .models import StrictModel
from .raw_decoder import _preview_lock
from .store import DATA_DIR, JOBS_DIR, LIBRARY_LIMIT, all_jobs, delete_job_record

BUSY_STATUSES = ('queued', 'decoding', 'analyzing', 'refining', 'correcting')
# Rebuilt on demand by raw_decoder.ensure_precision(full=True); the .tmp is a stale partial write.
CACHE_FILES = ('full-srgb-v2.npy', 'full-srgb-v2.tmp')
RESULT_DIRS = ('validation', 'film')
# An upload creates its directory before the database row is saved.
ORPHAN_GRACE_SECONDS = 3600
JOB_ID = re.compile('[a-f0-9]{32}')


class CleanupRequest(StrictModel):
    older_than_days: int | None = Field(default=None, ge=1, le=3650)
    orphans: bool = False


def tree_size(path):
    try:
        if path.is_file():
            return path.stat().st_size
        total = 0
        for item in path.rglob('*'):
            try:
                if item.is_file():
                    total += item.stat().st_size
            except OSError:
                pass
        return total
    except OSError:
        return 0


def busy(job):
    return job['status'] in BUSY_STATUSES or film.busy(job['id']) or photoshop.busy(job['id'])


def job_directory(job_id):
    directory = JOBS_DIR / job_id
    if not JOB_ID.fullmatch(job_id) or directory.resolve().parent != JOBS_DIR.resolve():
        raise ValueError('缓存位置无效，无法删除。')
    return directory


def remove_job(job_id):
    """Delete one job's private copies and record. Callers check busy state under the app lock."""
    directory = job_directory(job_id)
    if directory.exists():
        # On failure (a file held open) the record stays, so the user can retry.
        shutil.rmtree(directory)
    delete_job_record(job_id)


def usage(job_id):
    directory = JOBS_DIR / job_id
    return {'total': tree_size(directory),
            'cache': sum(tree_size(directory / name) for name in CACHE_FILES),
            'results': sum(tree_size(directory / name) for name in RESULT_DIRS)}


def orphans(jobs=None):
    known = {job['id'] for job in (all_jobs() if jobs is None else jobs)}
    now = time.time()
    found = []
    for path in JOBS_DIR.iterdir():
        try:
            if (path.is_dir() and JOB_ID.fullmatch(path.name) and path.name not in known
                    and now - path.stat().st_mtime > ORPHAN_GRACE_SECONDS):
                found.append(path)
        except OSError:
            pass
    return found


def report():
    jobs = all_jobs()
    in_library = {job['id'] for job in jobs[:LIBRARY_LIMIT]}
    entries = [{'id': job['id'], 'filename': job.get('filename', ''), 'created_at': job.get('created_at'),
                'status': job['status'], 'busy': busy(job), 'in_library': job['id'] in in_library, **usage(job['id'])}
               for job in jobs]
    stray = orphans(jobs)
    return {'data_dir': str(DATA_DIR), 'library_limit': LIBRARY_LIMIT, 'jobs': entries,
            'totals': {'jobs': sum(e['total'] for e in entries), 'cache': sum(e['cache'] for e in entries),
                       'results': sum(e['results'] for e in entries),
                       'orphans': sum(tree_size(path) for path in stray), 'orphan_count': len(stray),
                       'engine_cache': tree_size(DATA_DIR / 'film-cache')}}


def clear_caches():
    freed = skipped = 0
    # Holding the decoder lock guarantees no cache is being written while it is removed.
    with _preview_lock:
        for job in all_jobs():
            paths = [JOBS_DIR / job['id'] / name for name in CACHE_FILES]
            present = [path for path in paths if path.is_file()]
            if not present:
                continue
            if busy(job):
                skipped += 1
                continue
            for path in present:
                try:
                    size = path.stat().st_size
                    path.unlink()
                    freed += size
                except FileNotFoundError:
                    pass
                except OSError:
                    # Windows refuses to delete a memory-mapped file still in use.
                    skipped += 1
    return {'freed': freed, 'skipped': skipped}


def created_at(job):
    try:
        value = datetime.fromisoformat(job.get('created_at') or '')
    except ValueError:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def cleanup(request: CleanupRequest):
    deleted, skipped, failed = [], [], []
    freed = orphan_count = 0
    if request.older_than_days is not None:
        cutoff = datetime.now(timezone.utc) - timedelta(days=request.older_than_days)
        for job in all_jobs():
            created = created_at(job)
            if created is None or created >= cutoff:
                continue
            if busy(job):
                skipped.append(job['id'])
                continue
            size = tree_size(JOBS_DIR / job['id'])
            try:
                remove_job(job['id'])
            except (OSError, ValueError):
                failed.append(job['id'])
                continue
            deleted.append(job['id'])
            freed += size
    if request.orphans:
        for path in orphans():
            size = tree_size(path)
            try:
                shutil.rmtree(path)
            except OSError:
                failed.append(path.name)
                continue
            orphan_count += 1
            freed += size
    return {'deleted': deleted, 'skipped': skipped, 'failed': failed, 'orphans_removed': orphan_count, 'freed': freed}
