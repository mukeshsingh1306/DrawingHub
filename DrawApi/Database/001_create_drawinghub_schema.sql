SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;

BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.Projects', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Projects (
        ProjectId UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Projects_ProjectId DEFAULT NEWID(),
        ProjectCode NVARCHAR(40) NOT NULL,
        Name NVARCHAR(200) NOT NULL,
        Description NVARCHAR(1000) NULL,
        AddressLine1 NVARCHAR(200) NULL,
        AddressLine2 NVARCHAR(200) NULL,
        City NVARCHAR(100) NULL,
        State NVARCHAR(100) NULL,
        PostalCode NVARCHAR(20) NULL,
        Country NVARCHAR(100) NULL,
        Latitude DECIMAL(9,6) NULL,
        Longitude DECIMAL(9,6) NULL,
        ContactPersonName NVARCHAR(150) NOT NULL,
        ContactEmail NVARCHAR(254) NOT NULL,
        ContactPhone NVARCHAR(30) NOT NULL,
        Status NVARCHAR(20) NOT NULL CONSTRAINT DF_Projects_Status DEFAULT 'Active',
        CreatedAtUtc DATETIME2 NOT NULL CONSTRAINT DF_Projects_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        UpdatedAtUtc DATETIME2 NOT NULL CONSTRAINT DF_Projects_UpdatedAtUtc DEFAULT SYSUTCDATETIME(),
        CreatedByUserId UNIQUEIDENTIFIER NULL,
        CONSTRAINT PK_Projects PRIMARY KEY (ProjectId),
        CONSTRAINT UQ_Projects_ProjectCode UNIQUE (ProjectCode),
        CONSTRAINT CK_Projects_Status CHECK (Status IN ('Active', 'Suspended', 'Archived'))
    );
END;

