# InterviewX AI — PostgreSQL Backup & Recovery Procedures

## Backup Architecture

Database backups use native PostgreSQL `pg_dump --format=custom --no-owner --no-privileges` stored under `PRIVATE_STORAGE_ROOT/backups/` (outside Git and outside public media routes) with SHA-256 checksums recorded in `saas_database_backup_records`.

## Creating & Verifying Backups

### CLI Scripts
- **Windows PowerShell**:
  ```powershell
  .\scripts\backup_postgres.ps1
  .\scripts\backup_postgres.ps1 -VerifyIsolatedRestore
  ```
- **Linux/macOS**:
  ```bash
  ./scripts/backup_postgres.sh
  ./scripts/backup_postgres.sh --isolated-restore
  ```

### Django Management Command
```bash
python manage.py backup_database --verify
python manage.py backup_database --verify --verify-isolated-restore
```

### Super Admin Console UI
Navigate to `/admin/audit-logs` (as `super_admin`) to trigger on-demand dumps and run SHA-256 + `pg_restore --list` verification.

## Verification Behavior
1. Recomputes SHA-256 digest and compares against recorded checksum.
2. Validates custom archive table of contents via `pg_restore --list`.
3. When `--isolated-restore` / `test_isolated_restore=True` is requested, creates a temporary throwaway database (`interviewx_verify_<hex>`), restores into it, checks table readability, and drops the temporary database inside `finally:`. Existing `interviewx_db` is never dropped or overwritten during verification.

## Disaster Recovery (Full Restore)
To restore onto a fresh host:
```bash
createdb -U interviewx_user interviewx_db
pg_restore --no-owner --no-privileges -U interviewx_user -d interviewx_db <backup_file.dump>
python manage.py migrate
```
