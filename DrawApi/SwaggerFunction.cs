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
            }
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
