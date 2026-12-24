# Refactor Deployment Runbook

## 1. Fresh backup before cleanup

Create and verify a fresh complete backup immediately before running either
destructive table cleanup. Do not rely only on the earlier backups:

```sql
BACKUP DATABASE [DrawHub]
TO DISK = '/var/opt/mssql/backups/DrawHub-before-three-table-cleanup.bak'
WITH COPY_ONLY, CHECKSUM, COMPRESSION, STATS = 10;

RESTORE VERIFYONLY
FROM DISK = '/var/opt/mssql/backups/DrawHub-before-three-table-cleanup.bak'
WITH CHECKSUM;
```

## 2. Apply the single-drawing migration

Run `003_refactor_project_single_drawing.sql`.

It adds project/user and single-drawing fields and maps the latest legacy revision
and file metadata into `Drawings`.
Existing `DrawingFiles.BlobObjectKey` values are preserved as drawing file paths.
Drawings without a legacy file record receive a `legacy-migration/missing-files/`
marker path and `pending.pdf` metadata; these are placeholders, not downloadable
files, and must be replaced with actual uploaded files before users download them.

## 3. Deploy the core-table application

Deploy API and clients that use only `Users`, `Projects`, and `Drawings`.
Each user is associated with one project through `Users.ProjectId`; member
management and invitations are not available. The current revision and level
remain as fields on each `Drawings` row.

## 4. Drop legacy tables

After application validation, run `004_drop_legacy_drawing_tables.sql`.
This permanently removes the legacy revision history, level rows, file metadata,
and workflow events from the live database.

## 5. Seed and remove non-core tables

Run `002_seed_drawinghub.sql` after `003` so seed data uses the single-row
schema. Then run `005_keep_core_tables_only.sql` to remove `ProjectUsers`,
`Invitations`, `ProjectSitePhotos`, and `AuditLogs`. The verified backup is the
recovery copy.

For a complete local setup, run the scripts in this order: `001`, `003`, `004`,
`002`, then `005`.

## 6. Verify

```sql
SELECT COL_LENGTH('dbo.Users','ProjectId'), COL_LENGTH('dbo.Users','Name');
SELECT COL_LENGTH('dbo.Drawings','DrawingFilePath'), COL_LENGTH('dbo.Drawings','Level');
SELECT COUNT(*) FROM dbo.Users WHERE ProjectId IS NULL;
SELECT COUNT(*) FROM dbo.Drawings WHERE DrawingFilePath IS NULL;
SELECT name FROM sys.tables
WHERE schema_id = SCHEMA_ID('dbo')
  AND name NOT IN ('Users','Projects','Drawings');
```

The user and drawing null counts should be zero; the final table query should return no rows.
