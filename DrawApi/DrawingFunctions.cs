using System.Net;
using System.Text.Json.Serialization;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;
using Microsoft.Data.SqlClient;

namespace DrawApi;

public sealed class DrawingFunctions
{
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
            SELECT DrawingId, DrawingNumber, Title, COALESCE(NULLIF(Level, N''), FloorLevel),
                   COALESCE(NULLIF(Level, N''), FloorLevel), Tower, Revision,
                   DrawingDate, DrawingFilePath, FileName, FileType, FileSize,
                   UploadedBy, UploadedAt, UpdatedAt
            FROM dbo.Drawings
            WHERE ProjectId=@ProjectId
              AND (@SearchText=N''
                   OR CHARINDEX(@SearchText, DrawingNumber)>0
                   OR CHARINDEX(@SearchText, Title)>0
                   OR CHARINDEX(@SearchText, Description)>0
                   OR CHARINDEX(@SearchText, COALESCE(Level, FloorLevel))>0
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
            SELECT DrawingId, DrawingNumber, Title, Description,
                   COALESCE(NULLIF(Level, N''), FloorLevel), COALESCE(NULLIF(Level, N''), FloorLevel), Tower,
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
        var level = NullIfWhiteSpace(payload.Level) ?? NullIfWhiteSpace(payload.FloorLevel);
        command.Parameters.AddWithValue("@Level", (object?)level ?? DBNull.Value);
        command.Parameters.AddWithValue("@FloorLevel", (object?)level ?? DBNull.Value);
        command.Parameters.AddWithValue("@Tower", (object?)payload.Tower?.Trim() ?? DBNull.Value);
        command.Parameters.AddWithValue("@Revision", "R0");
        command.Parameters.AddWithValue("@DrawingDate", (object?)NullIfWhiteSpace(payload.DrawingDate) ?? DBNull.Value);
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
                level,
                floorLevel = level,
                tower = payload.Tower,
                revision = "R0",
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
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync();
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = hasRefactoredColumns
            ? """
              UPDATE dbo.Drawings
              SET DrawingNumber=@DrawingNumber, Title=@Title, Description=@Description,
                  Level=@Level, FloorLevel=@FloorLevel, Tower=@Tower,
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
        var level = NullIfWhiteSpace(payload.Level) ?? NullIfWhiteSpace(payload.FloorLevel);
        command.Parameters.AddWithValue("@Level", (object?)level ?? DBNull.Value);
        command.Parameters.AddWithValue("@FloorLevel", (object?)level ?? DBNull.Value);
        command.Parameters.AddWithValue("@Tower", (object?)payload.Tower?.Trim() ?? DBNull.Value);
        command.Parameters.AddWithValue("@DrawingDate", (object?)NullIfWhiteSpace(payload.DrawingDate) ?? DBNull.Value);
        var affected = await command.ExecuteNonQueryAsync();
        if (affected == 0)
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Drawing not found.");
        if (hasRefactoredColumns)
        {
            await using var versionUpdate = connection.CreateCommand();
            versionUpdate.Transaction = transaction;
            versionUpdate.CommandText = """
                UPDATE dbo.DrawingVersions
                SET Title=@Title, Description=@Description, Level=@Level, Tower=@Tower,
                    DrawingDate=@DrawingDate, UpdatedAt=SYSUTCDATETIME()
                WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId AND IsCurrent=1;
                """;
            versionUpdate.Parameters.AddWithValue("@ProjectId", projectId);
            versionUpdate.Parameters.AddWithValue("@DrawingId", drawingId);
            versionUpdate.Parameters.AddWithValue("@Title", payload.Title.Trim());
            versionUpdate.Parameters.AddWithValue("@Description", (object?)payload.Description?.Trim() ?? DBNull.Value);
            versionUpdate.Parameters.AddWithValue("@Level", (object?)level ?? DBNull.Value);
            versionUpdate.Parameters.AddWithValue("@Tower", (object?)payload.Tower?.Trim() ?? DBNull.Value);
            versionUpdate.Parameters.AddWithValue("@DrawingDate", (object?)NullIfWhiteSpace(payload.DrawingDate) ?? DBNull.Value);
            await versionUpdate.ExecuteNonQueryAsync();
        }
        await transaction.CommitAsync();
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new { drawingId, updated = true });
    }

    [Function("GetProjectDrawingVersions")]
    public async Task<HttpResponseData> GetProjectDrawingVersions(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "drawings/{drawingId:guid}/versions")] HttpRequestData request,
        Guid drawingId,
        CancellationToken cancellationToken)
    {
        var projectId = ApiHelpers.GetProjectId(request);
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync(cancellationToken);
        await using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT DrawingVersionId, RevisionCode, Title, Description, Level, Tower, DrawingDate,
                   DrawingFilePath, FileName, FileType, FileSize, IsCurrent, UploadedAt, UpdatedAt
            FROM dbo.DrawingVersions
            WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId
            ORDER BY CASE WHEN RevisionCode LIKE N'R%'
                          THEN TRY_CONVERT(INT, SUBSTRING(RevisionCode, 2, 29)) END DESC,
                     CreatedAt DESC;
            """;
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@DrawingId", drawingId);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var items = new List<object>();
        while (await reader.ReadAsync(cancellationToken))
        {
            items.Add(new
            {
                drawingVersionId = reader.GetGuid(0),
                revision = reader.GetString(1),
                title = reader.GetString(2),
                description = reader.IsDBNull(3) ? null : reader.GetString(3),
                level = reader.IsDBNull(4) ? null : reader.GetString(4),
                floorLevel = reader.IsDBNull(4) ? null : reader.GetString(4),
                tower = reader.IsDBNull(5) ? null : reader.GetString(5),
                drawingDate = reader.IsDBNull(6) ? null : reader.GetDateTime(6).ToString("yyyy-MM-dd"),
                drawingFilePath = reader.GetString(7),
                fileName = reader.GetString(8),
                fileType = reader.GetString(9),
                fileSize = reader.GetInt64(10),
                isCurrent = reader.GetBoolean(11),
                uploadedAt = reader.GetDateTime(12),
                updatedAt = reader.GetDateTime(13)
            });
        }
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new { items });
    }

    [Function("UpdateProjectDrawingVersion")]
    public async Task<HttpResponseData> UpdateProjectDrawingVersion(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "drawings/{drawingId:guid}/versions/{versionId:guid}")] HttpRequestData request,
        Guid drawingId,
        Guid versionId,
        CancellationToken cancellationToken)
    {
        var payload = await ApiHelpers.ReadJson<DrawingVersionRequest>(request);
        if (payload is null)
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Version metadata is required.");

        var projectId = ApiHelpers.GetProjectId(request);
        var level = NullIfWhiteSpace(payload.Level) ?? NullIfWhiteSpace(payload.FloorLevel);
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(cancellationToken);
        try
        {
            await using (var drawingLock = connection.CreateCommand())
            {
                drawingLock.Transaction = transaction;
                drawingLock.CommandText = """
                    SELECT 1 FROM dbo.Drawings WITH (UPDLOCK, HOLDLOCK)
                    WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId;
                    """;
                drawingLock.Parameters.AddWithValue("@ProjectId", projectId);
                drawingLock.Parameters.AddWithValue("@DrawingId", drawingId);
                if (await drawingLock.ExecuteScalarAsync(cancellationToken) is null)
                    return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Drawing not found.");
            }

            await using var update = connection.CreateCommand();
            update.Transaction = transaction;
            update.CommandText = """
                UPDATE dbo.DrawingVersions
                SET Title=COALESCE(@Title, Title),
                    Description=CASE WHEN @HasDescription=1 THEN @Description ELSE Description END,
                    Level=CASE WHEN @HasLevel=1 THEN @Level ELSE Level END,
                    Tower=CASE WHEN @HasTower=1 THEN @Tower ELSE Tower END,
                    DrawingDate=CASE WHEN @HasDate=1 THEN @DrawingDate ELSE DrawingDate END,
                    UpdatedAt=SYSUTCDATETIME()
                WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId AND DrawingVersionId=@VersionId;
                """;
            update.Parameters.AddWithValue("@ProjectId", projectId);
            update.Parameters.AddWithValue("@DrawingId", drawingId);
            update.Parameters.AddWithValue("@VersionId", versionId);
            update.Parameters.AddWithValue("@Title", (object?)NullIfWhiteSpace(payload.Title) ?? DBNull.Value);
            update.Parameters.AddWithValue("@HasDescription", payload.Description is null ? 0 : 1);
            update.Parameters.AddWithValue("@Description", (object?)NullIfWhiteSpace(payload.Description) ?? DBNull.Value);
            update.Parameters.AddWithValue("@HasLevel", payload.Level is not null || payload.FloorLevel is not null ? 1 : 0);
            update.Parameters.AddWithValue("@Level", (object?)level ?? DBNull.Value);
            update.Parameters.AddWithValue("@HasTower", payload.Tower is null ? 0 : 1);
            update.Parameters.AddWithValue("@Tower", (object?)NullIfWhiteSpace(payload.Tower) ?? DBNull.Value);
            update.Parameters.AddWithValue("@HasDate", payload.DrawingDate is null ? 0 : 1);
            update.Parameters.AddWithValue("@DrawingDate", (object?)NullIfWhiteSpace(payload.DrawingDate) ?? DBNull.Value);
            if (await update.ExecuteNonQueryAsync(cancellationToken) == 0)
                return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "DRAWING_VERSION_NOT_FOUND", "Drawing revision not found.");

            if (payload.IsCurrent == true)
            {
                await using var setCurrent = connection.CreateCommand();
                setCurrent.Transaction = transaction;
                setCurrent.CommandText = """
                    UPDATE dbo.DrawingVersions SET IsCurrent=0 WHERE DrawingId=@DrawingId AND IsCurrent=1;
                    UPDATE dbo.DrawingVersions SET IsCurrent=1 WHERE DrawingVersionId=@VersionId AND DrawingId=@DrawingId;
                    UPDATE d
                    SET d.Title=v.Title, d.Description=v.Description, d.Level=v.Level, d.FloorLevel=v.Level,
                        d.Tower=v.Tower, d.Revision=v.RevisionCode, d.DrawingDate=v.DrawingDate,
                        d.DrawingFilePath=v.DrawingFilePath, d.FileName=v.FileName, d.FileType=v.FileType,
                        d.FileSize=v.FileSize, d.UploadedBy=v.UploadedBy, d.UploadedAt=v.UploadedAt,
                        d.UpdatedAt=SYSUTCDATETIME()
                    FROM dbo.Drawings d
                    INNER JOIN dbo.DrawingVersions v ON v.DrawingId=d.DrawingId
                    WHERE d.ProjectId=@ProjectId AND d.DrawingId=@DrawingId AND v.DrawingVersionId=@VersionId;
                    """;
                setCurrent.Parameters.AddWithValue("@ProjectId", projectId);
                setCurrent.Parameters.AddWithValue("@DrawingId", drawingId);
                setCurrent.Parameters.AddWithValue("@VersionId", versionId);
                await setCurrent.ExecuteNonQueryAsync(cancellationToken);
            }
            else
            {
                await using var sync = connection.CreateCommand();
                sync.Transaction = transaction;
                sync.CommandText = """
                    UPDATE d
                    SET d.Title=v.Title, d.Description=v.Description, d.Level=v.Level, d.FloorLevel=v.Level,
                        d.Tower=v.Tower, d.DrawingDate=v.DrawingDate, d.UpdatedAt=SYSUTCDATETIME()
                    FROM dbo.Drawings d
                    INNER JOIN dbo.DrawingVersions v ON v.DrawingId=d.DrawingId
                    WHERE d.ProjectId=@ProjectId AND d.DrawingId=@DrawingId
                      AND v.DrawingVersionId=@VersionId AND v.IsCurrent=1;
                    """;
                sync.Parameters.AddWithValue("@ProjectId", projectId);
                sync.Parameters.AddWithValue("@DrawingId", drawingId);
                sync.Parameters.AddWithValue("@VersionId", versionId);
                await sync.ExecuteNonQueryAsync(cancellationToken);
            }
            await transaction.CommitAsync(cancellationToken);
            return await ApiHelpers.Json(request, HttpStatusCode.OK, new { drawingId, versionId, updated = true });
        }
        catch
        {
            await transaction.RollbackAsync(cancellationToken);
            throw;
        }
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

    private sealed record DrawingVersionRequest(
        [property: JsonPropertyName("title")] string? Title,
        [property: JsonPropertyName("description")] string? Description,
        [property: JsonPropertyName("level")] string? Level,
        [property: JsonPropertyName("floorLevel")] string? FloorLevel,
        [property: JsonPropertyName("tower")] string? Tower,
        [property: JsonPropertyName("drawingDate")] string? DrawingDate,
        [property: JsonPropertyName("isCurrent")] bool? IsCurrent);
}
