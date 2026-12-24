using System.Net;
using System.Text.Json.Serialization;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace DrawApi;

public sealed class FileFunctions
{
    [Function("UploadProjectDrawing")]
    public async Task<HttpResponseData> UploadProjectDrawing(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "drawings/{drawingId:guid}/upload")] HttpRequestData request,
        Guid drawingId)
    {
        var payload = await ApiHelpers.ReadJson<ProjectDrawingUploadRequest>(request);
        if (payload is null || string.IsNullOrWhiteSpace(payload.FileName))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "File name is required.");

        var extension = Path.GetExtension(payload.FileName).TrimStart('.').ToUpperInvariant();
        if (extension is not ("DWG" or "DXF" or "PDF"))
            return await ApiHelpers.Problem(request, HttpStatusCode.UnprocessableEntity, "UNSUPPORTED_FILE_TYPE", "Only DWG, DXF and PDF files are supported.");

        var projectId = ApiHelpers.GetProjectId(request);
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var verify = connection.CreateCommand();
        verify.CommandText = "SELECT 1 FROM dbo.Drawings WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId;";
        verify.Parameters.AddWithValue("@ProjectId", projectId);
        verify.Parameters.AddWithValue("@DrawingId", drawingId);
        if (await verify.ExecuteScalarAsync() is null)
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Drawing not found.");

        var storagePath = $"drawings/{projectId}/{drawingId}/{payload.FileName}";
        return await ApiHelpers.Json(request, HttpStatusCode.Accepted, new
        {
            drawingId,
            projectId,
            fileName = payload.FileName,
            fileType = extension,
            fileSize = payload.FileSize,
            drawingFilePath = storagePath,
            uploadStatus = "AwaitingBlobUpload",
            expiresAtUtc = DateTime.UtcNow.AddMinutes(15)
        });
    }

    [Function("DownloadProjectDrawing")]
    public async Task<HttpResponseData> DownloadProjectDrawing(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "drawings/{drawingId:guid}/download")] HttpRequestData request,
        Guid drawingId)
    {
        var projectId = ApiHelpers.GetProjectId(request);
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT DrawingNumber FROM dbo.Drawings WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId;";
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@DrawingId", drawingId);
        var number = await command.ExecuteScalarAsync() as string;
        if (number is null)
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Drawing not found.");

        return await ApiHelpers.Json(request, HttpStatusCode.OK, new
        {
            drawingId,
            downloadUrl = $"https://example.invalid/drawings/{projectId}/{drawingId}",
            expiresAtUtc = DateTime.UtcNow.AddMinutes(15),
            notice = "Configure a private Blob read SAS URL in the deployment."
        });
    }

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

    public sealed class ProjectDrawingUploadRequest
    {
        [JsonPropertyName("fileName")]
        public string? FileName { get; init; }
        [JsonPropertyName("fileSize")]
        public long? FileSize { get; init; }
    }

}
