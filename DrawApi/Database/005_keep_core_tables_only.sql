/*
  Keep only Users, Projects, and Drawings after deploying the core-only API.
  Back up the database before running this destructive cleanup.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.Users', N'U') IS NULL
   OR OBJECT_ID(N'dbo.Projects', N'U') IS NULL
   OR OBJECT_ID(N'dbo.Drawings', N'U') IS NULL
    THROW 50020, 'The required Users, Projects, and Drawings tables must exist.', 1;

IF COL_LENGTH(N'dbo.Users', N'ProjectId') IS NULL
    THROW 50021, 'Users.ProjectId is required before removing ProjectUsers.', 1;

IF EXISTS (SELECT 1 FROM dbo.Users WHERE ProjectId IS NULL)
    THROW 50022, 'Every user must have a project before removing ProjectUsers.', 1;

IF EXISTS (
    SELECT 1
    FROM sys.foreign_keys fk
    JOIN sys.tables childTable ON childTable.object_id = fk.parent_object_id
    JOIN sys.tables referencedTable ON referencedTable.object_id = fk.referenced_object_id
    WHERE referencedTable.name IN (
        N'ProjectUsers',
        N'Invitations',
        N'ProjectSitePhotos',
        N'AuditLogs'
    )
      AND childTable.name NOT IN (
        N'ProjectUsers',
        N'Invitations',
        N'ProjectSitePhotos',
        N'AuditLogs'
    )
)
    THROW 50023, 'A table outside the cleanup set references a table scheduled for removal.', 1;

IF OBJECT_ID(N'dbo.Invitations', N'U') IS NOT NULL
    EXEC(N'DROP TABLE dbo.Invitations');

IF OBJECT_ID(N'dbo.ProjectSitePhotos', N'U') IS NOT NULL
    EXEC(N'DROP TABLE dbo.ProjectSitePhotos');

IF OBJECT_ID(N'dbo.AuditLogs', N'U') IS NOT NULL
    EXEC(N'DROP TABLE dbo.AuditLogs');

IF OBJECT_ID(N'dbo.ProjectUsers', N'U') IS NOT NULL
    EXEC(N'DROP TABLE dbo.ProjectUsers');

IF EXISTS (
    SELECT 1
    FROM sys.tables
    WHERE schema_id = SCHEMA_ID(N'dbo')
      AND name NOT IN (N'Users', N'Projects', N'Drawings')
)
    THROW 50024, 'Unexpected dbo tables remain; review them before completing the core-only cleanup.', 1;

COMMIT TRANSACTION;
