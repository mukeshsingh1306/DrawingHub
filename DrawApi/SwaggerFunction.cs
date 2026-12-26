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
            "/v1/auth/logout": { "post": { "summary": "Logout", "security": [], "responses": { "200": { "description": "Logged out" } } } },
            "/v1/projects": {
              "get": { "summary": "List projects", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Project list" } } }
            },
            "/auth/register": { "post": { "summary": "Register project user", "security": [], "responses": { "201": { "description": "User registered" } } } },
            "/auth/login": { "post": { "summary": "Login with email and password", "security": [], "responses": { "200": { "description": "Authenticated" }, "401": { "description": "Invalid credentials" } } } },
            "/projects": { "post": { "summary": "Create project", "security": [{ "bearerAuth": [] }], "responses": { "201": { "description": "Project created" } } } },
            "/projects/current": { "get": { "summary": "Current project", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Current project" } } } },
            "/dashboard": { "get": { "summary": "Project-specific dashboard", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Dashboard" } } } },
            "/drawings": {
              "description": "GET lists drawings. QUERY searches the current project's drawing number, title, description, level/floor, tower, revision and file name using a JSON body such as {\"query\":\"ground floor\"}. Matching is a literal substring using the database collation. A non-empty query is required. QUERY is described by x-query because OpenAPI 3.0 does not support custom HTTP operations; use DrawingSearch.http or curl to call it.",
              "x-query": {
                "summary": "Search project drawings without modifying data",
                "security": [{ "bearerAuth": [] }],
                "requestBody": {
                  "required": true,
                  "content": {
                    "application/json": {
                      "schema": {
                        "type": "object",
                        "required": ["query"],
                        "properties": { "query": { "type": "string", "minLength": 1 } }
                      },
                      "example": { "query": "ground floor" }
                    }
                  }
                },
                "responses": {
                  "200": { "description": "Matching drawings in the existing items/page/pageSize/total envelope" },
                  "400": { "description": "Invalid JSON or missing, blank or non-string query" }
                }
              },
              "get": { "summary": "List project drawings", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Drawing list" } } },
              "post": { "summary": "Create project drawing with initial revision R0", "security": [{ "bearerAuth": [] }], "responses": { "201": { "description": "Drawing created" }, "422": { "description": "Unsupported file type" } } }
            },
            "/drawings/{drawingId}": {
              "get": { "summary": "Get project drawing", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Drawing" }, "404": { "description": "Drawing not found" } } },
              "put": { "summary": "Update project drawing", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Drawing updated" } } },
              "delete": { "summary": "Delete project drawing", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Drawing deleted" } } }
            },
            "/drawings/{drawingId}/versions": { "get": { "summary": "List all drawing revisions and their metadata", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Revision list" }, "404": { "description": "Drawing not found" } } } },
            "/drawings/{drawingId}/versions/{versionId}": { "put": { "summary": "Edit a revision and optionally make it current", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Revision updated" }, "404": { "description": "Revision not found" } } } },
            "/drawings/{drawingId}/upload": { "post": { "summary": "Upload a new automatically numbered drawing revision", "security": [{ "bearerAuth": [] }], "parameters": [{ "name": "drawingId", "in": "path", "required": true, "schema": { "type": "string", "format": "uuid" } }, { "name": "fileName", "in": "query", "required": true, "schema": { "type": "string" } }], "requestBody": { "required": true, "content": { "application/octet-stream": { "schema": { "type": "string", "format": "binary" } } } }, "responses": { "200": { "description": "New revision saved and made current" }, "400": { "description": "Invalid filename or empty file" }, "404": { "description": "Drawing not found" }, "415": { "description": "Send application/octet-stream" }, "422": { "description": "Unsupported file type" }, "503": { "description": "Storage unavailable or not configured" } } } },
            "/drawings/{drawingId}/versions/{versionId}/upload": { "post": { "summary": "Replace the file for an existing revision", "security": [{ "bearerAuth": [] }], "parameters": [{ "name": "drawingId", "in": "path", "required": true, "schema": { "type": "string", "format": "uuid" } }, { "name": "versionId", "in": "path", "required": true, "schema": { "type": "string", "format": "uuid" } }, { "name": "fileName", "in": "query", "required": true, "schema": { "type": "string" } }], "requestBody": { "required": true, "content": { "application/octet-stream": { "schema": { "type": "string", "format": "binary" } } } }, "responses": { "200": { "description": "Existing revision file replaced" }, "404": { "description": "Revision not found" }, "503": { "description": "Storage unavailable or not configured" } } } },
            "/drawings/{drawingId}/download": { "get": { "summary": "Get a 15-minute read-only download URL, or stream preview bytes", "security": [{ "bearerAuth": [] }], "parameters": [{ "name": "drawingId", "in": "path", "required": true, "schema": { "type": "string", "format": "uuid" } }, { "name": "content", "in": "query", "schema": { "type": "boolean", "default": false }, "description": "Set true to stream file bytes through the API for preview without Blob CORS." }, { "name": "revisionId", "in": "query", "schema": { "type": "string", "format": "uuid" }, "description": "Select a specific revision; omitted selects the current revision." }], "responses": { "200": { "description": "Temporary download URL, or binary file when content=true", "content": { "application/json": { "schema": { "type": "object", "properties": { "drawingId": { "type": "string", "format": "uuid" }, "downloadUrl": { "type": "string", "format": "uri" }, "expiresAtUtc": { "type": "string", "format": "date-time" } } } }, "application/octet-stream": { "schema": { "type": "string", "format": "binary" } } } }, "404": { "description": "Drawing or file not found; local files must be re-uploaded in Azure" }, "503": { "description": "Storage unavailable or not configured" } } } },
            "/drawings/file/{ticketId}": { "get": { "summary": "Download a development file with a temporary ticket", "security": [], "parameters": [{ "name": "ticketId", "in": "path", "required": true, "schema": { "type": "string", "format": "uuid" } }], "responses": { "200": { "description": "Drawing file", "content": { "application/octet-stream": { "schema": { "type": "string", "format": "binary" } } } }, "404": { "description": "Ticket or file unavailable" } } } }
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
