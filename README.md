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

## Important business-rule clarification

Historical revisions are retained without a `SUPERSEDED` status, warning, or download-name prefix. The platform does not implement on-hold logic. Drawing register metadata should follow a configurable, ISO 19650-inspired naming/classification approach (originator, volume/system, level/location, type, role, discipline, classification, suitability, and CDE information status) while allowing project-specific conventions.
