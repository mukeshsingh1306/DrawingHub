# Azure Functions API Specification — Construction Drawing Management

## 1. Existing backend — extend, do not replace

The backend already exists as an **Azure Functions application**, Swagger/OpenAPI is enabled, and a dummy endpoint is working.

Implementation instructions:
- Inspect the existing `.sln`, `.csproj`, `Program.cs` / startup configuration, Functions runtime and hosting model before changing anything.
- Preserve the existing Azure Functions project and working dummy endpoint.
- Preserve and extend the existing Swagger/OpenAPI registration and route configuration.
- Do not convert the backend to a conventional ASP.NET Core Web API or create a second API host.
- Add new HTTP-triggered Functions following the existing code conventions.
- Confirm whether the app uses the .NET isolated worker model or in-process model. Prefer isolated worker for new development if compatible with the existing app and deployment environment; do not migrate hosting models as part of feature work without an explicit migration plan.
- Ensure Swagger lists the new HTTP-triggered Functions, request/response DTOs and security schemes.

## 2. Suggested backend organization

Adapt folder names to the existing solution rather than restructuring blindly:

```text
backend/
  ExistingFunctionsProject/
    Functions/
      AuthFunctions.cs
      ProjectFunctions.cs
      MemberFunctions.cs
      DrawingFunctions.cs
      RevisionFunctions.cs
      FileFunctions.cs
      DashboardFunctions.cs
    Contracts/
      Requests/
      Responses/
    Application/
      Services/
      Validators/
    Domain/
      Entities/
      Enums/
      Rules/
    Infrastructure/
      Data/
      Storage/
      Identity/
    Program.cs
    host.json
```

Keep HTTP Functions thin. Put business logic in application/domain services so it can be unit-tested without an Azure Functions host.

## 3. API conventions

Base route: `/api/v1`.

- JSON request/response bodies.
- UTC timestamps in ISO 8601.
- Pagination on list endpoints (`page`, `pageSize`).
- Consistent `ProblemDetails`-style errors and stable error codes.
- Use OpenAPI annotations and response metadata.
- Use authentication middleware/extension supported by the existing Functions hosting model.
- All project-scoped routes include `projectId`; verify the signed-in user's active project membership and permission on every call.
- Return 404 for resources intentionally concealed across project boundaries; do not leak whether another project's resource exists.

## 4. Authentication and onboarding

