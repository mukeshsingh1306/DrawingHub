using System.Net;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace DrawApi;

public sealed class SwaggerFunction
{
    private const string SwaggerUiHtml = """
        <!doctype html>
        <html lang="en">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>DrawApi Swagger UI</title>
          <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css">
        </head>
        <body>
          <div id="swagger-ui"></div>
          <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
          <script>
            SwaggerUIBundle({
              url: "/api/swagger.json",
              dom_id: "#swagger-ui",
              presets: [SwaggerUIBundle.presets.apis]
            });
          </script>
        </body>
        </html>
        """;

    private const string OpenApiJson = """
        {
          "openapi": "3.0.3",
          "info": {
            "title": "DrawApi",
            "version": "1.0.0"
          },
          "servers": [{ "url": "/api" }],
          "components": {
            "securitySchemes": {
              "bearerAuth": {
                "type": "http",
                "scheme": "bearer",
                "bearerFormat": "JWT"
              }
            },
            "schemas": {
              "ProblemDetails": {
                "type": "object",
                "properties": {
                  "type": { "type": "string" },
                  "title": { "type": "string" },
                  "status": { "type": "integer" },
                  "code": { "type": "string" }
                }
              }
            }
          },
          "paths": {
            "/health": {
              "get": {
                "summary": "Check API and SQL Server health",
                "responses": {
                  "200": {
                    "description": "The API and database are healthy",
                    "content": {
                      "application/json": {
                        "schema": {
                          "type": "object",
                          "properties": {
                            "status": { "type": "string" },
                            "database": { "type": "string" },
                            "sqlErrorNumber": { "type": "integer", "nullable": true }
                          }
                        }
                      }
                    }
                  },
                  "503": { "description": "The database is unavailable" }
                }
              }
            },
            "/v1/auth/register-project": { "post": { "summary": "Register a project and initial administrator", "security": [], "responses": { "201": { "description": "Project registered" }, "400": { "description": "Validation error" } } } },
            "/v1/auth/verify-email": { "post": { "summary": "Verify email", "security": [], "responses": { "200": { "description": "Verified" } } } },
            "/v1/auth/verify-phone": { "post": { "summary": "Verify phone", "security": [], "responses": { "200": { "description": "Verified" } } } },
            "/v1/auth/login": { "post": { "summary": "Login", "security": [], "responses": { "200": { "description": "Authenticated" }, "401": { "description": "Unauthenticated" } } } },
            "/v1/auth/refresh": { "post": { "summary": "Refresh access token", "security": [], "responses": { "200": { "description": "Token refreshed" } } } },
            "/v1/auth/logout": { "post": { "summary": "Logout", "security": [], "responses": { "200": { "description": "Logged out" } } } },
            "/v1/auth/forgot-password": { "post": { "summary": "Request password reset", "security": [], "responses": { "200": { "description": "Reset requested" } } } },
            "/v1/auth/reset-password": { "post": { "summary": "Reset password", "security": [], "responses": { "200": { "description": "Password reset" } } } },
            "/v1/auth/me": { "get": { "summary": "Current user", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Current user" } } } },
            "/v1/projects": {
              "get": { "summary": "List projects", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Project list" } } }
            },
            "/v1/projects/{projectId}": {
              "get": { "summary": "Get project", "security": [{ "bearerAuth": [] }], "parameters": [{ "name": "projectId", "in": "path", "required": true, "schema": { "type": "string", "format": "uuid" } }], "responses": { "200": { "description": "Project" }, "404": { "description": "Hidden or missing project" } } },
              "put": { "summary": "Update project", "security": [{ "bearerAuth": [] }], "parameters": [{ "name": "projectId", "in": "path", "required": true, "schema": { "type": "string", "format": "uuid" } }], "responses": { "200": { "description": "Updated" } } }
            },
            "/v1/projects/{projectId}/members": { "get": { "summary": "List project members", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Member list" } } } },
            "/v1/projects/{projectId}/invitations": { "post": { "summary": "Create invitation", "security": [{ "bearerAuth": [] }], "responses": { "201": { "description": "Invitation created" } } } },
            "/v1/invitations/accept": { "post": { "summary": "Accept invitation", "security": [], "responses": { "200": { "description": "Invitation accepted" } } } },
            "/v1/projects/{projectId}/invitations/{invitationId}/resend": { "post": { "summary": "Resend invitation", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Invitation resent" } } } },
            "/v1/projects/{projectId}/invitations/{invitationId}": { "delete": { "summary": "Delete invitation", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Invitation deleted" } } } },
            "/v1/projects/{projectId}/members/{userId}": {
              "patch": { "summary": "Change member role or status", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Member updated" }, "403": { "description": "Permission denied" } } },
              "delete": { "summary": "Soft-remove member", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Member removed" } } }
            },
            "/v1/projects/{projectId}/drawings": {
              "get": { "summary": "Search drawings", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Drawing list" } } },
              "post": { "summary": "Create drawing", "security": [{ "bearerAuth": [] }], "responses": { "201": { "description": "Drawing created" }, "409": { "description": "Duplicate drawing number" } } }
            },
            "/v1/projects/{projectId}/drawings/{drawingId}": {
              "get": { "summary": "Get drawing", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Drawing" }, "404": { "description": "Hidden or missing drawing" } } },
              "put": { "summary": "Update drawing", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Drawing updated" } } }
            },
            "/v1/projects/{projectId}/drawings/{drawingId}/levels": {
              "get": { "summary": "List drawing levels", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Level list" } } },
              "put": { "summary": "Replace drawing levels", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Levels updated" } } }
            },
            "/v1/projects/{projectId}/drawings/{drawingId}/revisions": {
              "get": { "summary": "List revisions", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Revision list" } } },
              "post": { "summary": "Create revision", "security": [{ "bearerAuth": [] }], "responses": { "201": { "description": "Revision created" }, "409": { "description": "Duplicate revision code" } } }
            },
            "/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}": { "get": { "summary": "Get revision", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Revision" }, "404": { "description": "Hidden or missing revision" } } } },
            "/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/submit-review": { "post": { "summary": "Submit revision for review", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Submitted" }, "409": { "description": "Invalid transition" } } } },
            "/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/request-changes": { "post": { "summary": "Request revision changes", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Changes requested" }, "409": { "description": "Invalid transition" } } } },
            "/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/submit-approval": { "post": { "summary": "Submit revision for approval", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Submitted" }, "409": { "description": "Invalid transition" } } } },
            "/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/approve": { "post": { "summary": "Approve revision", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Approved" }, "409": { "description": "Invalid transition" } } } },
            "/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/reject": { "post": { "summary": "Reject revision", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Rejected" }, "409": { "description": "Invalid transition" } } } },
            "/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/release-gfc": { "post": { "summary": "Atomically release GFC revision", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Released" }, "409": { "description": "GFC release conflict" } } } },
            "/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/lift-hold": { "post": { "summary": "Lift revision hold", "security": [{ "bearerAuth": [] }], "responses": { "409": { "description": "OnHold is unsupported" } } } },
            "/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/history": { "get": { "summary": "Revision workflow history", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Workflow history" } } } },
            "/v1/projects/{projectId}/files/upload-session": { "post": { "summary": "Create upload session", "security": [{ "bearerAuth": [] }], "responses": { "201": { "description": "Upload session created" } } } },
            "/v1/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/files/complete": { "post": { "summary": "Complete immutable file upload", "security": [{ "bearerAuth": [] }], "responses": { "201": { "description": "File metadata created" }, "409": { "description": "Duplicate file" } } } },
            "/v1/projects/{projectId}/files/{fileId}": { "get": { "summary": "Get file metadata", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "File metadata" }, "404": { "description": "Hidden or missing file" } } } },
            "/v1/projects/{projectId}/files/{fileId}/download": { "get": { "summary": "Get read-only download URL", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Download URL" }, "404": { "description": "Hidden or missing file" } } } },
            "/v1/projects/{projectId}/dashboard": { "get": { "summary": "Project dashboard", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Dashboard metrics" } } } }
          }
        }
        """;

    [Function("SwaggerUi")]
    public async Task<HttpResponseData> Ui(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "swagger")] HttpRequestData request)
    {
        var response = request.CreateResponse(HttpStatusCode.OK);
        response.Headers.Add("Content-Type", "text/html");
        await response.WriteStringAsync(SwaggerUiHtml);
        return response;
    }

    [Function("SwaggerJson")]
    public async Task<HttpResponseData> Json(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "swagger.json")] HttpRequestData request)
    {
        var response = request.CreateResponse(HttpStatusCode.OK);
        response.Headers.Add("Content-Type", "application/json");
        await response.WriteStringAsync(OpenApiJson);
        return response;
    }
}
