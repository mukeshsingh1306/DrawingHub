using System.Net;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace DrawApi;

public sealed class FileFunctions
{
    [Function("CreateFileUploadSession")]
    public async Task<HttpResponseData> CreateUploadSession(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/projects/{projectId:guid}/files/upload-session")] HttpRequestData request,
        Guid projectId)
    {
        var body = await ApiHelpers.ReadJson<object>(request);
        if (body is null) return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Upload session payload is required.");
        var uploadId = Guid.NewGuid();
        return await ApiHelpers.Json(request, HttpStatusCode.Created, new
        {
            uploadId,
            projectId,
            blobObjectKey = $"projects/{projectId}/uploads/{uploadId}",
            writeUrlExpiresAtUtc = DateTime.UtcNow.AddMinutes(15),
            status = "AwaitingUpload"
        });
    }

    [Function("CompleteDrawingFile")]
    public async Task<HttpResponseData> CompleteFile(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}/revisions/{revisionId:guid}/files/complete")] HttpRequestData request,
        Guid projectId, Guid drawingId, Guid revisionId)
    {
        var body = await ApiHelpers.ReadJson<object>(request);
        if (body is null) return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Upload completion payload is required.");
        return await ApiHelpers.Json(request, HttpStatusCode.Created, new
        {
            fileId = Guid.NewGuid(),
            projectId,
            drawingId,
            revisionId,
            status = "Ready"
        });
    }

    [Function("GetFile")]
    public async Task<HttpResponseData> GetFile(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "v1/projects/{projectId:guid}/files/{fileId:guid}")] HttpRequestData request,
        Guid projectId, Guid fileId)
    {
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT DrawingFileId, ProjectId, DrawingId, RevisionId, OriginalFileName, StoredFileName, ContentType, FileExtension, FileSizeBytes, Sha256, UploadedAtUtc FROM dbo.DrawingFiles WHERE ProjectId=@ProjectId AND DrawingFileId=@FileId;";
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@FileId", fileId);
        await using var reader = await command.ExecuteReaderAsync();
        if (!await reader.ReadAsync())
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "File not found.");
        var item = new
        {
            fileId = reader.GetGuid(0),
            projectId = reader.GetGuid(1),
            drawingId = reader.GetGuid(2),
            revisionId = reader.GetGuid(3),
            originalFileName = reader.GetString(4),
            storedFileName = reader.GetString(5),
            contentType = reader.GetString(6),
            fileExtension = reader.GetString(7),
            fileSizeBytes = reader.GetInt64(8),
            sha256 = reader.GetString(9),
            uploadedAtUtc = reader.GetDateTime(10)
        };
        return await ApiHelpers.Json(request, HttpStatusCode.OK, item);
    }

    [Function("DownloadFile")]
    public async Task<HttpResponseData> DownloadFile(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "v1/projects/{projectId:guid}/files/{fileId:guid}/download")] HttpRequestData request,
        Guid projectId, Guid fileId)
    {
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT DrawingFileId FROM dbo.DrawingFiles WHERE ProjectId=@ProjectId AND DrawingFileId=@FileId;";
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@FileId", fileId);
        if (await command.ExecuteScalarAsync() is null)
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "File not found.");
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new
        {
            fileId,
            downloadUrl = "https://example.invalid/read-only-sas-url",
            expiresAtUtc = DateTime.UtcNow.AddMinutes(15)
        });
    }
}
