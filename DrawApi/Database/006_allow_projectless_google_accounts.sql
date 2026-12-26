/*
  Production migration for Google sign-in and project-less account onboarding.
  Run after migrations 001-005 and take a database backup first.
  Safe to rerun; existing user and project data is preserved.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;

IF OBJECT_ID(N'dbo.Users', N'U') IS NULL
    THROW 51000, 'dbo.Users is missing. Apply the baseline database migrations first.', 1;

IF COL_LENGTH(N'dbo.Users', N'ProjectId') IS NULL
    THROW 51001, 'dbo.Users.ProjectId is missing. Apply migration 003 before this migration.', 1;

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
    EXEC(N'CREATE UNIQUE INDEX UX_Users_GoogleSubject
        ON dbo.Users(GoogleSubject)
        WHERE GoogleSubject IS NOT NULL;');

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'IX_Users_SetupTokenHash'
      AND object_id = OBJECT_ID(N'dbo.Users')
)
    EXEC(N'CREATE INDEX IX_Users_SetupTokenHash
        ON dbo.Users(SetupTokenHash)
        WHERE SetupTokenHash IS NOT NULL;');

IF EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID(N'dbo.Users')
      AND name = N'ProjectId'
      AND is_nullable = 0
)
    ALTER TABLE dbo.Users ALTER COLUMN ProjectId UNIQUEIDENTIFIER NULL;

COMMIT TRANSACTION;

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID(N'dbo.Users')
      AND name = N'ProjectId'
      AND is_nullable = 1
)
    THROW 51002, 'Migration verification failed: dbo.Users.ProjectId is not nullable.', 1;

SELECT
    CAST(1 AS BIT) AS MigrationSucceeded,
    COL_LENGTH(N'dbo.Users', N'GoogleSubject') AS GoogleSubjectMaxLengthBytes,
    COL_LENGTH(N'dbo.Users', N'SetupTokenHash') AS SetupTokenHashMaxLengthBytes,
    COL_LENGTH(N'dbo.Users', N'SetupTokenExpiresAtUtc') AS SetupTokenExpiresAtUtcMaxLengthBytes,
    CAST(1 AS BIT) AS ProjectIdIsNullable;
