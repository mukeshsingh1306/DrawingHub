# Database Specification — Construction Drawing Management

## 1. Technology and ownership

Use **Azure SQL Database** for relational metadata and **Azure Blob Storage** for drawing binaries and project site photos. The Azure Functions backend owns all database access. React and React Native must never connect directly to SQL.

Use EF Core migrations if the existing Functions solution already uses EF Core; otherwise Dapper with parameterized SQL is also suitable. Do not introduce a second data-access approach without a reason.

## 2. Non-negotiable business rules

1. A drawing is identified by `(ProjectId, DrawingNumber)`.
2. Each drawing has revisions such as `R0`, `R1`, `A`, `B`; revision code is unique within a drawing.
3. At most one revision per drawing is current.
4. Only a `GFC` revision can be current.
5. Releasing a new GFC revision makes it the current revision in a single SQL transaction and clears the previous revision's `IsCurrent` flag. Historical revisions remain in the register without a special superseded state or filename prefix.
6. A newer non-GFC revision does not replace the current GFC revision. Show **NEWER REVISION PENDING**.
7. Revisions and uploaded files are never hard-deleted or overwritten.
8. Duplicate revision codes and duplicate file content (SHA-256) are blocked with a useful error.
9. A drawing can apply to multiple levels, e.g. typical floors 5–12.

## 3. Tables

All project-owned tables include `ProjectId`. Add foreign keys and, where practical, composite foreign keys containing `ProjectId` to prevent cross-project relationships.

### Projects
- `ProjectId` uniqueidentifier PK.
- `ProjectCode` nvarchar(40), unique.
- `Name` nvarchar(200), required.
- `Description` nvarchar(1000), nullable.
- `AddressLine1`, `AddressLine2`, `City`, `State`, `PostalCode`, `Country`.
- `Latitude`, `Longitude`, nullable.
- `ContactPersonName` nvarchar(150), required.
- `ContactEmail` nvarchar(254), required.
- `ContactPhone` nvarchar(30), required.
- `Status` (`Active`, `Suspended`, `Archived`).
- `CreatedAtUtc`, `UpdatedAtUtc`, `CreatedByUserId`.

### ProjectSitePhotos
- `SitePhotoId` uniqueidentifier PK.
- `ProjectId` FK.
- `BlobObjectKey`, `OriginalFileName`, `ContentType`, `FileSizeBytes`, `Sha256`.
- `UploadedByUserId`, `UploadedAtUtc`.
- Soft-delete metadata only; never overwrite the blob.

### Users
- `UserId` uniqueidentifier PK.
- `Email`, `NormalizedEmail`, `PhoneNumber`, `NormalizedPhoneNumber`.
- `PasswordHash` (nullable only when an external/passwordless identity mechanism is used).
- `DisplayName`, `EmailVerifiedAtUtc`, `PhoneVerifiedAtUtc`.
- `IsActive`, `CreatedAtUtc`, `LastLoginAtUtc`.
- Unique normalized email according to the product's account policy.
- Never store a plaintext password.

### ProjectUsers
- `ProjectUserId` uniqueidentifier PK.
- `ProjectId`, `UserId` FKs.
- `Role`: `ProjectAdmin`, `ProjectManager`, `Architect`, `StructuralEngineer`, `MEPEngineer`, `SiteEngineer`, `Contractor`, `Viewer`.
- `Status`: `Invited`, `Active`, `Suspended`, `Removed`.
- `InvitedByUserId`, `InvitedAtUtc`, `JoinedAtUtc`.
- Unique `(ProjectId, UserId)`.
- Optional granular permissions: `CanUpload`, `CanReview`, `CanApprove`, `CanReleaseGfc`, `CanDownload`.

A user may belong to multiple projects with different roles.

### Invitations
- `InvitationId`, `ProjectId`, `Email`, `PhoneNumber`, `Role`.
- `TokenHash`, `ExpiresAtUtc`, `AcceptedAtUtc`, `InvitedByUserId`.
- Store only a hash of a single-use, expiring invitation token.

