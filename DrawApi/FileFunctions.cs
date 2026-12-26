using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using Azure;
using DrawApi.Services;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Logging;

namespace DrawApi;

public sealed class FileFunctions(IDrawingFileStorage storage, ILogger<FileFunctions> logger)
{
    private const long MaxDrawingFileSize = 50 * 1024 * 1024;
    private static readonly ConcurrentDictionary<Guid, DownloadTicket> Tickets = new();

    [Function("UploadProjectDrawing")]
    public Task<HttpResponseData> UploadProjectDrawing(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "drawings/{drawingId:guid}/upload")] HttpRequestData request,
        Guid drawingId,
        CancellationToken cancellationToken) =>
        WithStorageErrors(request, () => Upload(request, drawingId, null, cancellationToken));

    [Function("ReplaceProjectDrawingVersionFile")]
    public Task<HttpResponseData> ReplaceProjectDrawingVersionFile(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "drawings/{drawingId:guid}/versions/{versionId:guid}/upload")] HttpRequestData request,
        Guid drawingId,
        Guid versionId,
        CancellationToken cancellationToken) =>
        WithStorageErrors(request, () => Upload(request, drawingId, versionId, cancellationToken));

    private async Task<HttpResponseData> Upload(
        HttpRequestData request, Guid drawingId, Guid? versionId, CancellationToken cancellationToken)
    {
        if (!storage.IsAvailable)
            return await StorageUnavailable(request);

        var fileName = request.Query["fileName"];
        if (string.IsNullOrWhiteSpace(fileName) || fileName.Length > 255 ||
            fileName.IndexOfAny(['/', '\\']) >= 0 || fileName.Any(char.IsControl))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "A valid file name is required.");

        var extension = Path.GetExtension(fileName).TrimStart('.').ToUpperInvariant();
        if (extension is not ("DWG" or "DXF" or "PDF"))
            return await ApiHelpers.Problem(request, HttpStatusCode.UnprocessableEntity, "UNSUPPORTED_FILE_TYPE", "Only DWG, DXF and PDF files are supported.");
        if (!request.Headers.TryGetValues("Content-Type", out var contentTypes) ||
            !contentTypes.Any(value => value.StartsWith("application/octet-stream", StringComparison.OrdinalIgnoreCase)))
            return await ApiHelpers.Problem(request, HttpStatusCode.UnsupportedMediaType, "INVALID_CONTENT_TYPE", "Send the drawing file as application/octet-stream.");
        if (request.Headers.TryGetValues("Content-Length", out var contentLengths) &&
            contentLengths.Any(value => long.TryParse(value, out var contentLength) && contentLength > MaxDrawingFileSize))
            return await ApiHelpers.Problem(request, HttpStatusCode.RequestEntityTooLarge, "FILE_TOO_LARGE", "Drawing files must be 50 MB or smaller.");

        var projectId = ApiHelpers.GetProjectId(request);
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync(cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(cancellationToken);
        string? storagePath = null;
        var persisted = false;
        try
        {
            await using var drawing = connection.CreateCommand();
            drawing.Transaction = transaction;
            drawing.CommandText = """
                SELECT p.Name, d.Title, d.Description, COALESCE(NULLIF(d.Level, N''), d.FloorLevel),
                       d.Tower, d.DrawingDate
                FROM dbo.Drawings d WITH (UPDLOCK, HOLDLOCK)
                INNER JOIN dbo.Projects p ON p.ProjectId=d.ProjectId
                WHERE d.ProjectId=@ProjectId AND d.DrawingId=@DrawingId;
                """;
            drawing.Parameters.AddWithValue("@ProjectId", projectId);
            drawing.Parameters.AddWithValue("@DrawingId", drawingId);
            string projectName;
            string title;
            string? description;
            string? level;
            string? tower;
            DateTime? drawingDate;
            await using (var reader = await drawing.ExecuteReaderAsync(cancellationToken))
            {
                if (!await reader.ReadAsync(cancellationToken))
                    return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Drawing not found.");
                projectName = reader.GetString(0);
                title = reader.GetString(1);
                description = reader.IsDBNull(2) ? null : reader.GetString(2);
                level = reader.IsDBNull(3) ? null : reader.GetString(3);
                tower = reader.IsDBNull(4) ? null : reader.GetString(4);
                drawingDate = reader.IsDBNull(5) ? null : reader.GetDateTime(5);
            }

            string? revisionCode = null;
            if (versionId is Guid existingVersionId)
            {
                await using var verifyVersion = connection.CreateCommand();
                verifyVersion.Transaction = transaction;
                verifyVersion.CommandText = """
                    SELECT RevisionCode FROM dbo.DrawingVersions
                    WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId AND DrawingVersionId=@VersionId;
                    """;
                verifyVersion.Parameters.AddWithValue("@ProjectId", projectId);
                verifyVersion.Parameters.AddWithValue("@DrawingId", drawingId);
                verifyVersion.Parameters.AddWithValue("@VersionId", existingVersionId);
                revisionCode = await verifyVersion.ExecuteScalarAsync(cancellationToken) as string;
                if (revisionCode is null)
                    return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "DRAWING_VERSION_NOT_FOUND", "Drawing revision not found.");
            }

            var uploaded = await storage.UploadAsync(projectId, drawingId, projectName, request.Body, cancellationToken);
            storagePath = uploaded.StoragePath;
            if (uploaded.Length == 0)
                return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "EMPTY_FILE", "Select a non-empty drawing file.");
            if (uploaded.Length > MaxDrawingFileSize)
                return await ApiHelpers.Problem(request, HttpStatusCode.RequestEntityTooLarge, "FILE_TOO_LARGE", "Drawing files must be 50 MB or smaller.");

            if (versionId is Guid replaceVersionId)
            {
                await using var replace = connection.CreateCommand();
                replace.Transaction = transaction;
                replace.CommandText = """
                    UPDATE dbo.DrawingVersions
                    SET DrawingFilePath=@Path, FileName=@FileName, FileType=@FileType, FileSize=@FileSize,
                        UploadedAt=SYSUTCDATETIME(), UpdatedAt=SYSUTCDATETIME(), UploadedBy=@UserId
                    WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId AND DrawingVersionId=@VersionId;
                    UPDATE d
                    SET DrawingFilePath=@Path, FileName=@FileName, FileType=@FileType, FileSize=@FileSize,
                        UploadedAt=SYSUTCDATETIME(), UpdatedAt=SYSUTCDATETIME(), UploadedBy=@UserId
                    FROM dbo.Drawings d
                    INNER JOIN dbo.DrawingVersions v ON v.DrawingId=d.DrawingId
                    WHERE d.ProjectId=@ProjectId AND d.DrawingId=@DrawingId
                      AND v.DrawingVersionId=@VersionId AND v.IsCurrent=1;
                    """;
                AddFileParameters(replace, projectId, drawingId, replaceVersionId, uploaded.Length, storagePath, fileName, extension);
                await replace.ExecuteNonQueryAsync(cancellationToken);
            }
            else
            {
                await using var nextRevision = connection.CreateCommand();
                nextRevision.Transaction = transaction;
                nextRevision.CommandText = """
                    SELECT COUNT_BIG(*),
                           MAX(CASE WHEN RevisionCode LIKE N'R%' THEN TRY_CONVERT(INT, SUBSTRING(RevisionCode, 2, 29)) END)
                    FROM dbo.DrawingVersions WITH (UPDLOCK, HOLDLOCK)
                    WHERE DrawingId=@DrawingId;
                    """;
                nextRevision.Parameters.AddWithValue("@DrawingId", drawingId);
                long versionCount;
                int? latestRevisionNumber;
                await using (var reader = await nextRevision.ExecuteReaderAsync(cancellationToken))
                {
                    await reader.ReadAsync(cancellationToken);
                    versionCount = reader.GetInt64(0);
                    latestRevisionNumber = reader.IsDBNull(1) ? null : reader.GetInt32(1);
                }
                revisionCode = versionCount == 0
                    ? "R0"
                    : $"R{(latestRevisionNumber is int latest ? latest + 1 : (int)versionCount)}";
                await using var clearCurrent = connection.CreateCommand();
                clearCurrent.Transaction = transaction;
                clearCurrent.CommandText = "UPDATE dbo.DrawingVersions SET IsCurrent=0 WHERE DrawingId=@DrawingId AND IsCurrent=1;";
                clearCurrent.Parameters.AddWithValue("@DrawingId", drawingId);
                await clearCurrent.ExecuteNonQueryAsync(cancellationToken);

                await using var insert = connection.CreateCommand();
                insert.Transaction = transaction;
                insert.CommandText = """
                    INSERT INTO dbo.DrawingVersions
                        (ProjectId, DrawingId, RevisionCode, Title, Description, Level, Tower, DrawingDate,
                         DrawingFilePath, FileName, FileType, FileSize, IsCurrent, UploadedBy, UploadedAt)
                    VALUES
                        (@ProjectId, @DrawingId, @RevisionCode, @Title, @Description, @Level, @Tower, @DrawingDate,
                         @Path, @FileName, @FileType, @FileSize, 1, @UserId, SYSUTCDATETIME());
                    UPDATE dbo.Drawings
                    SET Title=@Title, Description=@Description, Level=@Level, FloorLevel=@Level, Tower=@Tower,
                        Revision=@RevisionCode, DrawingDate=@DrawingDate, DrawingFilePath=@Path, FileName=@FileName,
                        FileType=@FileType, FileSize=@FileSize, UploadedBy=@UserId,
                        UploadedAt=SYSUTCDATETIME(), UpdatedAt=SYSUTCDATETIME()
                    WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId;
                    """;
                insert.Parameters.AddWithValue("@ProjectId", projectId);
                insert.Parameters.AddWithValue("@DrawingId", drawingId);
                insert.Parameters.AddWithValue("@RevisionCode", revisionCode);
                insert.Parameters.AddWithValue("@Title", title);
                insert.Parameters.AddWithValue("@Description", (object?)description ?? DBNull.Value);
                insert.Parameters.AddWithValue("@Level", (object?)level ?? DBNull.Value);
                insert.Parameters.AddWithValue("@Tower", (object?)tower ?? DBNull.Value);
                insert.Parameters.AddWithValue("@DrawingDate", (object?)drawingDate ?? DBNull.Value);
                insert.Parameters.AddWithValue("@Path", storagePath);
                insert.Parameters.AddWithValue("@FileName", fileName);
                insert.Parameters.AddWithValue("@FileType", extension);
                insert.Parameters.AddWithValue("@FileSize", uploaded.Length);
                insert.Parameters.AddWithValue("@UserId", Guid.Parse("10000000-0000-0000-0000-000000000001"));
                await insert.ExecuteNonQueryAsync(cancellationToken);
            }
            await transaction.CommitAsync(cancellationToken);
            persisted = true;
            return await ApiHelpers.Json(request, HttpStatusCode.OK, new
            {
                drawingId,
                revision = revisionCode,
                drawingFilePath = storagePath,
                fileName,
                fileType = extension,
                fileSize = uploaded.Length
            });
        }
        catch
        {
            await transaction.RollbackAsync(CancellationToken.None);
            throw;
        }
        finally
        {
            if (storagePath is not null && !persisted)
                await CleanUpUpload(projectId, drawingId, storagePath);
        }
    }

    [Function("DownloadProjectDrawing")]
    public Task<HttpResponseData> DownloadProjectDrawing(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "drawings/{drawingId:guid}/download")] HttpRequestData request,
        Guid drawingId,
        CancellationToken cancellationToken) =>
        WithStorageErrors(request, () => Download(request, drawingId, cancellationToken));

    private async Task<HttpResponseData> Download(HttpRequestData request, Guid drawingId, CancellationToken cancellationToken)
    {
        if (!storage.IsAvailable)
            return await StorageUnavailable(request);

        var projectId = ApiHelpers.GetProjectId(request);
        Guid? versionId = null;
        if (!string.IsNullOrWhiteSpace(request.Query["revisionId"]))
        {
            if (!Guid.TryParse(request.Query["revisionId"], out var parsedVersionId))
                return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "A valid revision id is required.");
            versionId = parsedVersionId;
        }
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync(cancellationToken);
        await using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT COALESCE(v.DrawingFilePath, d.DrawingFilePath), COALESCE(v.FileName, d.FileName)
            FROM dbo.Drawings d
            LEFT JOIN dbo.DrawingVersions v
              ON v.ProjectId=d.ProjectId AND v.DrawingId=d.DrawingId
             AND v.DrawingVersionId=@VersionId
            WHERE d.ProjectId=@ProjectId AND d.DrawingId=@DrawingId
              AND (@VersionId IS NULL OR v.DrawingVersionId IS NOT NULL);
            """;
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@DrawingId", drawingId);
        command.Parameters.AddWithValue("@VersionId", (object?)versionId ?? DBNull.Value);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken))
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Drawing not found.");

        var storagePath = reader.GetString(0);
        var fileName = reader.GetString(1);
        if (string.Equals(request.Query["content"], "true", StringComparison.OrdinalIgnoreCase))
            return await FileResponse(request, projectId, drawingId, storagePath, fileName, cancellationToken);

        var now = DateTimeOffset.UtcNow;
        var expiresAt = now.AddMinutes(15);
        if (!await storage.ExistsAsync(projectId, drawingId, storagePath, cancellationToken))
            return await FileNotFound(request);
        if (!storage.IsLocal)
            return await ApiHelpers.Json(request, HttpStatusCode.OK, new
            {
                drawingId,
                downloadUrl = storage.GetDownloadUri(projectId, drawingId, storagePath, fileName, expiresAt).ToString(),
                expiresAtUtc = expiresAt
            });

        foreach (var ticket in Tickets)
            if (ticket.Value.ExpiresAtUtc <= now)
                Tickets.TryRemove(ticket.Key, out _);
        var id = Guid.NewGuid();
        Tickets[id] = new DownloadTicket(projectId, drawingId, storagePath, fileName, expiresAt);
        var baseUrl = new Uri(request.Url, $"../file/{id:D}");
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new
        {
            drawingId,
            downloadUrl = baseUrl.ToString(),
            expiresAtUtc = expiresAt
        });
    }

    [Function("DownloadDevelopmentDrawingFile")]
    public Task<HttpResponseData> DownloadDevelopmentDrawingFile(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "drawings/file/{ticketId:guid}")] HttpRequestData request,
        Guid ticketId,
        CancellationToken cancellationToken) =>
        WithStorageErrors(request, () => DownloadLocalFile(request, ticketId, cancellationToken));

    private async Task<HttpResponseData> DownloadLocalFile(HttpRequestData request, Guid ticketId, CancellationToken cancellationToken)
    {
        if (!storage.IsLocal)
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "DOWNLOAD_EXPIRED", "Development file links are not available in Azure.");
        if (!Tickets.TryGetValue(ticketId, out var ticket) || ticket.ExpiresAtUtc <= DateTimeOffset.UtcNow)
        {
            Tickets.TryRemove(ticketId, out _);
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "DOWNLOAD_EXPIRED", "The download link is invalid or expired.");
        }
        return await FileResponse(request, ticket.ProjectId, ticket.DrawingId, ticket.StoragePath, ticket.FileName, cancellationToken);
    }

    private async Task<HttpResponseData> FileResponse(
        HttpRequestData request, Guid projectId, Guid drawingId, string storagePath, string fileName, CancellationToken cancellationToken)
    {
        await using var file = await storage.OpenReadAsync(projectId, drawingId, storagePath, cancellationToken);
        if (file is null)
            return await FileNotFound(request);

        var response = request.CreateResponse(HttpStatusCode.OK);
        response.Headers.Add("Content-Type", "application/octet-stream");
        response.Headers.Add("Content-Disposition", new ContentDispositionHeaderValue("attachment") { FileNameStar = fileName }.ToString());
        response.Headers.Add("X-Content-Type-Options", "nosniff");
        response.Headers.Add("Cache-Control", "no-store");
        response.Headers.Add("Access-Control-Allow-Origin", "*");
        await file.CopyToAsync(response.Body, cancellationToken);
        return response;
    }

    private async Task<HttpResponseData> WithStorageErrors(HttpRequestData request, Func<Task<HttpResponseData>> action)
    {
        try
        {
            return await action();
        }
        catch (Exception exception) when (exception is RequestFailedException or IOException or UnauthorizedAccessException)
        {
            logger.LogError(exception, "Drawing file storage operation failed.");
            return await ApiHelpers.Problem(request, HttpStatusCode.ServiceUnavailable, "FILE_STORAGE_UNAVAILABLE",
                "Drawing storage is unavailable. Check the storage connection, container permissions and network access.");
        }
    }

    private static Task<HttpResponseData> StorageUnavailable(HttpRequestData request) =>
        ApiHelpers.Problem(request, HttpStatusCode.ServiceUnavailable, "FILE_STORAGE_UNAVAILABLE",
            "Configure DrawingStorageConnectionString or AzureWebJobsStorage for private Azure Blob Storage.");

    private static Task<HttpResponseData> FileNotFound(HttpRequestData request) =>
        ApiHelpers.Problem(request, HttpStatusCode.NotFound, "DRAWING_FILE_NOT_FOUND",
            "The drawing file is not available in this environment. Select and upload the original file again.");

    private async Task CleanUpUpload(Guid projectId, Guid drawingId, string storagePath)
    {
        try
        {
            await storage.DeleteAsync(projectId, drawingId, storagePath, CancellationToken.None);
        }
        catch (Exception cleanupError)
        {
            logger.LogError(cleanupError, "Unable to clean up an unregistered upload for drawing {DrawingId}.", drawingId);
        }
    }

    private static void AddFileParameters(
        SqlCommand command, Guid projectId, Guid drawingId, Guid versionId, long fileSize,
        string storagePath, string fileName, string extension)
    {
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@DrawingId", drawingId);
        command.Parameters.AddWithValue("@VersionId", versionId);
        command.Parameters.AddWithValue("@Path", storagePath);
        command.Parameters.AddWithValue("@FileName", fileName);
        command.Parameters.AddWithValue("@FileType", extension);
        command.Parameters.AddWithValue("@FileSize", fileSize);
        command.Parameters.AddWithValue("@UserId", Guid.Parse("10000000-0000-0000-0000-000000000001"));
    }

    private sealed record DownloadTicket(Guid ProjectId, Guid DrawingId, string StoragePath, string FileName, DateTimeOffset ExpiresAtUtc);
}