Public/identity endpoints:
- `POST /api/v1/auth/register-project`
- `POST /api/v1/auth/verify-email`
- `POST /api/v1/auth/verify-phone`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/forgot-password`
- `POST /api/v1/auth/reset-password`
- `GET /api/v1/auth/me`

Project registration creates:
1. Project record.
2. Initial user account for the project contact/admin.
3. Active `ProjectAdmin` membership (or pending membership until verification, per policy).
4. Verification challenge.
5. Site photo upload sessions/metadata as applicable.

Project registration fields:
- Project name and optional description/code.
- Address, city, state, postal code, country.
- Optional latitude/longitude.
- Contact person name, email and mobile number.
- Site photos.

**Credential rule:** Do not implement email + contact number as a permanent password. Verify the email/phone and let the user set a password, or use a secure OTP/passwordless flow. OTPs must be short-lived, one-time, rate-limited and stored hashed where persisted. Never log passwords, OTPs or tokens.

## 5. Projects and team

- `GET /api/v1/projects` — projects current user can access.
- `GET /api/v1/projects/{projectId}`
- `PUT /api/v1/projects/{projectId}`
- `GET /api/v1/projects/{projectId}/members`
- `POST /api/v1/projects/{projectId}/invitations`
- `POST /api/v1/invitations/accept`
- `POST /api/v1/projects/{projectId}/invitations/{invitationId}/resend`
- `DELETE /api/v1/projects/{projectId}/invitations/{invitationId}`
- `PATCH /api/v1/projects/{projectId}/members/{userId}` — role/status change.
- `DELETE /api/v1/projects/{projectId}/members/{userId}` — soft-remove membership.

Roles: `ProjectAdmin`, `ProjectManager`, `Architect`, `StructuralEngineer`, `MEPEngineer`, `SiteEngineer`, `Contractor`, `Viewer`.

Only authorized project admins can invite or change roles. Prevent removal/demotion of the last active ProjectAdmin.

## 6. Drawings

- `GET /api/v1/projects/{projectId}/drawings`
- `POST /api/v1/projects/{projectId}/drawings`
- `GET /api/v1/projects/{projectId}/drawings/{drawingId}`
- `PUT /api/v1/projects/{projectId}/drawings/{drawingId}`
- `GET /api/v1/projects/{projectId}/drawings/{drawingId}/levels`
- `PUT /api/v1/projects/{projectId}/drawings/{drawingId}/levels`

List filters:
- `q`, `drawingNumber`, `title`, `discipline`, `building`, `block`, `level`.
- `revisionStatus`, `currentOnly`, `informationStatusCode`, `suitabilityCode`, `hasNewerRevisionPending`, plus discipline/building/level/package/classification filters.
- `page`, `pageSize`, `sort`.

A drawing is unique by `(ProjectId, DrawingNumber)`. It can have multiple level rows. Search responses must include current revision, hold state and pending-newer state.

## 7. Revisions and workflow

- `GET /api/v1/projects/{projectId}/drawings/{drawingId}/revisions`
- `POST /api/v1/projects/{projectId}/drawings/{drawingId}/revisions`
- `GET /api/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}`
- `POST /api/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/submit-review`
- `POST /api/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/request-changes`
- `POST /api/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/submit-approval`
- `POST /api/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/approve`
- `POST /api/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/reject`
- `POST /api/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/release-gfc`
- `POST /api/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/lift-hold`
- `GET /api/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/history`

Allowed baseline status values: `Draft`, `ForReview`, `ForApproval`, `GFC`, `Rejected`, `Archived`. Configure additional project workflow states only through an explicit project workflow configuration.

Do not implement  or superseded state/behaviour. Preserve historical revisions using `IsCurrent = false`, immutable revision records, revision codes, and workflow/audit events.

### Atomic release-GFC use case

Implement in an application service using one SQL transaction:
1. Check project membership and `CanReleaseGfc`.
2. Load and validate the drawing and target revision within the same ProjectId.
3. Serialize release operations for that drawing and check concurrency token.
4. Mark previous current revision `IsCurrent = false`; retain its historical revision record without assigning a superseded status.
5. Mark target revision `Status = GFC`, `IsCurrent = true`, and set release metadata.
6. Write workflow and audit events.
7. Commit all changes together; rollback on any error.

The filtered unique index on current revision is a final database safeguard. Do not implement release as separate independent API calls.

## 8. Files

Use private Azure Blob Storage. Suggested endpoints:
- `POST /api/v1/projects/{projectId}/files/upload-session`
- `POST /api/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/files/complete`
- `GET /api/v1/projects/{projectId}/files/{fileId}`
- `GET /api/v1/projects/{projectId}/files/{fileId}/download`

Upload flow:
1. API authenticates user and checks project permission.
2. API validates file intent and creates a unique blob key/upload session.
3. API returns a short-lived write-only SAS URL or uses API streaming.
4. Client uploads to Blob Storage.
5. Client calls complete endpoint.
6. API verifies blob, calculates SHA-256 server-side, validates file type/size and creates immutable metadata record.
7. Duplicate hash is rejected; do not overwrite prior blob.
8. Optionally quarantine and malware-scan before download availability.

Download flow:
- API checks project membership and file access.
- API returns a short-lived read-only SAS URL or streams the file.
- Log the download.

## 9. Dashboard

- `GET /api/v1/projects/{projectId}/dashboard`

Return:
- total drawings;
- current GFC drawings;
- newer revision pending count;
- revisions awaiting review;
- revisions awaiting approval;
- recent uploads and workflow events;
- current user's pending actions where applicable.

## 10. Error contract

Use HTTP status and stable codes:
- 400 validation.
- 401 unauthenticated.
- 403 permission denied.
- 404 missing/hidden cross-project resource.
- 409 business conflict.
- 413 upload too large.
- 415 unsupported media type.
- 429 rate limited.

Example codes:
- `DRAWING_NUMBER_EXISTS`
- `REVISION_CODE_EXISTS`
- `DUPLICATE_FILE`
- `INVALID_REVISION_TRANSITION`
- `PROJECT_ACCESS_DENIED`
- `GFC_RELEASE_CONFLICT`
- `FILE_VALIDATION_FAILED`

## 11. Swagger/OpenAPI requirements

- Keep the existing Swagger UI and dummy endpoint working.
- Add every new HTTP-triggered Function to the generated OpenAPI document.
- Document request DTOs, response DTOs, status codes, validation errors and authentication.
- Define the chosen bearer/JWT security scheme and mark protected endpoints.
- Keep public endpoints explicitly marked as anonymous/public.
- Add examples for project registration, drawing search and revision status.
- Confirm the Swagger JSON and UI work locally and in the deployed Function App.
- Do not expose connection strings, secrets, SAS tokens or internal storage details in OpenAPI examples.

## 12. Azure Functions implementation notes

- Follow the existing Function trigger and binding conventions.
- For .NET isolated worker, use the isolated worker packages and middleware patterns already configured by the project.
- Avoid mixing in-process and isolated worker packages.
- Keep function execution short; use durable/background processing for large file scans or lengthy jobs if needed.
- Use managed identity for SQL and Blob access where supported; otherwise store secrets in Key Vault/app settings, never source control.
- Configure CORS for the React web origin; mobile calls use HTTPS and token authentication.
- Add health/readiness checks suitable for the existing hosting plan.
- Use structured logs and correlation IDs; redact PII and credentials.

## 13. Test requirements

- Keep existing dummy endpoint test/smoke check.
- Unit-test revision transition and permission logic.
- Integration-test project registration and membership.
- Verify cross-project reads/writes/downloads are denied.
- Verify duplicate drawing/revision/hash conflicts.
- Test concurrent GFC release against SQL Server-compatible database.
- Verify Swagger contains new endpoints and security definitions.
- Test upload completion, server-side hash calculation and immutable blob keys.
