# Construction Drawing Management Platform

This documentation pack is for the existing solution with an **Azure Functions backend** (already created, Swagger enabled, and containing a dummy endpoint), a React web app, and a React Native mobile app.

## Documents

1. `01-database-specification.md` — Azure SQL schema, constraints, indexes, revision lifecycle and file storage.
2. `02-azure-functions-api-specification.md` — extend the existing Azure Functions API and Swagger/OpenAPI surface.
3. `03-react-web-application.md` — public landing page, project registration, dashboard, drawing register and administration.
4. `04-react-native-mobile-application.md` — mobile sign-in, project access, drawing search, revision visibility and site workflows.

## Architecture

- **Backend:** existing Azure Functions app; preserve the current project, hosting model, Swagger/OpenAPI setup and dummy endpoint.
- **Database:** Azure SQL Database accessed through the Functions backend using Entity Framework Core or parameterized SQL/Dapper.
- **File storage:** private Azure Blob Storage for drawing files and site photographs.
- **Web:** React + TypeScript.
- **Mobile:** React Native + Expo.
- **Authentication:** secure user authentication and project membership authorization. Do not use a contact number as a permanent password.

## Cross-project implementation rules

- The API is the authoritative source for business rules and permissions.
- Every project-owned record carries `ProjectId`; every API operation checks that the authenticated user is an active member of that project and has the required permission.
- Never expose Azure SQL credentials, Blob account keys, or long-lived SAS URLs to either client.
- Drawing files and revisions are immutable history: never overwrite or hard-delete them.
- Keep Swagger/OpenAPI current as endpoints are added. Generate typed clients where practical.
- Implement the database and API first, then web and mobile against the same API contract.

## Web workspace

The web app shows only the signed-in user's current project. This is a UI
restriction, not server-side authorization. Older sessions without a project ID
require signing in again.

Search the register by drawing number, title, file name, location or revision.
Advanced search combines project-specific filters with an inclusive date range
for the drawing date, upload date or latest update. Activity shows the latest
update per drawing rather than a full audit history. Select a recent drawing or
activity row to open its details. Settings shows read-only project and account details.

## Drawing file storage

On Azure, drawing bytes are stored in a **private Azure Blob container**, not the
Function App's filesystem. The API uses `DrawingStorageConnectionString` when set,
otherwise the existing `AzureWebJobsStorage` connection string. No SQL schema change
is needed. Redeploy both the API and web app after updating this version.

Drawing uploads are limited to **50 MB (52,428,800 bytes)** per file. The API
rejects larger files with `413 FILE_TOO_LARGE`; the web and mobile clients perform
the same check before uploading. New blob paths use a sanitized project-name prefix,
followed by numeric project, drawing, and file identifiers. These numbers preserve
the uniqueness of the original GUIDs. Existing GUID-based paths remain supported.

- Set these values under the Function App's **Settings > Environment variables**,
  not in source control. Local settings are not deployed.
- The connection must be an account-key storage connection string with permission
  to create containers and read/write blobs. Identity-only `AzureWebJobsStorage`
  settings are not supported by this implementation.
- `DrawingStorageContainer` optionally selects the container; it defaults to
  `drawings`. The API creates it privately on the first upload. Do not make it public.
- A separate storage account/connection is recommended for production drawing data.
  Keep its account key in application settings or a Key Vault reference.
- Storage firewall/private endpoint rules must permit access from the Function App.
  Download links are read-only SAS URLs valid for 15 minutes; the user's browser
  must also be able to reach the storage endpoint. Treat those URLs as temporary
  credentials and do not log or share them.
- Web previews stream through the API using the existing authorization header, so
  Blob Storage CORS configuration is not required.

The existing project token is **not secure production authentication or project
authorization**. Private Blob Storage does not fix that limitation. Do not store
sensitive drawings until proper authentication and authorization are implemented.

### Drawing revisions

