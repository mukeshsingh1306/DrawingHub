/*
  Preserve drawing files and metadata as editable revision records.
  Run after 006_allow_projectless_google_accounts.sql and after taking a database backup.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRANSACTION;

IF COL_LENGTH(N'dbo.Drawings', N'FloorLevel') IS NOT NULL
    ALTER TABLE dbo.Drawings ALTER COLUMN FloorLevel NVARCHAR(100) NULL;

UPDATE dbo.Drawings
SET Level = COALESCE(NULLIF(LTRIM(RTRIM(Level)), N''), NULLIF(LTRIM(RTRIM(FloorLevel)), N'')),
    FloorLevel = COALESCE(NULLIF(LTRIM(RTRIM(Level)), N''), NULLIF(LTRIM(RTRIM(FloorLevel)), N'')),
    Revision = COALESCE(NULLIF(LTRIM(RTRIM(Revision)), N''), N'R0');

DECLARE @CreateDrawingVersions BIT = CASE WHEN OBJECT_ID(N'dbo.DrawingVersions', N'U') IS NULL THEN 1 ELSE 0 END;

IF @CreateDrawingVersions = 1
BEGIN
    CREATE TABLE dbo.DrawingVersions (
        DrawingVersionId UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_DrawingVersions_Id DEFAULT NEWID(),
        ProjectId UNIQUEIDENTIFIER NOT NULL,
        DrawingId UNIQUEIDENTIFIER NOT NULL,
        RevisionCode NVARCHAR(30) NOT NULL,
        Title NVARCHAR(250) NOT NULL,
        Description NVARCHAR(2000) NULL,
        Level NVARCHAR(100) NULL,
        Tower NVARCHAR(100) NULL,
        DrawingDate DATE NULL,
        DrawingFilePath NVARCHAR(500) NOT NULL,
        FileName NVARCHAR(255) NOT NULL,
        FileType NVARCHAR(10) NOT NULL,
        FileSize BIGINT NOT NULL,
        IsCurrent BIT NOT NULL CONSTRAINT DF_DrawingVersions_IsCurrent DEFAULT 0,
        UploadedBy UNIQUEIDENTIFIER NULL,
        UploadedAt DATETIME2 NOT NULL,
        CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_DrawingVersions_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL CONSTRAINT DF_DrawingVersions_UpdatedAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT PK_DrawingVersions PRIMARY KEY (DrawingVersionId),
        CONSTRAINT UQ_DrawingVersions_Drawing_Revision UNIQUE (DrawingId, RevisionCode),
        CONSTRAINT FK_DrawingVersions_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(ProjectId),
        CONSTRAINT FK_DrawingVersions_Drawing FOREIGN KEY (DrawingId) REFERENCES dbo.Drawings(DrawingId) ON DELETE CASCADE,
        CONSTRAINT CK_DrawingVersions_FileType CHECK (UPPER(FileType) IN (N'DWG', N'DXF', N'PDF')),
        CONSTRAINT CK_DrawingVersions_FileSize CHECK (FileSize >= 0)
    );

    CREATE UNIQUE INDEX UX_DrawingVersions_Current ON dbo.DrawingVersions(DrawingId) WHERE IsCurrent = 1;
    CREATE INDEX IX_DrawingVersions_Drawing_Created ON dbo.DrawingVersions(DrawingId, CreatedAt DESC);
    INSERT INTO dbo.DrawingVersions
        (DrawingVersionId, ProjectId, DrawingId, RevisionCode, Title, Description, Level, Tower, DrawingDate,
         DrawingFilePath, FileName, FileType, FileSize, IsCurrent, UploadedBy, UploadedAt, CreatedAt, UpdatedAt)
    SELECT NEWID(), d.ProjectId, d.DrawingId,
           COALESCE(NULLIF(LTRIM(RTRIM(d.Revision)), N''), N'R0'),
           d.Title, d.Description, d.Level, d.Tower, d.DrawingDate,
           d.DrawingFilePath, d.FileName, UPPER(d.FileType), d.FileSize, 1,
           d.UploadedBy, d.UploadedAt, d.UpdatedAt, d.UpdatedAt
    FROM dbo.Drawings d
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.DrawingVersions v WHERE v.DrawingId = d.DrawingId
    );
END;

COMMIT TRANSACTION;
