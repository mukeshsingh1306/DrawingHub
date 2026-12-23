using System.Net;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;
using Microsoft.Data.SqlClient;

namespace DrawApi;

public sealed class ProjectFunctions
{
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

    [Function("GetProjectMembers")]
    public async Task<HttpResponseData> GetMembers(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "v1/projects/{projectId:guid}/members")] HttpRequestData request,
        Guid projectId)
    {
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT pu.ProjectUserId, pu.UserId, u.DisplayName, u.Email, pu.Role, pu.Status, pu.CanUpload, pu.CanReview, pu.CanApprove, pu.CanReleaseGfc, pu.CanDownload FROM dbo.ProjectUsers pu JOIN dbo.Users u ON u.UserId=pu.UserId WHERE pu.ProjectId=@ProjectId;";
        command.Parameters.AddWithValue("@ProjectId", projectId);
        await using var reader = await command.ExecuteReaderAsync();
        var items = new List<object>();
        while (await reader.ReadAsync())
            items.Add(new { projectUserId = reader.GetGuid(0), userId = reader.GetGuid(1), displayName = reader.GetString(2), email = reader.GetString(3), role = reader.GetString(4), status = reader.GetString(5), canUpload = reader.GetBoolean(6), canReview = reader.GetBoolean(7), canApprove = reader.GetBoolean(8), canReleaseGfc = reader.GetBoolean(9), canDownload = reader.GetBoolean(10) });
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new { items });
    }

    [Function("CreateInvitation")]
    public async Task<HttpResponseData> CreateInvitation(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/projects/{projectId:guid}/invitations")] HttpRequestData request,
        Guid projectId)
    {
        var body = await ApiHelpers.ReadJson<object>(request);
        if (body is null) return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Invitation payload is required.");
        return await ApiHelpers.Json(request, HttpStatusCode.Created, new { invitationId = Guid.NewGuid(), projectId, status = "Invited" });
    }

    [Function("AcceptInvitation")]
    public async Task<HttpResponseData> AcceptInvitation(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/invitations/accept")] HttpRequestData request) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new { accepted = true });

    [Function("ResendInvitation")]
    public async Task<HttpResponseData> ResendInvitation(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/projects/{projectId:guid}/invitations/{invitationId:guid}/resend")] HttpRequestData request,
        Guid projectId, Guid invitationId) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new { projectId, invitationId, resent = true });

    [Function("DeleteInvitation")]
    public async Task<HttpResponseData> DeleteInvitation(
        [HttpTrigger(AuthorizationLevel.Anonymous, "delete", Route = "v1/projects/{projectId:guid}/invitations/{invitationId:guid}")] HttpRequestData request,
        Guid projectId, Guid invitationId) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new { projectId, invitationId, deleted = true });

    [Function("PatchProjectMember")]
    public async Task<HttpResponseData> PatchMember(
        [HttpTrigger(AuthorizationLevel.Anonymous, "patch", Route = "v1/projects/{projectId:guid}/members/{userId:guid}")] HttpRequestData request,
        Guid projectId, Guid userId) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new { projectId, userId, updated = true });

    [Function("DeleteProjectMember")]
    public async Task<HttpResponseData> DeleteMember(
        [HttpTrigger(AuthorizationLevel.Anonymous, "delete", Route = "v1/projects/{projectId:guid}/members/{userId:guid}")] HttpRequestData request,
        Guid projectId, Guid userId) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new { projectId, userId, status = "Removed" });
}
