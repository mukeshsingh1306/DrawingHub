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
            "/v1/projects/{projectId}/drawings": {
              "get": { "summary": "Search drawings", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Drawing list" } } },
              "post": { "summary": "Create drawing", "security": [{ "bearerAuth": [] }], "responses": { "201": { "description": "Drawing created" }, "409": { "description": "Duplicate drawing number" } } }
            },
            "/v1/projects/{projectId}/drawings/{drawingId}": {
              "get": { "summary": "Get drawing", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Drawing" }, "404": { "description": "Hidden or missing drawing" } } },
              "put": { "summary": "Update drawing", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Drawing updated" } } }
            },
            "/v1/projects/{projectId}/files/upload-session": { "post": { "summary": "Create upload session", "security": [{ "bearerAuth": [] }], "responses": { "201": { "description": "Upload session created" } } } },
            "/v1/projects/{projectId}/dashboard": { "get": { "summary": "Project dashboard", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Dashboard metrics" } } } },
            "/auth/register": { "post": { "summary": "Register project user", "security": [], "responses": { "201": { "description": "User registered" } } } },
            "/auth/login": { "post": { "summary": "Login with email and password", "security": [], "responses": { "200": { "description": "Authenticated" }, "401": { "description": "Invalid credentials" } } } },
            "/auth/forgot-password": { "post": { "summary": "Request password reset", "security": [], "responses": { "200": { "description": "Reset requested" } } } },
            "/auth/reset-password": { "post": { "summary": "Reset password", "security": [], "responses": { "200": { "description": "Password reset" } } } },
            "/auth/me": { "get": { "summary": "Current user and project", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Current user" } } } },
            "/projects": { "post": { "summary": "Create project", "security": [{ "bearerAuth": [] }], "responses": { "201": { "description": "Project created" } } } },
            "/projects/current": { "get": { "summary": "Current project", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Current project" } } } },
            "/dashboard": { "get": { "summary": "Project-specific dashboard", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Dashboard" } } } },
            "/drawings": {
              "description": "GET lists drawings. QUERY searches the current project's drawing number, title, description, level, floor level, tower, revision and file name using a JSON body such as {\"query\":\"ground floor\"}. Matching is a literal substring using the database collation. A non-empty query is required. QUERY is described by x-query because OpenAPI 3.0 does not support custom HTTP operations; use DrawingSearch.http or curl to call it.",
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
              "post": { "summary": "Create project drawing", "security": [{ "bearerAuth": [] }], "responses": { "201": { "description": "Drawing created" }, "422": { "description": "Unsupported file type" } } }
            },
            "/drawings/{drawingId}": {
              "get": { "summary": "Get project drawing", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Drawing" }, "404": { "description": "Drawing not found" } } },
              "put": { "summary": "Update project drawing", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Drawing updated" } } },
              "delete": { "summary": "Delete project drawing", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Drawing deleted" } } }
            },
            "/drawings/{drawingId}/upload": { "post": { "summary": "Validate drawing upload", "security": [{ "bearerAuth": [] }], "responses": { "202": { "description": "Upload accepted" } } } },
            "/drawings/{drawingId}/download": { "get": { "summary": "Get drawing download URL", "security": [{ "bearerAuth": [] }], "responses": { "200": { "description": "Download URL" } } } }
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
