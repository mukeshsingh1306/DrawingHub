/*
  DrawingHub project/user + single drawing refactor.
  Run only after a database backup.
  This migration is non-destructive: legacy drawing tables remain available.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;

BEGIN TRANSACTION;

IF COL_LENGTH(N'dbo.Users', N'ProjectId') IS NULL
    EXEC(N'ALTER TABLE dbo.Users ADD ProjectId UNIQUEIDENTIFIER NULL');

IF COL_LENGTH(N'dbo.Users', N'Name') IS NULL
    EXEC(N'ALTER TABLE dbo.Users ADD Name NVARCHAR(150) NULL');

IF COL_LENGTH(N'dbo.Users', N'UpdatedAt') IS NULL
    EXEC(N'ALTER TABLE dbo.Users ADD UpdatedAt DATETIME2 NULL');

EXEC(N'
    UPDATE u
    SET u.ProjectId = pu.ProjectId,
        u.Name = COALESCE(u.Name, u.DisplayName),
        u.UpdatedAt = COALESCE(u.UpdatedAt, SYSUTCDATETIME())
    FROM dbo.Users u
    OUTER APPLY (
        SELECT TOP (1) pu.ProjectId
        FROM dbo.ProjectUsers pu
        WHERE pu.UserId = u.UserId
          AND pu.Status = ''Active''
        ORDER BY pu.JoinedAtUtc DESC
    ) pu;
');

DECLARE @UsersHaveMissingProject BIT = 0;
EXEC sys.sp_executesql
    N'SELECT @HasMissing = CASE WHEN EXISTS (SELECT 1 FROM dbo.Users WHERE ProjectId IS NULL) THEN 1 ELSE 0 END;',
    N'@HasMissing BIT OUTPUT',
    @HasMissing = @UsersHaveMissingProject OUTPUT;

IF @UsersHaveMissingProject = 1
    THROW 50001, 'Cannot enforce Users.ProjectId: a user has no active project membership.', 1;

EXEC(N'ALTER TABLE dbo.Users ALTER COLUMN ProjectId UNIQUEIDENTIFIER NOT NULL');
EXEC(N'ALTER TABLE dbo.Users ALTER COLUMN Name NVARCHAR(150) NOT NULL');
EXEC(N'ALTER TABLE dbo.Users ALTER COLUMN UpdatedAt DATETIME2 NOT NULL');

IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE name = 'FK_Users_Project'
)
    EXEC(N'ALTER TABLE dbo.Users ADD CONSTRAINT FK_Users_Project
        FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(ProjectId)');

IF COL_LENGTH(N'dbo.Drawings', N'Level') IS NULL
    ALTER TABLE dbo.Drawings ADD Level NVARCHAR(100) NULL;

IF COL_LENGTH(N'dbo.Drawings', N'FloorLevel') IS NULL
    ALTER TABLE dbo.Drawings ADD FloorLevel NVARCHAR(50) NULL;

IF COL_LENGTH(N'dbo.Drawings', N'Tower') IS NULL
    ALTER TABLE dbo.Drawings ADD Tower NVARCHAR(100) NULL;

IF COL_LENGTH(N'dbo.Drawings', N'Revision') IS NULL
    ALTER TABLE dbo.Drawings ADD Revision NVARCHAR(30) NULL;

IF COL_LENGTH(N'dbo.Drawings', N'DrawingDate') IS NULL
    ALTER TABLE dbo.Drawings ADD DrawingDate DATE NULL;

IF COL_LENGTH(N'dbo.Drawings', N'DrawingFilePath') IS NULL
    ALTER TABLE dbo.Drawings ADD DrawingFilePath NVARCHAR(500) NULL;

IF COL_LENGTH(N'dbo.Drawings', N'FileName') IS NULL
    ALTER TABLE dbo.Drawings ADD FileName NVARCHAR(255) NULL;

IF COL_LENGTH(N'dbo.Drawings', N'FileType') IS NULL
    ALTER TABLE dbo.Drawings ADD FileType NVARCHAR(10) NULL;

IF COL_LENGTH(N'dbo.Drawings', N'FileSize') IS NULL
    ALTER TABLE dbo.Drawings ADD FileSize BIGINT NULL;

IF COL_LENGTH(N'dbo.Drawings', N'UploadedBy') IS NULL
    ALTER TABLE dbo.Drawings ADD UploadedBy UNIQUEIDENTIFIER NULL;

IF COL_LENGTH(N'dbo.Drawings', N'UploadedAt') IS NULL
    ALTER TABLE dbo.Drawings ADD UploadedAt DATETIME2 NULL;

IF COL_LENGTH(N'dbo.Drawings', N'UpdatedAt') IS NULL
    ALTER TABLE dbo.Drawings ADD UpdatedAt DATETIME2 NULL;

EXEC(N'
UPDATE d
SET d.Level = COALESCE(d.Level, d.LevelOrLocationCode),
    d.FloorLevel = COALESCE(d.FloorLevel, d.LevelOrLocationCode),
    d.Tower = COALESCE(d.Tower, d.Building),
    d.Revision = COALESCE(d.Revision, r.RevisionCode),
    d.DrawingDate = COALESCE(d.DrawingDate, CAST(d.UpdatedAtUtc AS DATE)),
    d.DrawingFilePath = COALESCE(
        d.DrawingFilePath,
        CASE
            WHEN f.DrawingFileId IS NOT NULL
                THEN f.BlobObjectKey
            ELSE ''legacy-migration/missing-files/'' +
                 CONVERT(NVARCHAR(36), d.ProjectId) + '/' +
                 CONVERT(NVARCHAR(36), d.DrawingId)
        END),
    d.FileName = COALESCE(d.FileName, f.OriginalFileName, ''pending.pdf''),
    d.FileType = UPPER(
        CASE
            WHEN LEFT(LTRIM(RTRIM(COALESCE(d.FileType, f.FileExtension, ''PDF''))), 1) = ''.''
                THEN SUBSTRING(LTRIM(RTRIM(COALESCE(d.FileType, f.FileExtension, ''PDF''))), 2, 10)
            ELSE LTRIM(RTRIM(COALESCE(d.FileType, f.FileExtension, ''PDF'')))
        END),
    d.FileSize = COALESCE(d.FileSize, f.FileSizeBytes, 0),
    d.UploadedBy = COALESCE(d.UploadedBy, d.CreatedByUserId),
    d.UploadedAt = COALESCE(d.UploadedAt, d.CreatedAtUtc),
    d.UpdatedAt = COALESCE(d.UpdatedAt, d.UpdatedAtUtc)
FROM dbo.Drawings d
OUTER APPLY (
    SELECT TOP (1) RevisionCode
    FROM dbo.DrawingRevisions
    WHERE DrawingId = d.DrawingId
    ORDER BY IsCurrent DESC, CreatedAtUtc DESC
) r
OUTER APPLY (
    SELECT TOP (1) DrawingFileId, BlobObjectKey, OriginalFileName, FileExtension, FileSizeBytes
    FROM dbo.DrawingFiles
    WHERE DrawingId = d.DrawingId
    ORDER BY UploadedAtUtc DESC
 ) f;
');

EXEC(N'ALTER TABLE dbo.Drawings ALTER COLUMN DrawingFilePath NVARCHAR(500) NOT NULL');
EXEC(N'ALTER TABLE dbo.Drawings ALTER COLUMN FileName NVARCHAR(255) NOT NULL');
EXEC(N'ALTER TABLE dbo.Drawings ALTER COLUMN FileType NVARCHAR(10) NOT NULL');
EXEC(N'ALTER TABLE dbo.Drawings ALTER COLUMN FileSize BIGINT NOT NULL');
EXEC(N'ALTER TABLE dbo.Drawings ALTER COLUMN UploadedAt DATETIME2 NOT NULL');
EXEC(N'ALTER TABLE dbo.Drawings ALTER COLUMN UpdatedAt DATETIME2 NOT NULL');

IF NOT EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = 'CK_Drawings_FileType'
)
    EXEC(N'ALTER TABLE dbo.Drawings ADD CONSTRAINT CK_Drawings_FileType
        CHECK (UPPER(FileType) IN (''DWG'', ''DXF'', ''PDF''))');

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_Drawings_Project'
      AND object_id = OBJECT_ID(N'dbo.Drawings')
) EXEC(N'CREATE INDEX IX_Drawings_Project ON dbo.Drawings(ProjectId)');

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_Drawings_Project_DrawingNumber'
      AND object_id = OBJECT_ID(N'dbo.Drawings')
) EXEC(N'CREATE INDEX IX_Drawings_Project_DrawingNumber ON dbo.Drawings(ProjectId, DrawingNumber)');

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_Drawings_Project_Level_Tower'
      AND object_id = OBJECT_ID(N'dbo.Drawings')
) EXEC(N'CREATE INDEX IX_Drawings_Project_Level_Tower ON dbo.Drawings(ProjectId, Level, Tower)');

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_Drawings_Project_Revision'
      AND object_id = OBJECT_ID(N'dbo.Drawings')
) EXEC(N'CREATE INDEX IX_Drawings_Project_Revision ON dbo.Drawings(ProjectId, Revision)');

COMMIT TRANSACTION;
