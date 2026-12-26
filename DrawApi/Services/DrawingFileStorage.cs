using System.Globalization;
using System.Net.Http.Headers;
using System.Numerics;
using Azure;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Azure.Storage.Sas;

namespace DrawApi.Services;

public sealed class DrawingFileStorage : IDrawingFileStorage
{
    private static readonly string StorageRoot = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DrawingHub", "drawings");
    private readonly BlobContainerClient? container;

    public DrawingFileStorage()
    {
        var development = string.Equals(Environment.GetEnvironmentVariable("AZURE_FUNCTIONS_ENVIRONMENT"),
            "Development", StringComparison.OrdinalIgnoreCase)
            && string.IsNullOrEmpty(Environment.GetEnvironmentVariable("WEBSITE_INSTANCE_ID"));
        var connectionString = Environment.GetEnvironmentVariable("DrawingStorageConnectionString");
        if (string.IsNullOrWhiteSpace(connectionString) && !development)
            connectionString = Environment.GetEnvironmentVariable("AzureWebJobsStorage");
        if (!string.IsNullOrWhiteSpace(connectionString))
        {
            if (!development && connectionString.Contains("UseDevelopmentStorage=true", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Azure drawing storage cannot use the development storage emulator.");
            var service = new BlobServiceClient(connectionString);
            container = service.GetBlobContainerClient(
                Environment.GetEnvironmentVariable("DrawingStorageContainer") ?? "drawings");
            if (!container.CanGenerateSasUri)
                throw new InvalidOperationException("Drawing storage requires an account-key connection string to issue download links.");
        }
        IsLocal = container is null && development;
    }

    public bool IsAvailable => IsLocal || container is not null;
    public bool IsLocal { get; }

    public async Task<StoredDrawingFile> UploadAsync(
        Guid projectId, Guid drawingId, string projectName, Stream content, CancellationToken cancellationToken)
    {
        var projectPrefix = SanitizeProjectName(projectName);
        var numericProjectId = ToNumericId(projectId);
        var numericDrawingId = ToNumericId(drawingId);
        var fileId = ToNumericId(Guid.NewGuid());
        var relativePath = $"{projectPrefix}/{numericProjectId}/{numericDrawingId}/{fileId}";
        if (container is not null)
        {
            await container.CreateIfNotExistsAsync(PublicAccessType.None, cancellationToken: cancellationToken);
            var properties = await container.GetPropertiesAsync(cancellationToken: cancellationToken);
            if (properties.Value.PublicAccess != PublicAccessType.None)
                throw new InvalidOperationException("The drawing storage container must be private.");
            var blob = container.GetBlobClient(relativePath);
            await blob.UploadAsync(content, new BlobUploadOptions
            {
                HttpHeaders = new BlobHttpHeaders { ContentType = "application/octet-stream" }
            }, cancellationToken);
            var uploaded = await blob.GetPropertiesAsync(cancellationToken: cancellationToken);
            return new StoredDrawingFile($"blob/{relativePath}", uploaded.Value.ContentLength);
        }

        if (!IsLocal)
            throw new InvalidOperationException("Drawing storage is not configured.");
        var directory = Path.Combine(StorageRoot, projectPrefix, numericProjectId, numericDrawingId);
        if (OperatingSystem.IsWindows())
            Directory.CreateDirectory(directory);
        else
            Directory.CreateDirectory(directory, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        var path = Path.Combine(directory, fileId);
        var options = new FileStreamOptions
        {
            Mode = FileMode.CreateNew,
            Access = FileAccess.Write,
            Options = FileOptions.Asynchronous
        };
        if (!OperatingSystem.IsWindows())
            options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        var created = false;
        try
        {
            await using var file = new FileStream(path, options);
            created = true;
            await content.CopyToAsync(file, cancellationToken);
            return new StoredDrawingFile($"local-development/{relativePath}", file.Length);
        }
        catch
        {
            if (created)
                File.Delete(path);
            throw;
        }
    }

    public async Task DeleteAsync(Guid projectId, Guid drawingId, string storagePath, CancellationToken cancellationToken)
    {
        var path = ResolvePath(projectId, drawingId, storagePath)
            ?? throw new InvalidOperationException("The drawing storage path does not belong to this drawing.");
        if (container is not null)
            await container.GetBlobClient(path).DeleteIfExistsAsync(cancellationToken: cancellationToken);
        else
            File.Delete(path);
    }

    public async Task<bool> ExistsAsync(Guid projectId, Guid drawingId, string storagePath, CancellationToken cancellationToken)
    {
        var path = ResolvePath(projectId, drawingId, storagePath);
        if (path is null)
            return false;
        return container is not null
            ? (await container.GetBlobClient(path).ExistsAsync(cancellationToken)).Value
            : File.Exists(path);
    }

    public async Task<Stream?> OpenReadAsync(Guid projectId, Guid drawingId, string storagePath, CancellationToken cancellationToken)
    {
        var path = ResolvePath(projectId, drawingId, storagePath);
        if (path is null)
            return null;
        try
        {
            if (container is not null)
                return await container.GetBlobClient(path).OpenReadAsync(cancellationToken: cancellationToken);
            return new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, true);
        }
        catch (RequestFailedException exception) when (exception.ErrorCode == BlobErrorCode.BlobNotFound.ToString())
        {
            return null;
        }
        catch (FileNotFoundException)
        {
            return null;
        }
        catch (DirectoryNotFoundException)
        {
            return null;
        }
    }

    public Uri GetDownloadUri(Guid projectId, Guid drawingId, string storagePath, string fileName, DateTimeOffset expiresAt)
    {
        var path = ResolvePath(projectId, drawingId, storagePath)
            ?? throw new InvalidOperationException("The drawing storage path does not belong to this drawing.");
        if (container is null)
            throw new InvalidOperationException("Local drawing files use development download tickets.");
        var blob = container.GetBlobClient(path);
        var sas = new BlobSasBuilder(BlobSasPermissions.Read, expiresAt)
        {
            BlobContainerName = container.Name,
            BlobName = blob.Name,
            Resource = "b",
            ContentType = "application/octet-stream",
            ContentDisposition = new ContentDispositionHeaderValue("attachment") { FileNameStar = fileName }.ToString(),
            CacheControl = "no-store",
            Protocol = blob.Uri.Scheme == "https" ? SasProtocol.Https : SasProtocol.HttpsAndHttp
        };
        return blob.GenerateSasUri(sas);
    }

    private string? ResolvePath(Guid projectId, Guid drawingId, string storagePath)
    {
        var parts = storagePath.Split('/');
        var expectedPrefix = IsLocal ? "local-development" : "blob";
        if (parts.Length == 4 && parts[0] == expectedPrefix
            && Guid.TryParseExact(parts[1], "D", out var storedProject) && storedProject == projectId
            && Guid.TryParseExact(parts[2], "D", out var storedDrawing) && storedDrawing == drawingId
            && Guid.TryParseExact(parts[3], "D", out var storedFile))
        {
            return IsLocal
                ? Path.Combine(StorageRoot, storedProject.ToString("D"), storedDrawing.ToString("D"), storedFile.ToString("D"))
                : $"{storedProject:D}/{storedDrawing:D}/{storedFile:D}";
        }

        if (parts.Length != 5 || parts[0] != expectedPrefix
            || !IsSafeProjectPrefix(parts[1])
            || parts[2] != ToNumericId(projectId)
            || parts[3] != ToNumericId(drawingId)
            || !BigInteger.TryParse(parts[4], NumberStyles.None, CultureInfo.InvariantCulture, out var storedFileId)
            || storedFileId <= BigInteger.Zero)
            return null;

        return IsLocal
            ? Path.Combine(StorageRoot, parts[1], parts[2], parts[3], parts[4])
            : $"{parts[1]}/{parts[2]}/{parts[3]}/{parts[4]}";
    }

    private static string ToNumericId(Guid id) =>
        new BigInteger(id.ToByteArray(), isUnsigned: true).ToString(CultureInfo.InvariantCulture);

    private static string SanitizeProjectName(string projectName)
    {
        var prefix = new System.Text.StringBuilder(projectName.Length);
        foreach (var character in projectName.Trim())
        {
            if (char.IsAsciiLetterOrDigit(character))
                prefix.Append(char.ToLowerInvariant(character));
            else if (prefix.Length > 0 && prefix[^1] != '-')
                prefix.Append('-');
        }
        return prefix.ToString().Trim('-') is { Length: > 0 } value ? value : "project";
    }

    private static bool IsSafeProjectPrefix(string value) =>
        value.Length > 0 && value.All(character => char.IsAsciiLetterOrDigit(character) || character == '-');
}
