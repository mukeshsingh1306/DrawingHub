SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;

BEGIN TRANSACTION;

DECLARE @UserId UNIQUEIDENTIFIER = '10000000-0000-0000-0000-000000000001';
DECLARE @ProjectId UNIQUEIDENTIFIER = '20000000-0000-0000-0000-000000000001';
DECLARE @DrawingId UNIQUEIDENTIFIER = '30000000-0000-0000-0000-000000000001';
DECLARE @RevisionR0 UNIQUEIDENTIFIER = '40000000-0000-0000-0000-000000000001';
DECLARE @RevisionR1 UNIQUEIDENTIFIER = '40000000-0000-0000-0000-000000000002';
DECLARE @DrawingFileId UNIQUEIDENTIFIER = '50000000-0000-0000-0000-000000000001';
DECLARE @PhotoId UNIQUEIDENTIFIER = '60000000-0000-0000-0000-000000000001';

IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE UserId = @UserId)
BEGIN
    INSERT dbo.Users (
        UserId, Email, NormalizedEmail, PhoneNumber, NormalizedPhoneNumber,
        DisplayName, EmailVerifiedAtUtc, IsActive, CreatedAtUtc
    )
    VALUES (
        @UserId, 'demo.user@example.com', 'DEMO.USER@EXAMPLE.COM', '+91-9000000001', '+919000000001',
        'Demo Project Administrator', SYSUTCDATETIME(), 1, SYSUTCDATETIME()
    );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.Projects WHERE ProjectId = @ProjectId)
BEGIN
    INSERT dbo.Projects (
        ProjectId, ProjectCode, Name, Description, AddressLine1, City, State, PostalCode, Country,
        Latitude, Longitude, ContactPersonName, ContactEmail, ContactPhone, Status,
        CreatedAtUtc, UpdatedAtUtc, CreatedByUserId
    )
    VALUES (
        @ProjectId, 'DH-001', 'DrawingHub Demo Tower', 'Dummy construction project for local development.',
        '100 Innovation Road', 'Pune', 'Maharashtra', '411001', 'India',
        18.520430, 73.856743, 'Asha Sharma', 'asha.sharma@example.com', '+91-9000000011',
        'Active', SYSUTCDATETIME(), SYSUTCDATETIME(), @UserId
    );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.ProjectUsers WHERE ProjectId = @ProjectId AND UserId = @UserId)
BEGIN
    INSERT dbo.ProjectUsers (
        ProjectId, UserId, Role, Status, InvitedByUserId, InvitedAtUtc, JoinedAtUtc,
        CanUpload, CanReview, CanApprove, CanReleaseGfc, CanDownload
    )
    VALUES (
        @ProjectId, @UserId, 'ProjectAdmin', 'Active', @UserId, SYSUTCDATETIME(), SYSUTCDATETIME(),
        1, 1, 1, 1, 1
    );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.Invitations WHERE ProjectId = @ProjectId AND Email = 'architect@example.com')
BEGIN
    INSERT dbo.Invitations (
        ProjectId, Email, Role, TokenHash, ExpiresAtUtc, InvitedByUserId
    )
    VALUES (
        @ProjectId, 'architect@example.com', 'Architect',
        REPLICATE('A', 64), DATEADD(day, 7, SYSUTCDATETIME()), @UserId
    );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.ProjectSitePhotos WHERE SitePhotoId = @PhotoId)
BEGIN
    INSERT dbo.ProjectSitePhotos (
        SitePhotoId, ProjectId, BlobObjectKey, OriginalFileName, ContentType, FileSizeBytes,
        Sha256, UploadedByUserId, UploadedAtUtc
    )
    VALUES (
        @PhotoId, @ProjectId, 'projects/DH-001/photos/site-front.jpg', 'site-front.jpg',
        'image/jpeg', 1048576, REPLICATE('B', 64), @UserId, SYSUTCDATETIME()
    );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.Drawings WHERE DrawingId = @DrawingId)
BEGIN
    INSERT dbo.Drawings (
        DrawingId, ProjectId, DrawingNumber, Title, Description, Discipline, OriginatorCode,
        VolumeOrSystemCode, LevelOrLocationCode, DrawingTypeCode, RoleCode,
        ClassificationSystem, ClassificationCode, Building, Block, Zone, Package,
        WorkPackage, ProjectPhase, Scale, SheetSize, Units, GridReference, ModelReference,
        CreatedByUserId, CreatedAtUtc, UpdatedAtUtc
    )
    VALUES (
        @DrawingId, @ProjectId, 'DH001-A-01-01-PLAN-001', 'Ground Floor Architectural Plan',
        'Dummy issued drawing plan for local testing.', 'A', 'DH',
        'BLDG1', 'L01', 'plan', 'design', 'Uniclass', 'EF_25_10',
        'Tower A', 'Block 1', 'Zone A', 'Architectural', 'WPA',
        'construction', '1:100', 'A1', 'mm', 'A-01',
        'models/drawinghub-demo-tower.ifc', @UserId, SYSUTCDATETIME(), SYSUTCDATETIME()
    );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.DrawingLevels WHERE ProjectId = @ProjectId AND DrawingId = @DrawingId AND LevelCode = 'L01')