Before deploying the API/client revision-history feature, back up the database and
run [`007_drawing_revision_history.sql`](./DrawApi/Database/007_drawing_revision_history.sql)
after migration 006. It unifies level/floor values and preserves each existing
drawing as its current revision. New drawings begin at R0; each uploaded file
creates the next automatically numbered revision. The API deployment must follow
the migration so its revision endpoints have the required table. The dashboard
storage total includes files across all recorded revisions.

### Account registration and Google sign-in

Accounts can be created with email/password or Google sign-in without entering
project details. After first sign-in, the app requires the user to set up a project
before opening the workspace. Project setup creates the project and associates it
with the account. Google ID tokens are verified by the API against the configured
OAuth client IDs.

Before deploying this feature:

1. Back up the database and run
   [`006_allow_projectless_google_accounts.sql`](./DrawApi/Database/006_allow_projectless_google_accounts.sql).
   It adds a unique Google subject, indexed hashed setup-token and expiry columns,
   and allows `Users.ProjectId` to be null until project setup. Pending setup
   tokens expire after eight hours and are stored as hashes.
2. Create Google OAuth client IDs in Google Cloud Console. Use a Web client for
   DrawWeb and the mobile web build, plus Android and iOS clients for native builds.
   Configure the mobile app's package and bundle identifiers in Google Cloud to
   match the app being built.
3. Set the Azure Function App setting `GOOGLE_OAUTH_CLIENT_IDS` to a comma-separated
   list containing every allowed client ID. Do not put client secrets in the app.
4. Add these public client IDs as GitHub repository **Variables** for the build and
   deploy workflows: `GOOGLE_WEB_CLIENT_ID`, `GOOGLE_ANDROID_CLIENT_ID`, and
   `GOOGLE_IOS_CLIENT_ID`. The web/mobile Google buttons remain disabled until the
   corresponding client ID is configured.

For local builds, set `VITE_GOOGLE_CLIENT_ID` in DrawWeb and
`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`, and
`EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` in DrawMobile. The backend still requires
`GOOGLE_OAUTH_CLIENT_IDS` for token verification.

### Local development

The Functions development host stores uploaded drawing bytes under the current user's
local application-data directory in `DrawingHub/drawings`. Files are stored on that
machine only; SQL snapshots and deployments do not include them. Files uploaded
locally or with the old placeholder implementation must be uploaded again from
their detail page in Azure. Local download links expire after 15 minutes or when
the Functions process restarts; Blob download links survive restarts until expiry.
Set `DrawingStorageConnectionString` locally only when you intentionally want to
use Blob Storage instead of the local filesystem.

This local storage is disabled outside the development Functions host and on Azure.
Use only non-sensitive test drawings and do not expose the development host to
untrusted networks.
PDF previews use the browser's PDF viewer. DWG and DXF previews use the local
MLightCAD viewer and LibreDWG converter; LibreDWG is GPL-3.0 licensed. CAD files
are parsed in the browser without uploading them to a third-party service. The
viewer requires WebGL and locally available CAD fonts; missing fonts or unsupported
CAD entities can affect preview fidelity.

The CAD viewer uses `@mlightcad/libredwg-converter` 3.16.31 and
`@mlightcad/libredwg-web` 0.9.16, both GPL-3.0. Their source repositories are
<https://github.com/mlightcad/realdwg-web> and <https://github.com/mlightcad/libredwg-web>;
the build includes the GPL license in `cad-assets/LICENSE-GPL-3.0.txt`. Review and
fulfill the applicable license and corresponding-source requirements before distribution.
The viewer's exact lodash peer is overridden with 4.18.1 to avoid known advisories.

## Important business-rule clarification

Historical revisions are retained without a `SUPERSEDED` status, warning, or download-name prefix. The platform does not implement on-hold logic. Drawing register metadata should follow a configurable, ISO 19650-inspired naming/classification approach (originator, volume/system, level/location, type, role, discipline, classification, suitability, and CDE information status) while allowing project-specific conventions.
