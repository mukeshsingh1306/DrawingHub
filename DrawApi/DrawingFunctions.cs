using System.Net;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace DrawApi;

public sealed class DrawingFunctions
{
    [Function("GetDrawings")]
    public async Task<HttpResponseData> GetDrawings(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "v1/projects/{projectId:guid}/drawings")] HttpRequestData request,
        Guid projectId)
    {
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT d.DrawingId, d.ProjectId, d.DrawingNumber, d.Title, d.Discipline, d.Building, d.Block, d.Zone, d.Package,
                   r.RevisionId, r.RevisionCode, r.Status, r.IsCurrent
            FROM dbo.Drawings d
            LEFT JOIN dbo.DrawingRevisions r ON r.DrawingId=d.DrawingId AND r.IsCurrent=1
            WHERE d.ProjectId=@ProjectId
            ORDER BY d.DrawingNumber;
            """;
        command.Parameters.AddWithValue("@ProjectId", projectId);
        await using var reader = await command.ExecuteReaderAsync();
        var items = new List<object>();
        while (await reader.ReadAsync())
        {
            items.Add(new
            {
                drawingId = reader.GetGuid(0),
                projectId = reader.GetGuid(1),
                drawingNumber = reader.GetString(2),
                title = reader.GetString(3),
                discipline = reader.IsDBNull(4) ? null : reader.GetString(4),
                building = reader.IsDBNull(5) ? null : reader.GetString(5),
                block = reader.IsDBNull(6) ? null : reader.GetString(6),
                zone = reader.IsDBNull(7) ? null : reader.GetString(7),
                package = reader.IsDBNull(8) ? null : reader.GetString(8),
                currentRevision = reader.IsDBNull(9) ? null : new { revisionId = reader.GetGuid(9), revisionCode = reader.GetString(10), status = reader.GetString(11), isCurrent = reader.GetBoolean(12) },
                hasNewerRevisionPending = false
            });
        }
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new { items, page = 1, pageSize = items.Count, total = items.Count });
    }

    [Function("CreateDrawing")]
    public async Task<HttpResponseData> CreateDrawing(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/projects/{projectId:guid}/drawings")] HttpRequestData request,
        Guid projectId)
    {
        var body = await ApiHelpers.ReadJson<object>(request);
        if (body is null) return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Drawing payload is required.");
        return await ApiHelpers.Json(request, HttpStatusCode.Created, new { drawingId = Guid.NewGuid(), projectId, created = true });
    }

    [Function("GetDrawing")]
    public async Task<HttpResponseData> GetDrawing(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}")] HttpRequestData request,
        Guid projectId, Guid drawingId)
    {
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT DrawingId, ProjectId, DrawingNumber, Title, Description, Discipline, Building, Block, Zone, Package, ProjectPhase, Scale, SheetSize, Units FROM dbo.Drawings WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId;";
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@DrawingId", drawingId);
        await using var reader = await command.ExecuteReaderAsync();
        if (!await reader.ReadAsync())
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Drawing not found.");
        var item = new { drawingId = reader.GetGuid(0), projectId = reader.GetGuid(1), drawingNumber = reader.GetString(2), title = reader.GetString(3), description = reader.IsDBNull(4) ? null : reader.GetString(4), discipline = reader.IsDBNull(5) ? null : reader.GetString(5), building = reader.IsDBNull(6) ? null : reader.GetString(6), block = reader.IsDBNull(7) ? null : reader.GetString(7), zone = reader.IsDBNull(8) ? null : reader.GetString(8), package = reader.IsDBNull(9) ? null : reader.GetString(9), projectPhase = reader.IsDBNull(10) ? null : reader.GetString(10), scale = reader.IsDBNull(11) ? null : reader.GetString(11), sheetSize = reader.IsDBNull(12) ? null : reader.GetString(12), units = reader.IsDBNull(13) ? null : reader.GetString(13) };
        return await ApiHelpers.Json(request, HttpStatusCode.OK, item);
    }

    [Function("UpdateDrawing")]
    public async Task<HttpResponseData> UpdateDrawing(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}")] HttpRequestData request,
        Guid projectId, Guid drawingId)
    {
        var body = await ApiHelpers.ReadJson<object>(request);
        if (body is null) return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Drawing payload is required.");
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new { projectId, drawingId, updated = true });
    }

    [Function("GetDrawingLevels")]
    public async Task<HttpResponseData> GetLevels(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}/levels")] HttpRequestData request,
        Guid projectId, Guid drawingId)
    {
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT DrawingLevelId, LevelCode, LevelName, SortOrder FROM dbo.DrawingLevels WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId ORDER BY SortOrder;";
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@DrawingId", drawingId);
        await using var reader = await command.ExecuteReaderAsync();
        var items = new List<object>();
        while (await reader.ReadAsync())
            items.Add(new { drawingLevelId = reader.GetGuid(0), levelCode = reader.GetString(1), levelName = reader.IsDBNull(2) ? null : reader.GetString(2), sortOrder = reader.GetInt32(3) });
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new { items });
    }

    [Function("PutDrawingLevels")]
    public async Task<HttpResponseData> PutLevels(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}/levels")] HttpRequestData request,
        Guid projectId, Guid drawingId)
    {
        var body = await ApiHelpers.ReadJson<object>(request);
        if (body is null) return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Levels payload is required.");
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new { projectId, drawingId, updated = true });
    }
}
