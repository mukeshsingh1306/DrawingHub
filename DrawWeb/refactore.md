# Business Logic and Database Refactoring Specification

## 1. Objective

Simplify the Construction Drawing Management Platform by introducing a project-based user model and a single drawing table.

The database, Azure Functions API, React web application and React Native mobile application must all follow the revised business logic.

## 2. Database Changes

### 2.1 Clean Existing Data

- Remove all existing records from the database tables as part of the initial migration.
- Take a complete database backup before cleaning.
- Preserve essential database schema objects unless explicitly removed below.
- Respect foreign key dependencies when deleting records.
- Reset identity values where applicable.
- Do not execute destructive operations automatically during normal application startup.

### 2.2 User Table

Modify the existing `Users` table.

Required columns:

| Column | Description |
|---|---|
| UserId | Primary key |
| ProjectId | Mandatory foreign key referencing Projects |
| Name | User's full name |
| Email | Unique login email |
| PhoneNumber | Contact number |
| PasswordHash | Secure password hash |
| IsActive | Account active status |
| CreatedAt | Account creation timestamp |
| UpdatedAt | Last update timestamp |

Rules:

- `ProjectId` must be NOT NULL.
- Every user must belong to exactly one project.
- One project can have multiple users.
- A user cannot access another project's information.
- Project association must be assigned during registration or invitation acceptance.
- Project association cannot be changed through normal user profile updates.

### 2.3 Single Drawing Table

Create or refactor the database to use only one table for drawing information.

Table name: `Drawings`

| Column | Description |
|---|---|
| DrawingId | Primary key |
| ProjectId | Mandatory project foreign key |
| DrawingNumber | Drawing identification number |
| Title | Drawing title |
| Level | Building level |
| FloorLevel | Floor number or floor designation |
| Tower | Tower or building identifier |
| Revision | Drawing revision identifier |
| DrawingDate | Drawing issue or drawing date |
| DrawingFilePath | Uploaded drawing storage path |
| FileName | Original uploaded file name |
| FileType | DWG, DXF or PDF |
| FileSize | Uploaded file size |
| Description | Optional drawing description |
| UploadedBy | User who uploaded the drawing |
| UploadedAt | Upload timestamp |
| UpdatedAt | Last update timestamp |

Required database constraints:

- `DrawingId` is the primary key.
- `ProjectId` is mandatory.
- `DrawingNumber` is mandatory.
- `DrawingFilePath` is mandatory.
- `FileType` must be restricted to DWG, DXF or PDF.
- Every drawing must belong to an existing project.
- Every drawing upload must be associated with an authenticated user belonging to that project.

Recommended indexes:

- Index on `ProjectId`.
- Index on `(ProjectId, DrawingNumber)`.
- Index on `(ProjectId, Level, Tower)`.
- Index on `(ProjectId, Revision)`.

### 2.4 Remove Existing Drawing-Related Tables

Remove the existing drawing-related tables that are no longer required, including separate tables for:

- Drawing revisions
- Drawing levels
- Drawing files
- Drawing workflow events
- Drawing approvals
- Other drawing-specific supporting entities

Move the required drawing information into the single `Drawings` table before dropping the old tables if existing data needs to be retained.

The final implementation must not depend on separate drawing-related tables.

### 2.5 Project Table

Retain the `Projects` table.

All drawings and users must be associated with a valid project.

## 3. User Authentication and Project-Level Data Isolation

### 3.1 Login

Users will authenticate using their registered email and secure password.

After successful authentication:

1. Validate user credentials.
2. Retrieve the authenticated user's `UserId`.
3. Retrieve the user's mandatory `ProjectId`.
4. Generate an authentication token containing the user identity and project association.
5. Return the authenticated user's profile and project details.

### 3.2 Project-Level Access

A logged-in user must only be able to see information belonging to their associated project.

Example:

- User A belongs to Project 101.
- User B belongs to Project 202.
- User A can access only Project 101 drawings.
- User B can access only Project 202 drawings.

This restriction must be enforced at the API and database query levels.

Never rely only on frontend filtering for project security.

### 3.3 Authorization Rules

- Derive `ProjectId` from the authenticated user on the server.
- Do not trust a client-supplied `ProjectId`.
- Validate project ownership for every drawing read, create, update and delete request.
- Prevent users from accessing drawings using another project's DrawingId.
- Prevent unauthorized users from changing another project's records.

## 4. Drawing File Management

### 4.1 Supported Formats

Only the following drawing file formats are supported:

| Format | Extension |
|---|---|
| AutoCAD Drawing | .dwg |
| AutoCAD Drawing Exchange | .dxf |
| Portable Document Format | .pdf |

Reject all other file formats.

### 4.2 Upload Logic

1. User logs in.
2. User opens the drawing upload screen.
3. User enters drawing metadata.
4. User selects a DWG, DXF or PDF file.
5. API validates file extension, content type and file size.
6. API determines the authenticated user's ProjectId.
7. API uploads the file to private Azure Blob Storage.
8. API saves the uploaded file path and metadata in the `Drawings` table.
9. API returns the saved drawing details.

### 4.3 File Storage

- Store files in private Azure Blob Storage.
- Organize files by project.
- Generate unique storage paths.
- Never expose storage account credentials to web or mobile clients.
- Use authorized short-lived download URLs.
- Prevent accidental file overwrites.
- Delete a file from storage only through an authorized API operation.

Suggested storage structure:

`drawings/{ProjectId}/{DrawingId}/{FileName}`

## 5. Azure Functions API Refactoring

Refactor the existing Azure Functions application.

