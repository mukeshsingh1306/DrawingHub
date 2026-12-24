using System.Net;
using System.Text.Json.Serialization;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;
using Microsoft.Data.SqlClient;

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
                   d.Revision
            FROM dbo.Drawings d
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
                revision = reader.IsDBNull(9) ? null : reader.GetString(9)
            });
        }
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new { items, page = 1, pageSize = items.Count, total = items.Count });
    }

    [Function("CreateDrawing")]
    public async Task<HttpResponseData> CreateDrawing(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/projects/{projectId:guid}/drawings")] HttpRequestData request,
        Guid projectId)
    {
        var payload = await ApiHelpers.ReadJson<CreateDrawingRequest>(request);
        if (payload is null)
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Drawing payload is required.");
        if (string.IsNullOrWhiteSpace(payload.DrawingNumber) || string.IsNullOrWhiteSpace(payload.Title))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Drawing number and title are required.");
        if (string.IsNullOrWhiteSpace(payload.DrawingFilePath))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Drawing file path is required.");
        var fileName = NullIfWhiteSpace(payload.FileName) ?? Path.GetFileName(payload.DrawingFilePath);
        var fileType = Path.GetExtension(fileName).TrimStart('.').ToUpperInvariant();
        if (fileType is not ("DWG" or "DXF" or "PDF"))
            return await ApiHelpers.Problem(request, HttpStatusCode.UnprocessableEntity, "UNSUPPORTED_FILE_TYPE", "Only DWG, DXF and PDF files are supported.");

        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        var drawingId = Guid.NewGuid();
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync();
        try
        {
            await using (var project = connection.CreateCommand())
            {
                project.Transaction = transaction;
                project.CommandText = "SELECT 1 FROM dbo.Projects WHERE ProjectId=@ProjectId;";
                project.Parameters.AddWithValue("@ProjectId", projectId);
                if (await project.ExecuteScalarAsync() is null)
                    return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Project not found.");
            }

            await using var insert = connection.CreateCommand();
            insert.Transaction = transaction;
            insert.CommandText = """
                INSERT INTO dbo.Drawings
                    (DrawingId, ProjectId, DrawingNumber, Title, Description, Discipline, Building, Block,
                     ProjectPhase, Scale, SheetSize, Level, FloorLevel, Tower, Revision, DrawingDate,
                     DrawingFilePath, FileName, FileType, FileSize, UploadedBy, UploadedAt, UpdatedAt,
                     CreatedByUserId, CreatedAtUtc, UpdatedAtUtc)
                VALUES
                    (@DrawingId, @ProjectId, @DrawingNumber, @Title, @Description, @Discipline, @Building, @Block,
                     @ProjectPhase, @Scale, @SheetSize, @Level, @FloorLevel, @Tower, @Revision, @DrawingDate,
                     @DrawingFilePath, @FileName, @FileType, @FileSize, '10000000-0000-0000-0000-000000000001',
                     SYSUTCDATETIME(), SYSUTCDATETIME(), '10000000-0000-0000-0000-000000000001',
                     SYSUTCDATETIME(), SYSUTCDATETIME());
                """;
            insert.Parameters.AddWithValue("@DrawingId", drawingId);
            insert.Parameters.AddWithValue("@ProjectId", projectId);
            insert.Parameters.AddWithValue("@DrawingNumber", payload.DrawingNumber.Trim());
            insert.Parameters.AddWithValue("@Title", payload.Title.Trim());
            insert.Parameters.AddWithValue("@Description", (object?)NullIfWhiteSpace(payload.Description) ?? DBNull.Value);
            insert.Parameters.AddWithValue("@Discipline", (object?)NullIfWhiteSpace(payload.Discipline) ?? DBNull.Value);
            insert.Parameters.AddWithValue("@Building", (object?)NullIfWhiteSpace(payload.Building) ?? DBNull.Value);
            insert.Parameters.AddWithValue("@Block", (object?)NullIfWhiteSpace(payload.Block) ?? DBNull.Value);
            insert.Parameters.AddWithValue("@ProjectPhase", (object?)NullIfWhiteSpace(payload.ProjectPhase) ?? DBNull.Value);
            insert.Parameters.AddWithValue("@Scale", (object?)NullIfWhiteSpace(payload.Scale) ?? DBNull.Value);
            insert.Parameters.AddWithValue("@SheetSize", (object?)NullIfWhiteSpace(payload.SheetSize) ?? DBNull.Value);
            insert.Parameters.AddWithValue("@Level", (object?)NullIfWhiteSpace(payload.Level) ?? DBNull.Value);
            insert.Parameters.AddWithValue("@FloorLevel", (object?)NullIfWhiteSpace(payload.FloorLevel) ?? DBNull.Value);
            insert.Parameters.AddWithValue("@Tower", (object?)NullIfWhiteSpace(payload.Tower) ?? DBNull.Value);
            insert.Parameters.AddWithValue("@Revision", (object?)NullIfWhiteSpace(payload.Revision) ?? DBNull.Value);
            insert.Parameters.AddWithValue("@DrawingDate", (object?)payload.DrawingDate ?? DBNull.Value);
            insert.Parameters.AddWithValue("@DrawingFilePath", payload.DrawingFilePath);
            insert.Parameters.AddWithValue("@FileName", fileName);
            insert.Parameters.AddWithValue("@FileType", fileType);
            insert.Parameters.AddWithValue("@FileSize", payload.FileSize ?? 0L);
            await insert.ExecuteNonQueryAsync();
            await transaction.CommitAsync();
            return await ApiHelpers.Json(request, HttpStatusCode.Created, new { drawingId, projectId, created = true });
        }
        catch (SqlException exception) when (exception.Number is 2601 or 2627)
        {
            await transaction.RollbackAsync();
            return await ApiHelpers.Problem(request, HttpStatusCode.Conflict, "DRAWING_NUMBER_EXISTS", "A drawing with this number already exists.");
        }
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

    [Function("GetProjectDrawings")]
    public async Task<HttpResponseData> GetProjectDrawings(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", "query", Route = "drawings")] HttpRequestData request,
        CancellationToken cancellationToken)
    {
        var searchText = string.Empty;
        if (string.Equals(request.Method, "QUERY", StringComparison.OrdinalIgnoreCase))
        {
            var payload = await ApiHelpers.ReadJson<SearchDrawingsRequest>(request);
            if (payload is null || string.IsNullOrWhiteSpace(payload.Query))
                return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "A JSON body with non-empty query text is required.");
            searchText = payload.Query.Trim();
        }

        var projectId = ApiHelpers.GetProjectId(request);
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync(cancellationToken);
        await using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT DrawingId, DrawingNumber, Title, Level, FloorLevel, Tower, Revision,
                   DrawingDate, DrawingFilePath, FileName, FileType, FileSize,
                   UploadedBy, UploadedAt, UpdatedAt
            FROM dbo.Drawings
            WHERE ProjectId=@ProjectId
              AND (@SearchText=N''
                   OR CHARINDEX(@SearchText, DrawingNumber)>0
                   OR CHARINDEX(@SearchText, Title)>0
                   OR CHARINDEX(@SearchText, Description)>0
                   OR CHARINDEX(@SearchText, Level)>0
                   OR CHARINDEX(@SearchText, FloorLevel)>0
                   OR CHARINDEX(@SearchText, Tower)>0
                   OR CHARINDEX(@SearchText, Revision)>0
                   OR CHARINDEX(@SearchText, FileName)>0)
            ORDER BY UpdatedAt DESC;
            """;
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.Add("@SearchText", System.Data.SqlDbType.NVarChar, -1).Value = searchText;
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var items = new List<object>();
        while (await reader.ReadAsync(cancellationToken))
        {
            items.Add(new
            {
                drawingId = reader.GetGuid(0),
                projectId,
                drawingNumber = reader.GetString(1),
                title = reader.GetString(2),
                level = reader.IsDBNull(3) ? null : reader.GetString(3),
                floorLevel = reader.IsDBNull(4) ? null : reader.GetString(4),
                tower = reader.IsDBNull(5) ? null : reader.GetString(5),
                revision = reader.IsDBNull(6) ? null : reader.GetString(6),
                drawingDate = reader.IsDBNull(7) ? null : reader.GetDateTime(7).ToString("yyyy-MM-dd"),
                drawingFilePath = reader.GetString(8),
                fileName = reader.GetString(9),
                fileType = reader.GetString(10),
                fileSize = reader.GetInt64(11),
                uploadedBy = reader.IsDBNull(12) ? (Guid?)null : reader.GetGuid(12),
                uploadedAt = reader.GetDateTime(13),
                updatedAt = reader.GetDateTime(14)
            });
        }
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new { items, page = 1, pageSize = items.Count, total = items.Count });
    }

    [Function("GetProjectDrawing")]
    public async Task<HttpResponseData> GetProjectDrawing(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "drawings/{drawingId:guid}")] HttpRequestData request,
        Guid drawingId)
    {
        var projectId = ApiHelpers.GetProjectId(request);
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT DrawingId, DrawingNumber, Title, Description, Level, FloorLevel, Tower,
                   Revision, DrawingDate, DrawingFilePath, FileName, FileType, FileSize,
                   UploadedBy, UploadedAt, UpdatedAt
            FROM dbo.Drawings
            WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId;
            """;
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@DrawingId", drawingId);
        await using var reader = await command.ExecuteReaderAsync();
        if (!await reader.ReadAsync())
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Drawing not found.");

        object item = new
        {
            drawingId = reader.GetGuid(0),
            projectId,
            drawingNumber = reader.GetString(1),
            title = reader.GetString(2),
            description = reader.IsDBNull(3) ? null : reader.GetString(3),
            level = reader.IsDBNull(4) ? null : reader.GetString(4),
            floorLevel = reader.IsDBNull(5) ? null : reader.GetString(5),
            tower = reader.IsDBNull(6) ? null : reader.GetString(6),
            revision = reader.IsDBNull(7) ? null : reader.GetString(7),
            drawingDate = reader.IsDBNull(8) ? null : reader.GetDateTime(8).ToString("yyyy-MM-dd"),
            drawingFilePath = reader.GetString(9),
            fileName = reader.GetString(10),
            fileType = reader.GetString(11),
            fileSize = reader.GetInt64(12),
            uploadedBy = reader.IsDBNull(13) ? (Guid?)null : reader.GetGuid(13),
            uploadedAt = reader.GetDateTime(14),
            updatedAt = reader.GetDateTime(15)
        };
        return await ApiHelpers.Json(request, HttpStatusCode.OK, item);
    }

    [Function("CreateProjectDrawing")]
    public async Task<HttpResponseData> CreateProjectDrawing(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "drawings")] HttpRequestData request)
    {
        var payload = await ApiHelpers.ReadJson<ProjectDrawingRequest>(request);
        if (payload is null ||
            string.IsNullOrWhiteSpace(payload.DrawingNumber) ||
            string.IsNullOrWhiteSpace(payload.Title) ||
            string.IsNullOrWhiteSpace(payload.DrawingFilePath))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Drawing number, title and drawing file path are required.");

        var fileType = Path.GetExtension(payload.DrawingFilePath).TrimStart('.').ToUpperInvariant();
        if (fileType is not ("DWG" or "DXF" or "PDF"))
            return await ApiHelpers.Problem(request, HttpStatusCode.UnprocessableEntity, "UNSUPPORTED_FILE_TYPE", "Only DWG, DXF and PDF files are supported.");

        var projectId = ApiHelpers.GetProjectId(request);
        var drawingId = Guid.NewGuid();
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        var hasRefactoredColumns = await ApiHelpers.ColumnExists(connection, "dbo.Drawings", "DrawingFilePath");
        await using var command = connection.CreateCommand();
        command.CommandText = hasRefactoredColumns
            ? """
              INSERT INTO dbo.Drawings
                  (DrawingId, ProjectId, DrawingNumber, Title, Description, Level, FloorLevel, Tower,
                   Revision, DrawingDate, DrawingFilePath, FileName, FileType, FileSize,
                   UploadedBy, UploadedAt, UpdatedAt)
              VALUES
                  (@DrawingId, @ProjectId, @DrawingNumber, @Title, @Description, @Level, @FloorLevel, @Tower,
                   @Revision, @DrawingDate, @DrawingFilePath, @FileName, @FileType, @FileSize,
                   '10000000-0000-0000-0000-000000000001', SYSUTCDATETIME(), SYSUTCDATETIME());
              """
            : """
              INSERT INTO dbo.Drawings
                  (DrawingId, ProjectId, DrawingNumber, Title, Description, LevelOrLocationCode,
                   Building, CreatedByUserId, CreatedAtUtc, UpdatedAtUtc)
              VALUES
                  (@DrawingId, @ProjectId, @DrawingNumber, @Title, @Description, @Level,
                   @Tower, '10000000-0000-0000-0000-000000000001', SYSUTCDATETIME(), SYSUTCDATETIME());
              """;
        command.Parameters.AddWithValue("@DrawingId", drawingId);
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@DrawingNumber", payload.DrawingNumber.Trim());
        command.Parameters.AddWithValue("@Title", payload.Title.Trim());
        command.Parameters.AddWithValue("@Description", (object?)payload.Description?.Trim() ?? DBNull.Value);
        command.Parameters.AddWithValue("@Level", (object?)((payload.Level?.Trim() ?? payload.FloorLevel?.Trim())) ?? DBNull.Value);
        command.Parameters.AddWithValue("@FloorLevel", (object?)payload.FloorLevel?.Trim() ?? DBNull.Value);
        command.Parameters.AddWithValue("@Tower", (object?)payload.Tower?.Trim() ?? DBNull.Value);
        command.Parameters.AddWithValue("@Revision", (object?)payload.Revision?.Trim() ?? DBNull.Value);
        command.Parameters.AddWithValue("@DrawingDate", (object?)payload.DrawingDate ?? DBNull.Value);
        command.Parameters.AddWithValue("@DrawingFilePath", payload.DrawingFilePath);
        command.Parameters.AddWithValue("@FileName", NullIfWhiteSpace(payload.FileName) ?? Path.GetFileName(payload.DrawingFilePath));
        command.Parameters.AddWithValue("@FileType", fileType);
        command.Parameters.AddWithValue("@FileSize", payload.FileSize ?? 0L);
        try
        {
            await command.ExecuteNonQueryAsync();
            return await ApiHelpers.Json(request, HttpStatusCode.Created, new
            {
                drawingId,
                projectId,
                drawingNumber = payload.DrawingNumber.Trim(),
                title = payload.Title.Trim(),
                level = payload.Level,
                floorLevel = payload.FloorLevel,
                tower = payload.Tower,
                revision = payload.Revision,
                drawingDate = payload.DrawingDate,
                drawingFilePath = payload.DrawingFilePath,
                fileName = payload.FileName,
                fileType,
                fileSize = payload.FileSize
            });
        }
        catch (SqlException exception) when (exception.Number is 2601 or 2627)
        {
            return await ApiHelpers.Problem(request, HttpStatusCode.Conflict, "DRAWING_NUMBER_EXISTS", "A drawing with this number already exists.");
        }
    }

    [Function("UpdateProjectDrawing")]
    public async Task<HttpResponseData> UpdateProjectDrawing(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "drawings/{drawingId:guid}")] HttpRequestData request,
        Guid drawingId)
    {
        var payload = await ApiHelpers.ReadJson<ProjectDrawingRequest>(request);
        if (payload is null || string.IsNullOrWhiteSpace(payload.DrawingNumber) || string.IsNullOrWhiteSpace(payload.Title))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Drawing number and title are required.");

        var projectId = ApiHelpers.GetProjectId(request);
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        var hasRefactoredColumns = await ApiHelpers.ColumnExists(connection, "dbo.Drawings", "DrawingFilePath");
        await using var command = connection.CreateCommand();
        command.CommandText = hasRefactoredColumns
            ? """
              UPDATE dbo.Drawings
              SET DrawingNumber=@DrawingNumber, Title=@Title, Description=@Description,
                  Level=@Level, FloorLevel=@FloorLevel, Tower=@Tower, Revision=@Revision,
                  DrawingDate=@DrawingDate, UpdatedAt=SYSUTCDATETIME()
              WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId;
              """
            : """
              UPDATE dbo.Drawings
              SET DrawingNumber=@DrawingNumber, Title=@Title, Description=@Description,
                  LevelOrLocationCode=@Level, Building=@Tower, UpdatedAtUtc=SYSUTCDATETIME()
              WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId;
              """;
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@DrawingId", drawingId);
        command.Parameters.AddWithValue("@DrawingNumber", payload.DrawingNumber.Trim());
        command.Parameters.AddWithValue("@Title", payload.Title.Trim());
        command.Parameters.AddWithValue("@Description", (object?)payload.Description?.Trim() ?? DBNull.Value);
        command.Parameters.AddWithValue("@Level", (object?)((payload.Level?.Trim() ?? payload.FloorLevel?.Trim())) ?? DBNull.Value);
        command.Parameters.AddWithValue("@FloorLevel", (object?)payload.FloorLevel?.Trim() ?? DBNull.Value);
        command.Parameters.AddWithValue("@Tower", (object?)payload.Tower?.Trim() ?? DBNull.Value);
        command.Parameters.AddWithValue("@Revision", (object?)payload.Revision?.Trim() ?? DBNull.Value);
        command.Parameters.AddWithValue("@DrawingDate", (object?)payload.DrawingDate ?? DBNull.Value);
        var affected = await command.ExecuteNonQueryAsync();
        if (affected == 0)
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Drawing not found.");
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new { drawingId, updated = true });
    }

    [Function("DeleteProjectDrawing")]
    public async Task<HttpResponseData> DeleteProjectDrawing(
        [HttpTrigger(AuthorizationLevel.Anonymous, "delete", Route = "drawings/{drawingId:guid}")] HttpRequestData request,
        Guid drawingId)
    {
        var projectId = ApiHelpers.GetProjectId(request);
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync();
        try
        {
            await using var verify = connection.CreateCommand();
            verify.Transaction = transaction;
            verify.CommandText = "SELECT 1 FROM dbo.Drawings WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId;";
            verify.Parameters.AddWithValue("@ProjectId", projectId);
            verify.Parameters.AddWithValue("@DrawingId", drawingId);
            if (await verify.ExecuteScalarAsync() is null)
                return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Drawing not found.");

            await using var drawingDelete = connection.CreateCommand();
            drawingDelete.Transaction = transaction;
            drawingDelete.CommandText = "DELETE FROM dbo.Drawings WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId;";
            drawingDelete.Parameters.AddWithValue("@ProjectId", projectId);
            drawingDelete.Parameters.AddWithValue("@DrawingId", drawingId);
            await drawingDelete.ExecuteNonQueryAsync();
            await transaction.CommitAsync();
            return await ApiHelpers.Json(request, HttpStatusCode.OK, new { drawingId, deleted = true });
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }

    private static string? NullIfWhiteSpace(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    /// <summary>Text to find within a project's drawing metadata.</summary>
    private sealed record SearchDrawingsRequest(
        [property: JsonPropertyName("query")] string? Query);

    private sealed record CreateDrawingRequest(
        [property: JsonPropertyName("drawingNumber")] string? DrawingNumber,
        [property: JsonPropertyName("title")] string? Title,
        [property: JsonPropertyName("discipline")] string? Discipline,
        [property: JsonPropertyName("projectPhase")] string? ProjectPhase,
        [property: JsonPropertyName("building")] string? Building,
        [property: JsonPropertyName("block")] string? Block,
        [property: JsonPropertyName("scale")] string? Scale,
        [property: JsonPropertyName("sheetSize")] string? SheetSize,
        [property: JsonPropertyName("description")] string? Description,
        [property: JsonPropertyName("level")] string? Level,
        [property: JsonPropertyName("floorLevel")] string? FloorLevel,
        [property: JsonPropertyName("tower")] string? Tower,
        [property: JsonPropertyName("revision")] string? Revision,
        [property: JsonPropertyName("drawingDate")] string? DrawingDate,
        [property: JsonPropertyName("drawingFilePath")] string? DrawingFilePath,
        [property: JsonPropertyName("fileName")] string? FileName,
        [property: JsonPropertyName("fileSize")] long? FileSize);

    private sealed record ProjectDrawingRequest(
        [property: JsonPropertyName("drawingNumber")] string? DrawingNumber,
        [property: JsonPropertyName("title")] string? Title,
        [property: JsonPropertyName("description")] string? Description,
        [property: JsonPropertyName("level")] string? Level,
        [property: JsonPropertyName("floorLevel")] string? FloorLevel,
        [property: JsonPropertyName("tower")] string? Tower,
        [property: JsonPropertyName("revision")] string? Revision,
        [property: JsonPropertyName("drawingDate")] string? DrawingDate,
        [property: JsonPropertyName("drawingFilePath")] string? DrawingFilePath,
        [property: JsonPropertyName("fileName")] string? FileName,
        [property: JsonPropertyName("fileSize")] long? FileSize);
}
