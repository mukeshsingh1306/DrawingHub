/*
  Complete the single-Drawings cutover after deploying code that no longer
  uses revision, level, file, or workflow tables. Back up the database first.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRANSACTION;

IF EXISTS (
    SELECT 1
    FROM sys.foreign_keys fk
    JOIN sys.tables childTable ON childTable.object_id = fk.parent_object_id
    JOIN sys.tables referencedTable ON referencedTable.object_id = fk.referenced_object_id
    WHERE referencedTable.name IN (
        N'DrawingLevels',
        N'DrawingRevisions',
        N'DrawingFiles',
        N'RevisionWorkflowEvents'
    )
      AND childTable.name NOT IN (
        N'DrawingLevels',
        N'DrawingRevisions',
        N'DrawingFiles',
        N'RevisionWorkflowEvents'
    )
)
    THROW 50010, 'Legacy drawing tables have foreign-key dependents outside the cleanup set.', 1;

IF OBJECT_ID(N'dbo.RevisionWorkflowEvents', N'U') IS NOT NULL
    EXEC(N'DROP TABLE dbo.RevisionWorkflowEvents');

IF OBJECT_ID(N'dbo.DrawingFiles', N'U') IS NOT NULL
    EXEC(N'DROP TABLE dbo.DrawingFiles');

IF OBJECT_ID(N'dbo.DrawingRevisions', N'U') IS NOT NULL
    EXEC(N'DROP TABLE dbo.DrawingRevisions');

IF OBJECT_ID(N'dbo.DrawingLevels', N'U') IS NOT NULL
    EXEC(N'DROP TABLE dbo.DrawingLevels');

COMMIT TRANSACTION;
