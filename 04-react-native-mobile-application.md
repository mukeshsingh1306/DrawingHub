# React Native Mobile Application Specification — Construction Drawing Management

### Drawing information on mobile

Show the drawing number/title, discipline, building/block/zone, level/location, package, drawing type, scale, sheet size, current revision, suitability/purpose, CDE information status, and latest revision/change summary. Keep less frequently used metadata in a collapsible details section and respect project-configured fields.

## 1. Purpose and technology

Build a mobile app for construction-site teams and project stakeholders to securely find drawings and verify revision status while on site.

Recommended:
- React Native + Expo + TypeScript.
- Expo Router (or the navigation approach already selected by the existing project).
- TanStack Query for API state.
- React Hook Form + Zod for forms.
- Expo SecureStore for secure token storage where bearer tokens are used.
- Expo Camera / Image Picker for site photos.
- PDF viewing through a maintained compatible library or secure system viewer; validate platform support before selecting.
- API calls only to the existing Azure Functions backend.

The mobile app must use the same Azure Functions API and business rules as the web app. Do not connect directly to Azure SQL or Blob Storage using account credentials.

## 2. Primary mobile use cases

- Sign in securely.
- Select an accessible project.
- Search by drawing number, title, discipline, building, block or floor.
- See the current GFC revision and its status before opening/downloading.
- Identify **NEWER REVISION PENDING** and show the current revision clearly.
- View revision history and permitted PDF files.
- Upload site photographs or drawing files if the user's role permits it.
- Receive clear errors when network or authorization is unavailable.

Mobile MVP should prioritize read/search and status clarity before implementing every administrative workflow.

## 3. Screens and navigation

Public:
- Welcome / landing.
- Sign in.
- Project registration (optional in first mobile release; can direct users to responsive web registration).
- Verification.
- Forgot/reset password.

Authenticated:
- Project selector.
- Project dashboard.
- Drawing search.
- Filter results.
- Drawing details.
- Revision history.
- File details / preview / download.
- Notifications or activity.
- Profile and sign out.

Suggested navigation:
- Bottom tabs: Home, Drawings, Activity, Profile.
- Project selector available in the header.
- Deep links may open a drawing only after authentication and project access validation.

## 4. Authentication and security

- Use verified email/password or secure OTP/passwordless authentication supported by the API.
- Never use contact number as a permanent password.
- Store refresh tokens only in secure platform storage when the chosen auth flow requires them.
- Do not store passwords, OTPs or access tokens in AsyncStorage, logs, analytics or deep links.
- Clear local project data and query cache on logout.
- Handle token expiry and revoke sessions through the API.
- Require server-side project membership checks on every request.
- Consider MFA for project administrators.
- Do not treat a cached drawing as current if the device is offline; show the last-sync timestamp and a clear offline/stale warning.

## 5. Project selection and dashboard

- List projects returned by `GET /api/v1/projects`.
- Display project name and location.
- Allow switching between memberships.
- Dashboard summary from `GET /api/v1/projects/{projectId}/dashboard`:
  - total drawings;
  - current GFC drawings;
  - newer revision pending;
  - review/approval tasks where relevant.

Never infer counts from a partial mobile cache.

## 6. Drawing search

Search fields:
- Drawing number.
- Title / keywords.
- Discipline.
- Building / block / zone.
- Floor/level.
- Current status.
- Pending newer revision filters.

Support:
- Debounced search.
- Server pagination.
- Pull-to-refresh.
- Clear filters.
- Recent searches stored locally only if they do not contain sensitive query data or project policy permits it.

Each result card must show:
- Drawing number and title.
- Discipline and level.
- Current revision code.
- Current GFC status.
- Newer revision pending indicator.
- Last updated time.

## 7. Drawing detail and revision history

Drawing detail screen:
- Drawing metadata.
- Applicable floors/levels.
- Current revision and status.
- Pending newer revision warning.
- Revision history sorted by date.
- Available files and file metadata.
- Workflow history where the user has permission.

Show exact status text:
- **GOOD FOR CONSTRUCTION**
- **NEWER REVISION PENDING**
- Draft / For Review / For Approval / Rejected.


## 8. File viewing and downloading

- Use API-authorized short-lived download URLs or a secure streaming endpoint.
- Never store Blob account keys or long-lived SAS URLs in the app.
- Display file name, revision code, format and size.
- Avoid saving sensitive project drawings to public/shared device folders without explicit product policy.
- Provide clear handling for unsupported formats (e.g. DWG/DXF without an integrated viewer).
- Consider app-level cache encryption and expiry if offline drawing access is later introduced.

## 9. Uploads and site photos

If the user's project role allows upload:
- Capture/select site photos using Expo Camera/Image Picker.
- Preview and confirm before upload.
- Validate file size and allowed type.
- Use the API upload-session endpoint.
- Upload to a short-lived, scoped Blob SAS URL returned by the API.
- Call the API completion endpoint so the server verifies the file and calculates SHA-256.
- Show progress, retry and duplicate-file errors.
- Never overwrite an existing file or revision.

Do not add offline upload queues in the MVP unless conflict, authentication expiry and secure local storage behaviour are designed and tested.

## 10. Notifications and activity

Potential notifications:
- New revision uploaded.
- Revision submitted for review.
- Approval requested.
- GFC released.
- User invited to a project.

Notifications must be scoped to project membership and role. Push notifications should not include sensitive drawing contents or private download links. Deep links must re-authorize through the API.

## 11. API integration

Use the same endpoints documented in `02-azure-functions-api-specification.md`:
- Auth and `/me`.
- Projects and members.
- Project dashboard.
- Drawing search/details.
- Revision history.
- File metadata and authorized download.
- Upload session/completion if upload is enabled.

Centralize:
- API base URL configuration.
- Authorization headers.
- token refresh.
- error mapping.
- request correlation IDs.
- query invalidation after actions.

Do not duplicate revision lifecycle rules in mobile code. The API response is authoritative.

## 12. Suggested structure

```text
mobile/
  app/
    (public)/
    (authenticated)/
    projects/
    drawings/
    profile/
  src/
    api/
    components/
      status/
      drawings/
      revisions/
      files/
    features/
      auth/
      projects/
      dashboard/
      drawings/
      revisions/
      uploads/
    hooks/
    storage/
    types/
    utils/
```

Adapt to the actual Expo Router or React Navigation setup already present.

## 13. Offline and network behaviour

For MVP:
- Allow browsing only when online.
- Show network unavailable state and retry.
- If limited cached data is implemented, show “Last synced” and mark it stale.
- Never show stale cached status as current GFC without an explicit stale indicator.
- Do not permit approval or GFC release while offline.
- Do not queue sensitive file uploads invisibly.

A later offline mode requires a product-level policy for encrypted storage, cache expiry, revocation, device loss and stale drawing warnings.

## 14. Acceptance criteria

- User can sign in and see only projects they belong to.
- User can search drawings by drawing number and filters.
- Search results clearly show current revision and warning states.
- A newer non-GFC revision does not replace current GFC in the UI.
- File access is authorized by the API and URLs are short-lived.
- Uploads never overwrite prior files.
- Offline/stale data is never represented as live/current.
- Project switching and logout clear private cached data.