IF OBJECT_ID(N'dbo.Users', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Users (
        UserId UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Users_UserId DEFAULT NEWID(),
        Email NVARCHAR(254) NOT NULL,
        NormalizedEmail NVARCHAR(254) NOT NULL,
        PhoneNumber NVARCHAR(30) NULL,
        NormalizedPhoneNumber NVARCHAR(30) NULL,
        PasswordHash NVARCHAR(MAX) NULL,
        DisplayName NVARCHAR(150) NOT NULL,
        EmailVerifiedAtUtc DATETIME2 NULL,
        PhoneVerifiedAtUtc DATETIME2 NULL,
        IsActive BIT NOT NULL CONSTRAINT DF_Users_IsActive DEFAULT 1,
        CreatedAtUtc DATETIME2 NOT NULL CONSTRAINT DF_Users_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        LastLoginAtUtc DATETIME2 NULL,
        CONSTRAINT PK_Users PRIMARY KEY (UserId),
        CONSTRAINT UQ_Users_NormalizedEmail UNIQUE (NormalizedEmail)
    );
END;

IF OBJECT_ID(N'dbo.ProjectSitePhotos', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ProjectSitePhotos (
        SitePhotoId UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_ProjectSitePhotos_SitePhotoId DEFAULT NEWID(),
        ProjectId UNIQUEIDENTIFIER NOT NULL,
        BlobObjectKey NVARCHAR(500) NOT NULL,
        OriginalFileName NVARCHAR(255) NOT NULL,
        ContentType NVARCHAR(100) NOT NULL,
        FileSizeBytes BIGINT NOT NULL,
        Sha256 CHAR(64) NOT NULL,
        UploadedByUserId UNIQUEIDENTIFIER NOT NULL,
        UploadedAtUtc DATETIME2 NOT NULL CONSTRAINT DF_ProjectSitePhotos_UploadedAtUtc DEFAULT SYSUTCDATETIME(),
        IsDeleted BIT NOT NULL CONSTRAINT DF_ProjectSitePhotos_IsDeleted DEFAULT 0,
        DeletedAtUtc DATETIME2 NULL,
        DeletedByUserId UNIQUEIDENTIFIER NULL,
        CONSTRAINT PK_ProjectSitePhotos PRIMARY KEY (SitePhotoId),
        CONSTRAINT UQ_ProjectSitePhotos_BlobObjectKey UNIQUE (BlobObjectKey),
        CONSTRAINT FK_ProjectSitePhotos_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(ProjectId),
        CONSTRAINT FK_ProjectSitePhotos_User FOREIGN KEY (UploadedByUserId) REFERENCES dbo.Users(UserId)
    );
END;

IF OBJECT_ID(N'dbo.ProjectUsers', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ProjectUsers (
        ProjectUserId UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_ProjectUsers_ProjectUserId DEFAULT NEWID(),
        ProjectId UNIQUEIDENTIFIER NOT NULL,
        UserId UNIQUEIDENTIFIER NOT NULL,
        Role NVARCHAR(30) NOT NULL,
        Status NVARCHAR(20) NOT NULL,
        InvitedByUserId UNIQUEIDENTIFIER NULL,
        InvitedAtUtc DATETIME2 NOT NULL CONSTRAINT DF_ProjectUsers_InvitedAtUtc DEFAULT SYSUTCDATETIME(),
        JoinedAtUtc DATETIME2 NULL,
        CanUpload BIT NOT NULL CONSTRAINT DF_ProjectUsers_CanUpload DEFAULT 0,
        CanReview BIT NOT NULL CONSTRAINT DF_ProjectUsers_CanReview DEFAULT 0,
        CanApprove BIT NOT NULL CONSTRAINT DF_ProjectUsers_CanApprove DEFAULT 0,
        CanReleaseGfc BIT NOT NULL CONSTRAINT DF_ProjectUsers_CanReleaseGfc DEFAULT 0,
        CanDownload BIT NOT NULL CONSTRAINT DF_ProjectUsers_CanDownload DEFAULT 1,
        CONSTRAINT PK_ProjectUsers PRIMARY KEY (ProjectUserId),
        CONSTRAINT UQ_ProjectUsers_Project_User UNIQUE (ProjectId, UserId),
        CONSTRAINT FK_ProjectUsers_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(ProjectId),
        CONSTRAINT FK_ProjectUsers_User FOREIGN KEY (UserId) REFERENCES dbo.Users(UserId),
        CONSTRAINT CK_ProjectUsers_Role CHECK (Role IN ('ProjectAdmin','ProjectManager','Architect','StructuralEngineer','MEPEngineer','SiteEngineer','Contractor','Viewer')),
        CONSTRAINT CK_ProjectUsers_Status CHECK (Status IN ('Invited','Active','Suspended','Removed'))
    );
    CREATE INDEX IX_ProjectUsers_User_Status ON dbo.ProjectUsers(UserId, Status);
END;

IF OBJECT_ID(N'dbo.Invitations', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Invitations (
        InvitationId UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Invitations_InvitationId DEFAULT NEWID(),
        ProjectId UNIQUEIDENTIFIER NOT NULL,
        Email NVARCHAR(254) NULL,
        PhoneNumber NVARCHAR(30) NULL,
        Role NVARCHAR(30) NOT NULL,
        TokenHash CHAR(64) NOT NULL,
        ExpiresAtUtc DATETIME2 NOT NULL,
        AcceptedAtUtc DATETIME2 NULL,
        InvitedByUserId UNIQUEIDENTIFIER NOT NULL,
        CONSTRAINT PK_Invitations PRIMARY KEY (InvitationId),
        CONSTRAINT UQ_Invitations_TokenHash UNIQUE (TokenHash),
        CONSTRAINT FK_Invitations_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(ProjectId),
        CONSTRAINT FK_Invitations_User FOREIGN KEY (InvitedByUserId) REFERENCES dbo.Users(UserId)
    );
END;

IF OBJECT_ID(N'dbo.Drawings', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Drawings (
        DrawingId UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Drawings_DrawingId DEFAULT NEWID(),
        ProjectId UNIQUEIDENTIFIER NOT NULL,
        DrawingNumber NVARCHAR(100) NOT NULL,
        Title NVARCHAR(250) NOT NULL,
        Description NVARCHAR(2000) NULL,
        Discipline NVARCHAR(20) NULL,
        OriginatorCode NVARCHAR(20) NULL,
        VolumeOrSystemCode NVARCHAR(30) NULL,
        LevelOrLocationCode NVARCHAR(30) NULL,
        DrawingTypeCode NVARCHAR(30) NULL,
        RoleCode NVARCHAR(20) NULL,
        ClassificationSystem NVARCHAR(50) NULL,
        ClassificationCode NVARCHAR(50) NULL,
        Building NVARCHAR(100) NULL,
        Block NVARCHAR(100) NULL,
        Zone NVARCHAR(100) NULL,
        Package NVARCHAR(100) NULL,
        WorkPackage NVARCHAR(100) NULL,
        ProjectPhase NVARCHAR(50) NULL,
        Scale NVARCHAR(30) NULL,
        SheetSize NVARCHAR(20) NULL,
        Units NVARCHAR(20) NULL,
        GridReference NVARCHAR(100) NULL,
        ModelReference NVARCHAR(500) NULL,
        CreatedByUserId UNIQUEIDENTIFIER NULL,
        CreatedAtUtc DATETIME2 NOT NULL CONSTRAINT DF_Drawings_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        UpdatedAtUtc DATETIME2 NOT NULL CONSTRAINT DF_Drawings_UpdatedAtUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT PK_Drawings PRIMARY KEY (DrawingId),
        CONSTRAINT UQ_Drawings_Project_Number UNIQUE (ProjectId, DrawingNumber),
        CONSTRAINT FK_Drawings_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(ProjectId),
        CONSTRAINT FK_Drawings_User FOREIGN KEY (CreatedByUserId) REFERENCES dbo.Users(UserId)
    );
    CREATE INDEX IX_Drawings_Project_Discipline_Building_Block ON dbo.Drawings(ProjectId, Discipline, Building, Block);
END;

IF OBJECT_ID(N'dbo.DrawingLevels', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DrawingLevels (
        DrawingLevelId UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_DrawingLevels_DrawingLevelId DEFAULT NEWID(),
        ProjectId UNIQUEIDENTIFIER NOT NULL,
        DrawingId UNIQUEIDENTIFIER NOT NULL,
        LevelCode NVARCHAR(50) NOT NULL,
        LevelName NVARCHAR(100) NULL,
        SortOrder INT NOT NULL CONSTRAINT DF_DrawingLevels_SortOrder DEFAULT 0,
        CONSTRAINT PK_DrawingLevels PRIMARY KEY (DrawingLevelId),
        CONSTRAINT UQ_DrawingLevels_Drawing_Level UNIQUE (DrawingId, LevelCode),
        CONSTRAINT FK_DrawingLevels_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(ProjectId),
        CONSTRAINT FK_DrawingLevels_Drawing FOREIGN KEY (DrawingId) REFERENCES dbo.Drawings(DrawingId)
    );
END;

IF OBJECT_ID(N'dbo.DrawingRevisions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DrawingRevisions (
        RevisionId UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_DrawingRevisions_RevisionId DEFAULT NEWID(),
        ProjectId UNIQUEIDENTIFIER NOT NULL,
        DrawingId UNIQUEIDENTIFIER NOT NULL,
        RevisionCode NVARCHAR(30) NOT NULL,
        Status NVARCHAR(20) NOT NULL,
        InformationStatusCode NVARCHAR(20) NULL,
        SuitabilityCode NVARCHAR(20) NULL,
        IsCurrent BIT NOT NULL CONSTRAINT DF_DrawingRevisions_IsCurrent DEFAULT 0,
        RevisionDate DATE NULL,
        CreatedAtUtc DATETIME2 NOT NULL CONSTRAINT DF_DrawingRevisions_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        SubmittedAtUtc DATETIME2 NULL,
        ReviewedAtUtc DATETIME2 NULL,
        ApprovedAtUtc DATETIME2 NULL,
        ReleasedAtUtc DATETIME2 NULL,
        EffectiveFromUtc DATETIME2 NULL,
        RevisionNotes NVARCHAR(MAX) NULL,
        ChangeDescription NVARCHAR(MAX) NULL,
        ReviewComments NVARCHAR(MAX) NULL,
        RevisionReasonCode NVARCHAR(30) NULL,
        SubmittedByUserId UNIQUEIDENTIFIER NULL,
        ReviewedByUserId UNIQUEIDENTIFIER NULL,
        ApprovedByUserId UNIQUEIDENTIFIER NULL,
        ReleasedByUserId UNIQUEIDENTIFIER NULL,
        RowVersion rowversion,
        CONSTRAINT PK_DrawingRevisions PRIMARY KEY (RevisionId),
        CONSTRAINT UQ_DrawingRevisions_Drawing_Code UNIQUE (DrawingId, RevisionCode),
        CONSTRAINT FK_DrawingRevisions_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(ProjectId),
        CONSTRAINT FK_DrawingRevisions_Drawing FOREIGN KEY (DrawingId) REFERENCES dbo.Drawings(DrawingId),
        CONSTRAINT CK_DrawingRevisions_Status CHECK (Status IN ('Draft','ForReview','ForApproval','GFC','Rejected','Archived')),
        CONSTRAINT CK_DrawingRevisions_Current_GFC CHECK (IsCurrent = 0 OR Status = 'GFC')
    );
    CREATE UNIQUE INDEX UX_DrawingRevisions_Current ON dbo.DrawingRevisions(DrawingId) WHERE IsCurrent = 1;
    CREATE INDEX IX_DrawingRevisions_Drawing_Created ON dbo.DrawingRevisions(DrawingId, CreatedAtUtc DESC);
END;

IF OBJECT_ID(N'dbo.DrawingFiles', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DrawingFiles (
        DrawingFileId UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_DrawingFiles_DrawingFileId DEFAULT NEWID(),
        ProjectId UNIQUEIDENTIFIER NOT NULL,
        DrawingId UNIQUEIDENTIFIER NOT NULL,
        RevisionId UNIQUEIDENTIFIER NOT NULL,
        BlobObjectKey NVARCHAR(500) NOT NULL,
        OriginalFileName NVARCHAR(255) NOT NULL,
        StoredFileName NVARCHAR(255) NOT NULL,
        ContentType NVARCHAR(100) NOT NULL,
        FileExtension NVARCHAR(20) NOT NULL,
        FileSizeBytes BIGINT NOT NULL,
        Sha256 CHAR(64) NOT NULL,
        FilePurpose NVARCHAR(50) NULL,
        DocumentFormat NVARCHAR(50) NULL,
        MimeType NVARCHAR(100) NULL,
        PageCount INT NULL,
        SheetNumber NVARCHAR(30) NULL,
        UploadedAtUtc DATETIME2 NOT NULL CONSTRAINT DF_DrawingFiles_UploadedAtUtc DEFAULT SYSUTCDATETIME(),
        StorageVersionId NVARCHAR(200) NULL,
        UploadedByUserId UNIQUEIDENTIFIER NOT NULL,
        CONSTRAINT PK_DrawingFiles PRIMARY KEY (DrawingFileId),
        CONSTRAINT UQ_DrawingFiles_BlobObjectKey UNIQUE (BlobObjectKey),
        CONSTRAINT UQ_DrawingFiles_Project_Drawing_Sha UNIQUE (ProjectId, DrawingId, Sha256),
        CONSTRAINT FK_DrawingFiles_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(ProjectId),
        CONSTRAINT FK_DrawingFiles_Drawing FOREIGN KEY (DrawingId) REFERENCES dbo.Drawings(DrawingId),
        CONSTRAINT FK_DrawingFiles_Revision FOREIGN KEY (RevisionId) REFERENCES dbo.DrawingRevisions(RevisionId),
        CONSTRAINT FK_DrawingFiles_User FOREIGN KEY (UploadedByUserId) REFERENCES dbo.Users(UserId)
    );
END;

IF OBJECT_ID(N'dbo.RevisionWorkflowEvents', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.RevisionWorkflowEvents (
        WorkflowEventId UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_RevisionWorkflowEvents_WorkflowEventId DEFAULT NEWID(),
        ProjectId UNIQUEIDENTIFIER NOT NULL,
        DrawingId UNIQUEIDENTIFIER NOT NULL,
        RevisionId UNIQUEIDENTIFIER NOT NULL,
        FromStatus NVARCHAR(20) NULL,
        ToStatus NVARCHAR(20) NOT NULL,
        Action NVARCHAR(100) NOT NULL,
        Comments NVARCHAR(MAX) NULL,
        ActorUserId UNIQUEIDENTIFIER NOT NULL,
        OccurredAtUtc DATETIME2 NOT NULL CONSTRAINT DF_RevisionWorkflowEvents_OccurredAtUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT PK_RevisionWorkflowEvents PRIMARY KEY (WorkflowEventId),
        CONSTRAINT FK_RevisionWorkflowEvents_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(ProjectId),
        CONSTRAINT FK_RevisionWorkflowEvents_Drawing FOREIGN KEY (DrawingId) REFERENCES dbo.Drawings(DrawingId),
        CONSTRAINT FK_RevisionWorkflowEvents_Revision FOREIGN KEY (RevisionId) REFERENCES dbo.DrawingRevisions(RevisionId),
        CONSTRAINT FK_RevisionWorkflowEvents_User FOREIGN KEY (ActorUserId) REFERENCES dbo.Users(UserId)
    );
END;

IF OBJECT_ID(N'dbo.AuditLogs', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.AuditLogs (
        AuditLogId UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_AuditLogs_AuditLogId DEFAULT NEWID(),
        ProjectId UNIQUEIDENTIFIER NOT NULL,
        ActorUserId UNIQUEIDENTIFIER NULL,
        EntityType NVARCHAR(100) NOT NULL,
        EntityId UNIQUEIDENTIFIER NOT NULL,
        Action NVARCHAR(100) NOT NULL,
        OccurredAtUtc DATETIME2 NOT NULL CONSTRAINT DF_AuditLogs_OccurredAtUtc DEFAULT SYSUTCDATETIME(),
        CorrelationId NVARCHAR(100) NULL,
        OldValueJson NVARCHAR(MAX) NULL,
        NewValueJson NVARCHAR(MAX) NULL,
        CONSTRAINT PK_AuditLogs PRIMARY KEY (AuditLogId),
        CONSTRAINT FK_AuditLogs_Project FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(ProjectId),
        CONSTRAINT FK_AuditLogs_User FOREIGN KEY (ActorUserId) REFERENCES dbo.Users(UserId)
    );
END;

COMMIT TRANSACTION;
