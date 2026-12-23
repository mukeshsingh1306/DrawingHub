# React Web Application Specification — Construction Drawing Management

## 1. Purpose and technology

Build the web client for project administrators, design consultants, engineers, contractors and viewers.

Recommended:
- React + TypeScript + Vite.
- React Router.
- TanStack Query for server state.
- React Hook Form + Zod.
- A consistent UI library (choose one and use it throughout).
- Responsive desktop/tablet layouts.
- API calls only to the existing Azure Functions backend.

The React app must use the API contract documented in Swagger/OpenAPI. Do not connect directly to Azure SQL or Blob Storage with account credentials.

### Drawing register fields

Provide structured fields for drawing number, title, discipline, originator, volume/system, level/location, drawing type, role, classification system/code, building, block, zone, package/work package, project phase, scale, sheet size, units, grid reference, and model reference. Show only fields enabled by the project's drawing standard, but retain searchable metadata. Revision details should capture revision code/date, change description, reason for revision, suitability/purpose code, CDE information status (WIP/Shared/Published/Archived where configured), and submission/review/approval/release dates.

## 2. Landing page

Route `/` is public and should communicate the product value immediately.

Suggested headline:
**“Build with confidence. Always work from the right drawing.”**

Supporting text:
“Store, search and track every drawing revision in one place. Give every project team clarity on what is current, what is pending and what must not be built.”

Include:
- Interactive demo search input with clearly labelled sample/demo drawing data.
- Animated revision example: R0 → R1 → R2.
- Status examples: Draft, For Review, For Approval, GFC, Rejected, Archived, and Newer Revision Pending.
- `Register a Project` and `Sign In` calls to action.
- Feature blocks for drawing search, revision history, approval workflow, project team access and secure file storage.
- Responsive navigation and accessible keyboard interactions.

Do not present sample/demo status as real project data.

## 3. Routes

Public:
- `/`
- `/register-project`
- `/sign-in`
- `/verify`
- `/accept-invitation`
- `/forgot-password`
- `/reset-password`

Authenticated:
- `/projects`
- `/projects/:projectId/dashboard`
- `/projects/:projectId/drawings`
- `/projects/:projectId/drawings/new`
- `/projects/:projectId/drawings/:drawingId`
- `/projects/:projectId/drawings/:drawingId/revisions/:revisionId`
- `/projects/:projectId/team`
- `/projects/:projectId/settings`
- `/projects/:projectId/activity`

After login, if the user has one project, redirect to its dashboard. If they have multiple projects, show a project selector.

## 4. Project registration and initial administrator

Registration is project-first. Capture:
- Project name, optional project code and description.
- Address lines, city, state, postal code and country.
- Optional map location (latitude/longitude).
- Contact person name, email and mobile number.
- Multiple site photographs with preview, validation and upload progress.
- Initial administrator account setup and verification.

The initial contact/admin becomes the project's `ProjectAdmin` after the server-side registration flow succeeds. Registration must create project, user and membership consistently through the API.

**Authentication safety:** Do not use the contact number as a permanent password. Verify email/phone and have the user set a password, or use a secure OTP/passwordless process. Never store passwords or tokens in URLs or logs.

## 5. Sign-in and session

- Sign in with verified email and password, or secure OTP/passwordless flow supported by API.
- Support sign-out, refresh/expiry and account recovery.
- Protect authenticated routes but remember that route guards are not authorization; the API checks every request.
- On logout or project switch, clear cached project data.
- Handle 401, 403, 404 and 409 differently.
- Use secure token/cookie handling aligned with the backend's authentication design.

## 6. Project dashboard

Dashboard cards:
- Total drawings.
- Current GFC drawings.
- Newer revision pending.
- Awaiting review.
- Awaiting approval.

Also show:
- Recent drawing uploads.
- Recently released GFC revisions.
- Current user's pending actions.
- Recent project activity.
- Quick actions: Add Drawing, Upload Revision, Invite Member, Search Drawings.

All metrics come from `GET /api/v1/projects/{projectId}/dashboard`.

## 7. Drawing register and search

Search and filters:
- Drawing number, title and keywords.
- Discipline.
- Building, block, zone and package.
- Level/floor.
- Revision status, current status, CDE information status, suitability, and pending-newer state.
- Sort and pagination.

Suggested columns:
- Drawing number.
- Title.
- Discipline.
- Building/block.
- Levels.
- Current revision.
- Status.
- Newer revision pending indicator.
- Updated date.
- Actions.

Drawing details show metadata, levels, current revision, full revision timeline, files, workflow comments and audit/history.

A drawing is identified by ProjectId + DrawingNumber. Show duplicate drawing-number errors from the API clearly.

## 8. Required status banners

Always display textual status and do not rely on color alone:
- `GFC`: **GOOD FOR CONSTRUCTION**.
- Newer non-GFC revision exists: **NEWER REVISION PENDING**.
- Other states: Draft, For Review, For Approval, Rejected.

## 9. Revision workflow

Show revision code, status, date, uploaded by, change description, files and chronological workflow events.

Only show actions when allowed by the API permissions:
- Save Draft.
- Submit for Review.
- Request Changes.
- Submit for Approval.
- Approve.
- Reject.
- Release GFC.
- Lift Hold.

Require confirmation for approval/rejection/release/hold actions. Require comments where the API requires them. Refresh server state after each action; never show success until the API confirms it.

## 10. Upload and preview

- PDF is the primary supported drawing format for the first release.
- Add DWG/DXF and other formats only after deciding how users will preview them.
- Show allowed file types and max size from server configuration.
- Display upload progress and retry options.
- Surface duplicate revision code and duplicate SHA-256 errors.
- Never overwrite an existing revision file.
- Use the API upload-session and completion endpoints; upload directly to private Blob Storage only through short-lived scoped URLs issued by the API.
- Preview PDFs/images where supported. Do not claim CAD preview support unless a viewer is integrated.

## 11. Team management

- List project members, roles and invitation status.
- Invite users by email and assign a role.
- Resend/revoke pending invitations.
- Change roles and suspend/remove membership if authorized.
- Protect the last active ProjectAdmin.
- Display role descriptions and permission limitations.

Roles: ProjectAdmin, ProjectManager, Architect, StructuralEngineer, MEPEngineer, SiteEngineer, Contractor, Viewer.

## 12. API integration

- Set API base URL through environment configuration.
- Use generated TypeScript types/client from Swagger where practical.
- Centralize auth, error mapping, request correlation and retry rules.
- TanStack Query handles caching/invalidation.
- Never keep project data cached across users after logout.
- Do not put secrets in frontend environment variables; frontend values are public after build.
- Configure CORS on the Azure Functions backend for the deployed web origin.

## 13. Suggested structure

```text
web/
  src/
    app/
    routes/
    components/
      layout/
      status/
      forms/
      drawings/
      revisions/
      team/
    features/
      auth/
      projects/
      dashboard/
      drawings/
      revisions/
      files/
      members/
    api/
    hooks/
    types/
    utils/
```

## 14. Acceptance criteria

- Landing page explains search and version control and provides registration/sign-in.
- Project registration creates the project and first ProjectAdmin through the API.
- Users can belong to multiple projects and switch project context.
- Every screen uses the authenticated API and project-scoped endpoints.
- Drawing search supports filters and pagination.
- Current GFC and pending-newer states are unambiguous.
- Revision workflow actions respect API permissions.
- Uploads never overwrite old files.
- The web app cannot access another project by changing a route ID.
- Empty, loading, error and no-results states are implemented.