Preserve the existing hosting model, Swagger configuration and working endpoints.

### 5.1 Authentication APIs

- POST `/api/auth/register`
- POST `/api/auth/login`
- POST `/api/auth/forgot-password`
- POST `/api/auth/reset-password`
- GET `/api/auth/me`

### 5.2 Project APIs

- POST `/api/projects`
- GET `/api/projects/current`
- GET `/api/projects/current/users`

### 5.3 Drawing APIs

- GET `/api/drawings`
- GET `/api/drawings/{drawingId}`
- POST `/api/drawings`
- PUT `/api/drawings/{drawingId}`
- DELETE `/api/drawings/{drawingId}`
- POST `/api/drawings/{drawingId}/upload`
- GET `/api/drawings/{drawingId}/download`

### 5.4 API Requirements

- All drawing endpoints must enforce project-level authorization.
- All drawing queries must filter using the authenticated user's ProjectId.
- Validate file formats and file sizes.
- Validate drawing metadata.
- Store files in private Blob Storage.
- Store file paths and drawing metadata in the single Drawings table.
- Return consistent HTTP status codes and error responses.
- Update Swagger/OpenAPI documentation.
- Implement logging and exception handling.

## 6. React Web Application Refactoring

Refactor the existing React application to follow the simplified database and API design.

### 6.1 Login

- Email and password authentication.
- Secure token handling.
- Redirect authenticated users to their project dashboard.

### 6.2 Dashboard

Display:
- Total drawings.
- Recent uploads.
- Drawings by level.
- Drawings by tower.
- Drawings by file type.

All dashboard data must belong to the logged-in user's project.

### 6.3 Drawing Register

Display:

- Drawing number
- Title
- Level
- Floor level
- Tower
- Revision
- Drawing date
- File name
- File type
- Uploaded by
- Uploaded date

### 6.4 Search and Filters

Support:

- Drawing number
- Drawing title
- Level
- Floor level
- Tower
- Revision
- Drawing date
- File type

Search results must always be restricted to the authenticated user's project.

### 6.5 Drawing Upload

Provide a form with:

- Drawing number
- Title
- Level
- Floor level
- Tower
- Revision
- Drawing date
- Description
- Drawing file upload

Only DWG, DXF and PDF files should be selectable.

### 6.6 Drawing Details

Display drawing metadata and provide:

- Preview PDF files.
- Download PDF files.
- Download AutoCAD files.
- Edit drawing metadata.
- Delete drawing through authorized API operations.

## 7. React Native Mobile Application Refactoring

Update the mobile application to use the same APIs and business rules as the web application.

Features:

- Secure login.
- Project-specific dashboard.
- Drawing search.
- Drawing register.
- Drawing details.
- Drawing upload.
- PDF preview.
- AutoCAD file download.
- Drawing metadata editing.
- Authorized drawing deletion.

All API requests must use the authenticated user's project context.

## 8. Security Requirements

- Use secure password hashing or a trusted identity provider.
- Store authentication tokens securely.
- Enforce project-level authorization in the backend.
- Use private Azure Blob Storage.
- Use short-lived SAS URLs for file transfers.
- Validate uploaded file content, not just file extensions.
- Never expose SQL connection strings or Blob Storage credentials to clients.
- Record important operations in application logs.
- Do not log passwords, access tokens or secrets.

## 9. Database and Application Acceptance Criteria

### Database

- [ ] Existing data is cleaned after backup.
- [ ] Users table contains mandatory ProjectId.
- [ ] Each user belongs to exactly one project.
- [ ] Projects can contain multiple users.
- [ ] Only one Drawings table stores drawing metadata and file paths.
- [ ] Old drawing-related tables are removed.
- [ ] Drawing file types are restricted to DWG, DXF and PDF.

### API

- [ ] Login returns authenticated user and project context.
- [ ] All drawing endpoints enforce ProjectId.
- [ ] Users cannot access another project's drawings.
- [ ] Drawing upload saves files to Blob Storage.
- [ ] Drawing metadata is saved in Drawings.
- [ ] Swagger documentation is updated.

### Web

- [ ] Login works.
- [ ] Dashboard displays project-specific information.
- [ ] Drawing search works.
- [ ] Drawing upload works.
- [ ] Drawing details and downloads work.
- [ ] No cross-project data is visible.

### Mobile

- [ ] Login works.
- [ ] Dashboard displays project-specific information.
- [ ] Drawing search works.
- [ ] Drawing upload works.
- [ ] PDF preview and file download work.
- [ ] No cross-project data is visible.

## 10. GitHub Copilot Implementation Instructions

Implement these changes across the existing repository.

Before modifying code:

1. Inspect the complete repository structure.
2. Identify the existing database schema and migration approach.
3. Identify the existing Azure Functions API structure.
4. Identify the existing React web application.
5. Identify the existing React Native mobile application.
6. Identify all dependencies on the old drawing-related tables.

Implementation rules:

- Do not create duplicate API projects.
- Do not replace the existing Azure Functions hosting model.
- Do not introduce unnecessary database tables.
- Keep the Drawings table as the only drawing-specific data table.
- Update API contracts and shared types consistently.
- Refactor both web and mobile applications.
- Remove obsolete services, models, DTOs, screens and components.
- Update Swagger/OpenAPI.
- Add database migration scripts.
- Add unit and integration tests.
- Build all applications and fix compilation errors.

**Important:** Generate a database backup and review the destructive migration before execution. Do not automatically clean production data or drop tables without explicit deployment approval.

The final implementation must be consistent across the database, API, web and mobile applications.
