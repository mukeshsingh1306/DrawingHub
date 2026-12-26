using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using Azure;
using DrawApi.Services;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;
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
        WithStorageErrors(request, () => Upload(request, drawingId, cancellationToken));

    private async Task<HttpResponseData> Upload(HttpRequestData request, Guid drawingId, CancellationToken cancellationToken)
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
        await using var verify = connection.CreateCommand();
        verify.CommandText = """
            SELECT p.Name
            FROM dbo.Drawings d
            INNER JOIN dbo.Projects p ON p.ProjectId=d.ProjectId
            WHERE d.ProjectId=@ProjectId AND d.DrawingId=@DrawingId;
            """;
        verify.Parameters.AddWithValue("@ProjectId", projectId);
        verify.Parameters.AddWithValue("@DrawingId", drawingId);
        if (await verify.ExecuteScalarAsync(cancellationToken) is not string projectName)
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Drawing not found.");

        var uploaded = await storage.UploadAsync(projectId, drawingId, projectName, request.Body, cancellationToken);
        if (uploaded.Length == 0)
        {
            await storage.DeleteAsync(projectId, drawingId, uploaded.StoragePath, cancellationToken);
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "EMPTY_FILE", "Select a non-empty drawing file.");
        }
        if (uploaded.Length > MaxDrawingFileSize)
        {
            await storage.DeleteAsync(projectId, drawingId, uploaded.StoragePath, cancellationToken);
            return await ApiHelpers.Problem(request, HttpStatusCode.RequestEntityTooLarge, "FILE_TOO_LARGE", "Drawing files must be 50 MB or smaller.");
        }

        var storagePath = uploaded.StoragePath;
        await using var update = connection.CreateCommand();
        update.CommandText = """
            UPDATE dbo.Drawings
            SET DrawingFilePath=@Path, FileName=@FileName, FileType=@FileType, FileSize=@FileSize,
                UploadedAt=SYSUTCDATETIME(), UpdatedAt=SYSUTCDATETIME()
            WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId;
            """;
        update.Parameters.AddWithValue("@Path", storagePath);
        update.Parameters.AddWithValue("@FileName", fileName);
        update.Parameters.AddWithValue("@FileType", extension);
        update.Parameters.AddWithValue("@FileSize", uploaded.Length);
        update.Parameters.AddWithValue("@ProjectId", projectId);
        update.Parameters.AddWithValue("@DrawingId", drawingId);
        int updated;
        try
        {
            updated = await update.ExecuteNonQueryAsync(cancellationToken);
        }
        catch
        {
            try
            {
                await storage.DeleteAsync(projectId, drawingId, storagePath, CancellationToken.None);
            }
            catch (Exception cleanupError)
            {
                logger.LogError(cleanupError, "Unable to clean up an unregistered upload for drawing {DrawingId}.", drawingId);
            }
            throw;
        }
        if (updated == 0)
        {
            await storage.DeleteAsync(projectId, drawingId, storagePath, cancellationToken);
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Drawing not found.");
        }

        return await ApiHelpers.Json(request, HttpStatusCode.OK, new
        {
            drawingId,
            drawingFilePath = storagePath,
            fileName,
            fileType = extension,
            fileSize = uploaded.Length
        });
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
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync(cancellationToken);
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT DrawingFilePath, FileName FROM dbo.Drawings WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId;";
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@DrawingId", drawingId);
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

    private sealed record DownloadTicket(Guid ProjectId, Guid DrawingId, string StoragePath, string FileName, DateTimeOffset ExpiresAtUtc);
}