### Drawings
- `DrawingId` uniqueidentifier PK.
- `ProjectId` FK.
- `DrawingNumber` nvarchar(100), required.
- `Title` nvarchar(250), required.
- `Description` nvarchar(2000), nullable.
- `Discipline`: configurable project discipline code, with common values such as `A` (Architectural), `S` (Structural), `C` (Civil), `M` (Mechanical), `E` (Electrical), `P` (Plumbing), `F` (Fire), `L` (Landscape), `ID` (Interior Design), and `ELV` (Extra Low Voltage).
- `OriginatorCode` nvarchar(20), nullable; organization/person responsible for the information container.
- `VolumeOrSystemCode` nvarchar(30), nullable; building, volume, or system identifier.
- `LevelOrLocationCode` nvarchar(30), nullable; primary level/location code. Detailed multi-level applicability remains in `DrawingLevels`.
- `DrawingTypeCode` nvarchar(30), nullable; e.g. plan, section, elevation, detail, schedule, schematic.
- `RoleCode` nvarchar(20), nullable; authoring or functional role where required by the project naming convention.
- `ClassificationSystem` nvarchar(50), nullable; e.g. Uniclass, OmniClass, or project-defined.
- `ClassificationCode` nvarchar(50), nullable.
- `Building`, `Block`, `Zone`, `Package`, `WorkPackage`, nullable.
- `ProjectPhase` nvarchar(50), nullable; e.g. concept, detailed design, construction, as-built.
- `Scale` nvarchar(30), nullable; e.g. `1:100`, `NTS`.
- `SheetSize` nvarchar(20), nullable; e.g. A0, A1, A3.
- `Units` nvarchar(20), nullable; e.g. mm, m.
- `GridReference` nvarchar(100), nullable.
- `ModelReference` nvarchar(500), nullable; linked BIM/model coordination reference where applicable.
- `CreatedByUserId`, `CreatedAtUtc`, `UpdatedAtUtc`.
- Unique index `(ProjectId, DrawingNumber)`.

### DrawingLevels
- `DrawingLevelId` uniqueidentifier PK.
- `ProjectId`, `DrawingId` FKs.
- `LevelCode` nvarchar(50), e.g. `L05`, `B1`, `ROOF`.
- `LevelName` nvarchar(100), `SortOrder` int.
- Unique `(DrawingId, LevelCode)`.
- Add each applicable floor as a row. For a typical-floor range, the UI may allow selecting a range and the API expands it into level rows, or store explicit range metadata if the project needs it.

### DrawingRevisions
- `RevisionId` uniqueidentifier PK.
- `ProjectId`, `DrawingId` FKs.
- `RevisionCode` nvarchar(30), required.
- `Status`: `Draft`, `ForReview`, `ForApproval`, `GFC`, `Rejected`, `Archived`. Keep the project's approved workflow configurable; do not use `OnHold` or `Superseded` statuses.
- `InformationStatusCode` nvarchar(20), nullable; optional ISO 19650-aligned CDE state such as `WIP`, `Shared`, `Published`, `Archived`. Map project workflow actions to these states; do not assume they are interchangeable with approval status.
- `SuitabilityCode` nvarchar(20), nullable; purpose/suitability code defined by the project's information standard (for example, codes for coordination, review, construction, or record).
- `IsCurrent` bit default false.
- `RevisionDate`, `CreatedAtUtc`, `SubmittedAtUtc`, `ReviewedAtUtc`, `ApprovedAtUtc`, `ReleasedAtUtc`, `EffectiveFromUtc`, nullable as applicable.
- `RevisionNotes`, `ChangeDescription`, `ReviewComments`.
- `RevisionReasonCode` nvarchar(30), nullable; e.g. coordination, client change, site condition, authority comment, correction.
- `SubmittedByUserId`, `ReviewedByUserId`, `ApprovedByUserId`, `ReleasedByUserId`.
- `rowversion` for concurrency.
- Unique `(DrawingId, RevisionCode)`.
- Filtered unique index: one current revision per drawing, e.g. `CREATE UNIQUE INDEX UX_DrawingRevisions_Current ON dbo.DrawingRevisions(DrawingId) WHERE IsCurrent = 1`.
- Check constraint: `IsCurrent = 0 OR Status = 'GFC'`.

### DrawingFiles
- `DrawingFileId` uniqueidentifier PK.
- `ProjectId`, `DrawingId`, `RevisionId` FKs.
- `BlobObjectKey` unique and immutable.
- `OriginalFileName`, `StoredFileName`, `ContentType`, `FileExtension`.
- `FileSizeBytes`, `Sha256`, `FilePurpose`, `DocumentFormat`, `MimeType`, `PageCount`, `SheetNumber`, `UploadedAtUtc`, `StorageVersionId` (where supported).
- `UploadedByUserId`.
- Duplicate content index according to chosen policy, recommended unique `(ProjectId, DrawingId, Sha256)`.
- Never update a blob in place. A new upload gets a new immutable object key and file record.

### RevisionWorkflowEvents
- `WorkflowEventId`, `ProjectId`, `DrawingId`, `RevisionId`.
- `FromStatus`, `ToStatus`, `Action`, `Comments`.
- `ActorUserId`, `OccurredAtUtc`.

