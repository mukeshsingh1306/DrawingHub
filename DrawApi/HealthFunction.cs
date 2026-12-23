using System.Net;
using System.Text.Json;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;
using Microsoft.Data.SqlClient;

namespace DrawApi;

public sealed class HealthFunction
{
    [Function("Health")]
    public async Task<HttpResponseData> Run(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "health")] HttpRequestData request)
    {
        var connectionString = Environment.GetEnvironmentVariable("SqlConnectionString");
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            return await CreateJsonResponse(
                request,
                HttpStatusCode.InternalServerError,
                new HealthResponse("unconfigured", "DrawHub", null));
        }

        try
        {
            await using var connection = new SqlConnection(connectionString);
            await connection.OpenAsync();

            await using var command = connection.CreateCommand();
            command.CommandText = "SELECT 1";
            await command.ExecuteScalarAsync();

            return await CreateJsonResponse(
                request,
                HttpStatusCode.OK,
                new HealthResponse("healthy", "DrawHub", null));
        }
        catch (SqlException exception)
        {
            return await CreateJsonResponse(
                request,
                HttpStatusCode.ServiceUnavailable,
                new HealthResponse("degraded", "DrawHub", exception.Number));
        }
    }

    private static async Task<HttpResponseData> CreateJsonResponse(
        HttpRequestData request,
        HttpStatusCode statusCode,
        HealthResponse body)
    {
        var response = request.CreateResponse(statusCode);
        response.Headers.Add("Content-Type", "application/json");
        response.Headers.Add("Access-Control-Allow-Origin", "*");
        response.Headers.Add("Access-Control-Allow-Headers", "content-type, authorization");
        response.Headers.Add("Access-Control-Allow-Methods", "GET, OPTIONS");

        var json = JsonSerializer.Serialize(
            body,
            new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase });

        await response.WriteStringAsync(json);
        return response;
    }
}

public sealed record HealthResponse(string Status, string Database, int? SqlErrorNumber);
