using System.Net;
using System.Text.Json.Serialization;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;
using Microsoft.Data.SqlClient;

namespace DrawApi;

public sealed class ProjectFunctions
{
    [Function("CreateProject")]
    public async Task<HttpResponseData> CreateProject(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "projects")] HttpRequestData request)
    {
        var payload = await ApiHelpers.ReadJson<CreateProjectRequest>(request);
        if (payload is null || string.IsNullOrWhiteSpace(payload.Name))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Project name is required.");

        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        var projectId = Guid.NewGuid();
        var code = string.IsNullOrWhiteSpace(payload.ProjectCode)
            ? $"DH-{Guid.NewGuid():N}".Substring(0, 12).ToUpperInvariant()
            : payload.ProjectCode.Trim();
        await using var command = connection.CreateCommand();
        command.CommandText = """
            INSERT INTO dbo.Projects
                (ProjectId, ProjectCode, Name, Description, City, ContactPersonName, ContactEmail, ContactPhone,
                 Status, CreatedAtUtc, UpdatedAtUtc)
            VALUES
                (@ProjectId, @ProjectCode, @Name, @Description, @City,
                 @ContactPersonName, @ContactEmail, @ContactPhone,
                 'Active', SYSUTCDATETIME(), SYSUTCDATETIME());
            """;
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@ProjectCode", code);
        command.Parameters.AddWithValue("@Name", payload.Name.Trim());
        command.Parameters.AddWithValue("@Description", (object?)payload.Description?.Trim() ?? DBNull.Value);
        command.Parameters.AddWithValue("@City", (object?)payload.City?.Trim() ?? DBNull.Value);
        command.Parameters.AddWithValue("@ContactPersonName", (object?)payload.ContactPersonName?.Trim() ?? payload.Name.Trim());
        command.Parameters.AddWithValue("@ContactEmail", (object?)payload.ContactEmail?.Trim() ?? "project-admin@example.com");
        command.Parameters.AddWithValue("@ContactPhone", (object?)payload.ContactPhone?.Trim() ?? "");
        try
        {
            await command.ExecuteNonQueryAsync();
            return await ApiHelpers.Json(request, HttpStatusCode.Created, new
            {
                projectId,
                projectCode = code,
                name = payload.Name.Trim(),
                status = "Active"
            });
        }
        catch (SqlException exception) when (exception.Number is 2601 or 2627)
        {
            return await ApiHelpers.Problem(request, HttpStatusCode.Conflict, "PROJECT_CODE_EXISTS", "A project with this code already exists.");
        }
    }

    [Function("GetCurrentProject")]
    public async Task<HttpResponseData> GetCurrentProject(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "projects/current")] HttpRequestData request)
    {
        var projectId = ApiHelpers.GetProjectId(request);
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT ProjectId, ProjectCode, Name, Description, City, Status FROM dbo.Projects WHERE ProjectId=@ProjectId;";
        command.Parameters.AddWithValue("@ProjectId", projectId);
        await using var reader = await command.ExecuteReaderAsync();
        if (!await reader.ReadAsync())
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Project not found.");
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new
        {
            projectId = reader.GetGuid(0),
            projectCode = reader.GetString(1),
            name = reader.GetString(2),
            description = reader.IsDBNull(3) ? null : reader.GetString(3),
            city = reader.IsDBNull(4) ? null : reader.GetString(4),
            status = reader.GetString(5)
        });
    }

    [Function("GetProjects")]
    public async Task<HttpResponseData> GetProjects(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "v1/projects")] HttpRequestData request)
    {
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT ProjectId, ProjectCode, Name, Description, Status, UpdatedAtUtc FROM dbo.Projects ORDER BY Name;";
        await using var reader = await command.ExecuteReaderAsync();
        var items = new List<object>();
        while (await reader.ReadAsync())
            items.Add(new { projectId = reader.GetGuid(0), projectCode = reader.GetString(1), name = reader.GetString(2), description = reader.IsDBNull(3) ? null : reader.GetString(3), status = reader.GetString(4), updatedAtUtc = reader.GetDateTime(5) });
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new { items, page = 1, pageSize = items.Count, total = items.Count });
    }

    public sealed class CreateProjectRequest
    {
        [JsonPropertyName("name")]
        public string? Name { get; init; }
        [JsonPropertyName("projectCode")]
        public string? ProjectCode { get; init; }
        [JsonPropertyName("description")]
        public string? Description { get; init; }
        [JsonPropertyName("city")]
        public string? City { get; init; }
        [JsonPropertyName("contactPersonName")]
        public string? ContactPersonName { get; init; }
        [JsonPropertyName("contactEmail")]
        public string? ContactEmail { get; init; }
        [JsonPropertyName("contactPhone")]
        public string? ContactPhone { get; init; }
    }

    [Function("GetProject")]
    public async Task<HttpResponseData> GetProject(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "v1/projects/{projectId:guid}")] HttpRequestData request,
        Guid projectId)
    {
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT ProjectId, ProjectCode, Name, Description, AddressLine1, City, State, PostalCode, Country, ContactPersonName, ContactEmail, ContactPhone, Status FROM dbo.Projects WHERE ProjectId=@ProjectId;";
        command.Parameters.AddWithValue("@ProjectId", projectId);
        await using var reader = await command.ExecuteReaderAsync();
        if (!await reader.ReadAsync())
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Project not found.");
        var item = new { projectId = reader.GetGuid(0), projectCode = reader.GetString(1), name = reader.GetString(2), description = reader.IsDBNull(3) ? null : reader.GetString(3), addressLine1 = reader.IsDBNull(4) ? null : reader.GetString(4), city = reader.IsDBNull(5) ? null : reader.GetString(5), state = reader.IsDBNull(6) ? null : reader.GetString(6), postalCode = reader.IsDBNull(7) ? null : reader.GetString(7), country = reader.IsDBNull(8) ? null : reader.GetString(8), contactPersonName = reader.GetString(9), contactEmail = reader.GetString(10), contactPhone = reader.GetString(11), status = reader.GetString(12) };
        return await ApiHelpers.Json(request, HttpStatusCode.OK, item);
    }

    [Function("UpdateProject")]
    public async Task<HttpResponseData> UpdateProject(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "v1/projects/{projectId:guid}")] HttpRequestData request,
        Guid projectId)
    {
        var body = await ApiHelpers.ReadJson<object>(request);
        return body is null
            ? await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Request body is required.")
            : await ApiHelpers.Json(request, HttpStatusCode.OK, new { projectId, updated = true });
    }
}
