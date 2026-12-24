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

## Local development drawing files

The Functions development host stores uploaded drawing bytes under the current user's
local application-data directory in `DrawingHub/drawings`. Files are stored on that
machine only; SQL snapshots do not include them. Previously placeholder-uploaded
drawings must be uploaded again from their detail page. Download links expire after
15 minutes or when the Functions process restarts.

This local storage is disabled outside the development Functions host and on Azure.
The existing project token is not secure authentication: use only non-sensitive
test drawings and do not expose the development host to untrusted networks. Production
storage requires private Blob Storage and proper authentication and authorization.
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
