using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace DrawApi;

public sealed class FileFunctions
{
    private const string PathPrefix = "local-development";
    private static readonly ConcurrentDictionary<Guid, DownloadTicket> Tickets = new();
    private static readonly string StorageRoot = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DrawingHub", "drawings");

    [Function("UploadProjectDrawing")]
    public async Task<HttpResponseData> UploadProjectDrawing(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "drawings/{drawingId:guid}/upload")] HttpRequestData request,
        Guid drawingId,
        CancellationToken cancellationToken)
    {
        if (!LocalStorageEnabled())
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

        var projectId = ApiHelpers.GetProjectId(request);
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync(cancellationToken);
        await using var verify = connection.CreateCommand();
        verify.CommandText = "SELECT 1 FROM dbo.Drawings WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId;";
        verify.Parameters.AddWithValue("@ProjectId", projectId);
        verify.Parameters.AddWithValue("@DrawingId", drawingId);
        if (await verify.ExecuteScalarAsync(cancellationToken) is null)
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Drawing not found.");

        var fileId = Guid.NewGuid();
        var directory = Path.Combine(StorageRoot, projectId.ToString("D"), drawingId.ToString("D"));
        if (OperatingSystem.IsWindows())
            Directory.CreateDirectory(directory);
        else
            Directory.CreateDirectory(directory, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        var fullPath = Path.Combine(directory, fileId.ToString("D"));
        var options = new FileStreamOptions
        {
            Mode = FileMode.CreateNew,
            Access = FileAccess.Write,
            Options = FileOptions.Asynchronous
        };
        if (!OperatingSystem.IsWindows())
            options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;

        long length;
        var created = false;
        try
        {
            await using var file = new FileStream(fullPath, options);
            created = true;
            await request.Body.CopyToAsync(file, cancellationToken);
            length = file.Length;
        }
        catch
        {
            if (created)
                File.Delete(fullPath);
            throw;
        }
        if (length == 0)
        {
            File.Delete(fullPath);
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "EMPTY_FILE", "Select a non-empty drawing file.");
        }

        var storagePath = $"{PathPrefix}/{projectId:D}/{drawingId:D}/{fileId:D}";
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
        update.Parameters.AddWithValue("@FileSize", length);
        update.Parameters.AddWithValue("@ProjectId", projectId);
        update.Parameters.AddWithValue("@DrawingId", drawingId);
        if (await update.ExecuteNonQueryAsync(cancellationToken) == 0)
        {
            File.Delete(fullPath);
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Drawing not found.");
        }

        return await ApiHelpers.Json(request, HttpStatusCode.OK, new
        {
            drawingId,
            drawingFilePath = storagePath,
            fileName,
            fileType = extension,
            fileSize = length
        });
    }

    [Function("DownloadProjectDrawing")]
    public async Task<HttpResponseData> DownloadProjectDrawing(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "drawings/{drawingId:guid}/download")] HttpRequestData request,
        Guid drawingId,
        CancellationToken cancellationToken)
    {
        if (!LocalStorageEnabled())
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

        var path = reader.GetString(0).Split('/');
        if (path.Length != 4 || path[0] != PathPrefix ||
            !Guid.TryParseExact(path[1], "D", out var storedProject) || storedProject != projectId ||
            !Guid.TryParseExact(path[2], "D", out var storedDrawing) || storedDrawing != drawingId ||
            !Guid.TryParseExact(path[3], "D", out var storedFile))
            return await FileNotFound(request);

        var fullPath = Path.Combine(StorageRoot, storedProject.ToString("D"), storedDrawing.ToString("D"), storedFile.ToString("D"));
        if (!File.Exists(fullPath))
            return await FileNotFound(request);

        var now = DateTimeOffset.UtcNow;
        foreach (var ticket in Tickets)
            if (ticket.Value.ExpiresAtUtc <= now)
                Tickets.TryRemove(ticket.Key, out _);
        var id = Guid.NewGuid();
        var expiresAt = now.AddMinutes(15);
        Tickets[id] = new DownloadTicket(fullPath, reader.GetString(1), expiresAt);
        var baseUrl = new Uri(request.Url, $"../file/{id:D}");
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new
        {
            drawingId,
            downloadUrl = baseUrl.ToString(),
            expiresAtUtc = expiresAt
        });
    }

    [Function("DownloadDevelopmentDrawingFile")]
    public async Task<HttpResponseData> DownloadDevelopmentDrawingFile(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "drawings/file/{ticketId:guid}")] HttpRequestData request,
        Guid ticketId,
        CancellationToken cancellationToken)
    {
        if (!LocalStorageEnabled())
            return await StorageUnavailable(request);
        if (!Tickets.TryGetValue(ticketId, out var ticket) || ticket.ExpiresAtUtc <= DateTimeOffset.UtcNow)
        {
            Tickets.TryRemove(ticketId, out _);
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "DOWNLOAD_EXPIRED", "The download link is invalid or expired.");
        }
        if (!File.Exists(ticket.Path))
            return await FileNotFound(request);

        var response = request.CreateResponse(HttpStatusCode.OK);
        response.Headers.Add("Content-Type", "application/octet-stream");
        response.Headers.Add("Content-Disposition", new ContentDispositionHeaderValue("attachment") { FileNameStar = ticket.FileName }.ToString());
        response.Headers.Add("X-Content-Type-Options", "nosniff");
        response.Headers.Add("Cache-Control", "no-store");
        response.Headers.Add("Access-Control-Allow-Origin", "*");
        await using var file = new FileStream(ticket.Path, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, true);
        await file.CopyToAsync(response.Body, cancellationToken);
        return response;
    }

    private static bool LocalStorageEnabled() =>
        string.Equals(Environment.GetEnvironmentVariable("AZURE_FUNCTIONS_ENVIRONMENT"), "Development", StringComparison.OrdinalIgnoreCase)
        && string.IsNullOrEmpty(Environment.GetEnvironmentVariable("WEBSITE_INSTANCE_ID"));

    private static Task<HttpResponseData> StorageUnavailable(HttpRequestData request) =>
        ApiHelpers.Problem(request, HttpStatusCode.ServiceUnavailable, "FILE_STORAGE_UNAVAILABLE",
            "Local drawing storage is available only in the development Functions host.");

    private static Task<HttpResponseData> FileNotFound(HttpRequestData request) =>
        ApiHelpers.Problem(request, HttpStatusCode.NotFound, "DRAWING_FILE_NOT_FOUND",
            "The drawing file is not stored locally. Select and upload the original file again.");

    private sealed record DownloadTicket(string Path, string FileName, DateTimeOffset ExpiresAtUtc);
}
