SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;

BEGIN TRANSACTION;

DECLARE @UserId UNIQUEIDENTIFIER = '10000000-0000-0000-0000-000000000001';
DECLARE @ProjectId UNIQUEIDENTIFIER = '20000000-0000-0000-0000-000000000001';
DECLARE @DrawingId UNIQUEIDENTIFIER = '30000000-0000-0000-0000-000000000001';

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
        'Active', SYSUTCDATETIME(), SYSUTCDATETIME(), NULL
    );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE UserId = @UserId)
BEGIN
    INSERT dbo.Users (
        UserId, ProjectId, Email, NormalizedEmail, PhoneNumber, NormalizedPhoneNumber,
        Name, DisplayName, EmailVerifiedAtUtc, IsActive, CreatedAtUtc, UpdatedAt
    )
    VALUES (
        @UserId, @ProjectId, 'demo.user@example.com', 'DEMO.USER@EXAMPLE.COM', '+91-9000000001', '+919000000001',
        'Demo Project Administrator', 'Demo Project Administrator', SYSUTCDATETIME(), 1, SYSUTCDATETIME(), SYSUTCDATETIME()
    );
END;

UPDATE dbo.Projects
SET CreatedByUserId = @UserId
WHERE ProjectId = @ProjectId AND CreatedByUserId IS NULL;

IF NOT EXISTS (SELECT 1 FROM dbo.Drawings WHERE DrawingId = @DrawingId)
BEGIN
    INSERT dbo.Drawings (
        DrawingId, ProjectId, DrawingNumber, Title, Description, Discipline, OriginatorCode,
        VolumeOrSystemCode, LevelOrLocationCode, DrawingTypeCode, RoleCode,
        ClassificationSystem, ClassificationCode, Building, Block, Zone, Package,
        WorkPackage, ProjectPhase, Scale, SheetSize, Units, GridReference, ModelReference,
        CreatedByUserId, CreatedAtUtc, UpdatedAtUtc,
        Level, FloorLevel, Tower, Revision, DrawingDate, DrawingFilePath,
        FileName, FileType, FileSize, UploadedBy, UploadedAt, UpdatedAt
    )
    VALUES (
        @DrawingId, @ProjectId, 'DH001-A-01-01-PLAN-001', 'Ground Floor Architectural Plan',
        'Dummy issued drawing plan for local testing.', 'A', 'DH',
        'BLDG1', 'L01', 'plan', 'design', 'Uniclass', 'EF_25_10',
        'Tower A', 'Block 1', 'Zone A', 'Architectural', 'WPA',
        'construction', '1:100', 'A1', 'mm', 'A-01',
        'models/drawinghub-demo-tower.ifc', @UserId, SYSUTCDATETIME(), SYSUTCDATETIME(),
        'L01', 'Ground Floor', 'Tower A', 'R0', CAST(SYSUTCDATETIME() AS date),
        'drawings/20000000-0000-0000-0000-000000000001/30000000-0000-0000-0000-000000000001/DH001-Ground-Floor-R0.pdf',
        'DH001-Ground-Floor-R0.pdf', 'PDF', 2097152, @UserId, SYSUTCDATETIME(), SYSUTCDATETIME()
    );
END;

COMMIT TRANSACTION;