BEGIN
    INSERT dbo.DrawingLevels (ProjectId, DrawingId, LevelCode, LevelName, SortOrder)
    VALUES (@ProjectId, @DrawingId, 'L01', 'Ground Floor', 1);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.DrawingLevels WHERE ProjectId = @ProjectId AND DrawingId = @DrawingId AND LevelCode = 'L02')
BEGIN
    INSERT dbo.DrawingLevels (ProjectId, DrawingId, LevelCode, LevelName, SortOrder)
    VALUES (@ProjectId, @DrawingId, 'L02', 'First Floor', 2);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.DrawingRevisions WHERE RevisionId = @RevisionR0)
BEGIN
    INSERT dbo.DrawingRevisions (
        RevisionId, ProjectId, DrawingId, RevisionCode, Status, InformationStatusCode,
        SuitabilityCode, IsCurrent, RevisionDate, CreatedAtUtc, ReleasedAtUtc,
        EffectiveFromUtc, ChangeDescription, RevisionReasonCode, ReleasedByUserId
    )
    VALUES (
        @RevisionR0, @ProjectId, @DrawingId, 'R0', 'GFC', 'Published',
        'Construction', 1, CAST(SYSUTCDATETIME() AS date), SYSUTCDATETIME(), SYSUTCDATETIME(),
        SYSUTCDATETIME(), 'Initial issued-for-construction revision.', 'coordination', @UserId
    );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.DrawingRevisions WHERE RevisionId = @RevisionR1)
BEGIN
    INSERT dbo.DrawingRevisions (
        RevisionId, ProjectId, DrawingId, RevisionCode, Status, InformationStatusCode,
        SuitabilityCode, IsCurrent, RevisionDate, CreatedAtUtc, SubmittedAtUtc,
        ChangeDescription, RevisionReasonCode, SubmittedByUserId
    )
    VALUES (
        @RevisionR1, @ProjectId, @DrawingId, 'R1', 'ForReview', 'WIP',
        'Coordination', 0, CAST(SYSUTCDATETIME() AS date), SYSUTCDATETIME(), SYSUTCDATETIME(),
        'Updated wall locations and column grids.', 'coordination', @UserId
    );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.DrawingFiles WHERE DrawingFileId = @DrawingFileId)
BEGIN
    INSERT dbo.DrawingFiles (
        DrawingFileId, ProjectId, DrawingId, RevisionId, BlobObjectKey, OriginalFileName,
        StoredFileName, ContentType, FileExtension, FileSizeBytes, Sha256, FilePurpose,
        DocumentFormat, MimeType, PageCount, SheetNumber, UploadedAtUtc, UploadedByUserId
    )
    VALUES (
        @DrawingFileId, @ProjectId, @DrawingId, @RevisionR0,
        'projects/DH-001/drawings/dh001-ground-floor-R0.pdf',
        'DH001-Ground-Floor-R0.pdf', 'DH001-Ground-Floor-R0-v1.pdf',
        'application/pdf', '.pdf', 2097152, REPLICATE('C', 64),
        'Issued Drawing', 'PDF', 'application/pdf', 1, 'A-001',
        SYSUTCDATETIME(), @UserId
    );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.RevisionWorkflowEvents WHERE RevisionId = @RevisionR0)
BEGIN
    INSERT dbo.RevisionWorkflowEvents (
        ProjectId, DrawingId, RevisionId, FromStatus, ToStatus, Action, Comments,
        ActorUserId, OccurredAtUtc
    )
    VALUES (
        @ProjectId, @DrawingId, @RevisionR0, 'ForApproval', 'GFC', 'ReleaseGFC',
        'Dummy initial GFC release.', @UserId, SYSUTCDATETIME()
    );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.AuditLogs WHERE ProjectId = @ProjectId AND EntityId = @DrawingId)
BEGIN
    INSERT dbo.AuditLogs (
        ProjectId, ActorUserId, EntityType, EntityId, Action, OccurredAtUtc,
        CorrelationId, NewValueJson
    )
    VALUES (
        @ProjectId, @UserId, 'Drawing', @DrawingId, 'Create',
        SYSUTCDATETIME(), NEWID(), '{"DrawingNumber":"DH001-A-01-01-PLAN-001","source":"seed"}'
    );
END;

COMMIT TRANSACTION;