### AuditLogs
- `AuditLogId`, `ProjectId`, `ActorUserId`.
- `EntityType`, `EntityId`, `Action`, `OccurredAtUtc`, `CorrelationId`.
- Optional old/new JSON snapshots with secrets and personal authentication data excluded.

### Drawing naming and metadata convention

Support a configurable drawing-number convention rather than hard-coding one country's format. A common ISO 19650-inspired structured identifier can be assembled from:
`Project/Originator/Volume-or-System/Level-or-Location/Type/Role/Number`.
Store the components separately and also retain the human-readable `DrawingNumber`. Validate the configured pattern per project and allow legacy drawing numbers where migration/import requires it.

Recommended register fields include title, discipline, originator, volume/system, level/location, type, role, classification system/code, building/block/zone, package/work package, project phase, scale, sheet size, units, grid reference, revision, suitability, CDE information status, and key workflow dates. Make optional fields configurable because not every project uses every code set.

## 4. Relationships and indexes

Relationships:
- Project → site photos, members, invitations, drawings, audit events.
- User ↔ Project through ProjectUsers.
- Drawing → levels, revisions.
- Revision → files and workflow events.

Indexes:
- Unique `Drawings(ProjectId, DrawingNumber)`.
- Unique `DrawingRevisions(DrawingId, RevisionCode)`.
- Filtered unique `DrawingRevisions(DrawingId) WHERE IsCurrent = 1`.
- `Drawings(ProjectId, Discipline, Building, Block)`.
- `DrawingRevisions(DrawingId, CreatedAtUtc DESC)`.
- Unique file hash index for selected duplicate scope.
- `ProjectUsers(UserId, Status)` and unique `(ProjectId, UserId)`.

## 5. Revision lifecycle and atomic GFC release

Suggested transitions:
- Draft → ForReview.
- ForReview → Draft (changes requested), ForApproval, Rejected.
- ForApproval → Draft (changes requested), GFC (only through release operation), Rejected.
- Current GFC remains the current released revision until another eligible GFC revision is released or the drawing is formally archived. Historical revisions remain immutable and are identified by revision code and audit history.

For GFC release, use one database transaction:
1. Verify actor has release permission in the project.
2. Lock/serialize the drawing's release operation.
3. Verify target revision belongs to the drawing and project and is eligible for release.
4. Set previous current revision `IsCurrent = 0`; retain its historical status and revision metadata.
5. Set target revision `Status = GFC`, `IsCurrent = 1`, and release metadata.
6. Insert workflow and audit events.
7. Commit. On any failure, roll back.

Use `rowversion` and/or suitable SQL transaction isolation to handle concurrent releases. The filtered unique index is the final guard.

## 6. Search behaviour

Search by:
- Drawing number and title.
- Discipline, building, block, zone/package.
- Level/floor.
- Revision code and status.
- Current-only / pending state, CDE information status, and suitability code.

Each result should include:
- Current revision code and status.
- `hasNewerRevisionPending`.
- `latestRevisionCode` and revision count.
- Applicable levels.

For `hasNewerRevisionPending`, detect a newer created/received revision that is not the current GFC revision. Define “newer” consistently (prefer revision creation/received timestamp; do not compare arbitrary revision labels lexically).

## 7. Blob storage

- Use private Azure Blob containers; disable anonymous access.
- SQL stores metadata and blob object key only.
- Use a unique blob name for every uploaded file.
- Issue short-lived, narrowly scoped SAS URLs from the API, or proxy small uploads/downloads through the API.
- Validate file size, extension, MIME type and file signature.
- Calculate SHA-256 on the server; do not trust a client-supplied digest.
- Consider malware scanning/quarantine before making files available.
- Authorize every download and log it.

## 8. Security and operations

- ProjectId is required on project-owned records and checked on every query and command.
- No client-side direct SQL access.
- No plaintext passwords; do not use phone number as a permanent password.
- Use TLS, managed identity for Functions-to-SQL/Blob where practical, and Key Vault for secrets.
- Apply retention, backup and restore policies.
- Use EF Core migrations or versioned SQL scripts in a controlled deployment pipeline; do not silently apply destructive migrations at app startup.

## 9. Acceptance tests

- Same drawing number is allowed in two different projects but not twice in one project.
- Duplicate revision code is rejected.
- Duplicate SHA-256 is rejected within the configured scope.
- Two simultaneous GFC releases cannot create two current revisions.
- Newer Draft/ForReview/ForApproval does not replace current GFC.
- A user cannot access another project's data by altering ProjectId, DrawingId, RevisionId or FileId.
- A drawing can be associated with multiple floors.
