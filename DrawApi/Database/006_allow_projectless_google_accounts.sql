SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRANSACTION;

IF COL_LENGTH(N'dbo.Users', N'GoogleSubject') IS NULL
    ALTER TABLE dbo.Users ADD GoogleSubject NVARCHAR(255) NULL;

IF COL_LENGTH(N'dbo.Users', N'SetupTokenHash') IS NULL
    ALTER TABLE dbo.Users ADD SetupTokenHash CHAR(64) NULL;

IF COL_LENGTH(N'dbo.Users', N'SetupTokenExpiresAtUtc') IS NULL
    ALTER TABLE dbo.Users ADD SetupTokenExpiresAtUtc DATETIME2 NULL;

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'UX_Users_GoogleSubject'
      AND object_id = OBJECT_ID(N'dbo.Users')
)
    CREATE UNIQUE INDEX UX_Users_GoogleSubject
        ON dbo.Users(GoogleSubject)
        WHERE GoogleSubject IS NOT NULL;

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'IX_Users_SetupTokenHash'
      AND object_id = OBJECT_ID(N'dbo.Users')
)
    CREATE INDEX IX_Users_SetupTokenHash
        ON dbo.Users(SetupTokenHash)
        WHERE SetupTokenHash IS NOT NULL;

IF EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID(N'dbo.Users')
      AND name = N'ProjectId'
      AND is_nullable = 0
)
    ALTER TABLE dbo.Users ALTER COLUMN ProjectId UNIQUEIDENTIFIER NULL;

COMMIT TRANSACTION;
