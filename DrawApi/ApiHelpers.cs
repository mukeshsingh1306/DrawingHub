using System.Net;
using System.Text.Json;
using Microsoft.Azure.Functions.Worker.Http;
using Microsoft.Data.SqlClient;

namespace DrawApi;

internal static class ApiHelpers
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = false
    };

    public static string? ConnectionString =>
        Environment.GetEnvironmentVariable("SqlConnectionString");

    public static async Task<HttpResponseData> Json(
        HttpRequestData request,
        HttpStatusCode status,
        object body)
    {
        var response = request.CreateResponse(status);
        response.Headers.Add("Content-Type", "application/json");
        response.Headers.Add("Access-Control-Allow-Origin", "*");
        response.Headers.Add("Access-Control-Allow-Headers", "content-type, authorization");
        response.Headers.Add("Access-Control-Allow-Methods", "GET, QUERY, POST, PUT, PATCH, DELETE, OPTIONS");
        await response.WriteStringAsync(JsonSerializer.Serialize(body, JsonOptions));
        return response;
    }

    public static async Task<T?> ReadJson<T>(HttpRequestData request)
    {
        if (request.Body is null)
            return default;

        try
        {
            return await JsonSerializer.DeserializeAsync<T>(request.Body, new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true
            });
        }
        catch (JsonException)
        {
            return default;
        }
    }

    public static SqlConnection Connection()
    {
        if (string.IsNullOrWhiteSpace(ConnectionString))
            throw new InvalidOperationException("SqlConnectionString is not configured.");

        return new SqlConnection(ConnectionString);
    }

    public static Guid GetProjectId(HttpRequestData request)
    {
        if (request.Headers.TryGetValues("Authorization", out var values))
        {
            var authorization = values.FirstOrDefault() ?? string.Empty;
            const string prefix = "Bearer ";
            if (authorization.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
            {
                var token = authorization[prefix.Length..].Trim();
                if (token.StartsWith("project:", StringComparison.OrdinalIgnoreCase))
                    token = token["project:".Length..];
                return Guid.TryParse(token, out var projectId) ? projectId : Guid.Empty;
            }
            return Guid.Empty;
        }
        return Guid.Parse("20000000-0000-0000-0000-000000000001");
    }

    public static async Task<bool> ColumnExists(
        SqlConnection connection,
        string tableName,
        string columnName)
    {
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID(@TableName) AND name=@ColumnName;";
        command.Parameters.AddWithValue("@TableName", tableName);
        command.Parameters.AddWithValue("@ColumnName", columnName);
        return await command.ExecuteScalarAsync() is not null;
    }

    public static async Task<HttpResponseData> Problem(
        HttpRequestData request,
        HttpStatusCode status,
        string code,
        string message)
    {
        return await Json(request, status, new
        {
            type = "https://datatracker.ietf.org/doc/html/rfc9110",
            title = message,
            status = (int)status,
            code
        });
    }
}
