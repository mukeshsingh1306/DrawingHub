namespace DrawApi.Services;

public sealed record StoredDrawingFile(string StoragePath, long Length);

public interface IDrawingFileStorage
{
    bool IsAvailable { get; }
    bool IsLocal { get; }
    Task<StoredDrawingFile> UploadAsync(Guid projectId, Guid drawingId, string projectName, Stream content, CancellationToken cancellationToken);
    Task DeleteAsync(Guid projectId, Guid drawingId, string storagePath, CancellationToken cancellationToken);
    Task<Stream?> OpenReadAsync(Guid projectId, Guid drawingId, string storagePath, CancellationToken cancellationToken);
    Task<bool> ExistsAsync(Guid projectId, Guid drawingId, string storagePath, CancellationToken cancellationToken);
    Uri GetDownloadUri(Guid projectId, Guid drawingId, string storagePath, string fileName, DateTimeOffset expiresAt);
}
