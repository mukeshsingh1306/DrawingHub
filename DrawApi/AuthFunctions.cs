using System.Net;
using System.Security.Cryptography;
using System.Text.Json.Serialization;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace DrawApi;

public sealed class AuthFunctions
{
    [Function("AuthLogout")]
    public async Task<HttpResponseData> Logout(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/auth/logout")] HttpRequestData request) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new { loggedOut = true });

    [Function("AuthRegisterUser")]
    public async Task<HttpResponseData> RegisterUser(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "auth/register")] HttpRequestData request)
    {
        var payload = await ApiHelpers.ReadJson<ProjectUserRegisterRequest>(request);
        if (payload is null ||
            string.IsNullOrWhiteSpace(payload.Name) ||
            string.IsNullOrWhiteSpace(payload.Email) ||
            string.IsNullOrWhiteSpace(payload.Password) ||
            payload.ProjectId is null)
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Name, email, password and projectId are required.");

        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var transaction = (Microsoft.Data.SqlClient.SqlTransaction)await connection.BeginTransactionAsync();
        try
        {
            await using var project = connection.CreateCommand();
            project.Transaction = transaction;
            project.CommandText = "SELECT 1 FROM dbo.Projects WHERE ProjectId=@ProjectId;";
            project.Parameters.AddWithValue("@ProjectId", payload.ProjectId);
            if (await project.ExecuteScalarAsync() is null)
                return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Project not found.");

            var userId = Guid.NewGuid();
            var normalizedEmail = payload.Email.Trim().ToUpperInvariant();
            await using var insert = connection.CreateCommand();
            insert.Transaction = transaction;
            insert.CommandText = """
                INSERT INTO dbo.Users
                    (UserId, ProjectId, Name, DisplayName, Email, NormalizedEmail,
                     PhoneNumber, PasswordHash, IsActive, CreatedAtUtc, UpdatedAt)
                VALUES
                    (@UserId, @ProjectId, @Name, @Name, @Email, @NormalizedEmail,
                     @PhoneNumber, @PasswordHash, 1, SYSUTCDATETIME(), SYSUTCDATETIME());
                """;
            insert.Parameters.AddWithValue("@UserId", userId);
            insert.Parameters.AddWithValue("@ProjectId", payload.ProjectId);
            insert.Parameters.AddWithValue("@Name", payload.Name.Trim());
            insert.Parameters.AddWithValue("@Email", payload.Email.Trim());
            insert.Parameters.AddWithValue("@NormalizedEmail", normalizedEmail);
            insert.Parameters.AddWithValue("@PhoneNumber", (object?)payload.PhoneNumber?.Trim() ?? DBNull.Value);
            insert.Parameters.AddWithValue("@PasswordHash", HashPassword(payload.Password));
            await insert.ExecuteNonQueryAsync();

            await transaction.CommitAsync();
            return await ApiHelpers.Json(request, HttpStatusCode.Created, new
            {
                userId,
                projectId = payload.ProjectId,
                name = payload.Name.Trim(),
                email = payload.Email.Trim(),
                accessToken = $"project:{payload.ProjectId}"
            });
        }
        catch (Microsoft.Data.SqlClient.SqlException exception) when (exception.Number is 2601 or 2627)
        {
            await transaction.RollbackAsync();
            return await ApiHelpers.Problem(request, HttpStatusCode.Conflict, "EMAIL_EXISTS", "A user with this email already exists.");
        }
    }

    [Function("AuthLoginProject")]
    public async Task<HttpResponseData> LoginProject(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "auth/login")] HttpRequestData request)
    {
        var payload = await ApiHelpers.ReadJson<ProjectUserLoginRequest>(request);
        if (payload is null || string.IsNullOrWhiteSpace(payload.Email) || string.IsNullOrWhiteSpace(payload.Password))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Email and password are required.");

        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT TOP (1) u.UserId, COALESCE(u.Name,u.DisplayName), u.Email, u.IsActive,
                   u.PasswordHash, u.ProjectId
            FROM dbo.Users u
            WHERE u.NormalizedEmail=@Email;
            """;
        command.Parameters.AddWithValue("@Email", payload.Email.Trim().ToUpperInvariant());
        await using var reader = await command.ExecuteReaderAsync();
        if (!await reader.ReadAsync())
            return await ApiHelpers.Problem(request, HttpStatusCode.Unauthorized, "INVALID_CREDENTIALS", "Email or password is incorrect.");

        var userId = reader.GetGuid(0);
        var name = reader.GetString(1);
        var email = reader.GetString(2);
        var active = reader.GetBoolean(3);
        var passwordHash = reader.IsDBNull(4) ? null : reader.GetString(4);
        var projectId = reader.IsDBNull(5) ? Guid.Empty : reader.GetGuid(5);
        if (!active)
            return await ApiHelpers.Problem(request, HttpStatusCode.Unauthorized, "USER_INACTIVE", "This user account is inactive.");
        if (projectId == Guid.Empty)
            return await ApiHelpers.Problem(request, HttpStatusCode.Forbidden, "PROJECT_ACCESS_DENIED", "User has no project association.");
        if (passwordHash is not null && !VerifyPassword(payload.Password, passwordHash))
            return await ApiHelpers.Problem(request, HttpStatusCode.Unauthorized, "INVALID_CREDENTIALS", "Email or password is incorrect.");

        return await ApiHelpers.Json(request, HttpStatusCode.OK, new
        {
            accessToken = $"project:{projectId}",
            refreshToken = $"project:{projectId}",
            expiresAtUtc = DateTime.UtcNow.AddHours(8),
            user = new { userId, name, displayName = name, email, isActive = active, projectId }
        });
    }

    private static string HashPassword(string password)
    {
        Span<byte> salt = stackalloc byte[16];
        RandomNumberGenerator.Fill(salt);
        var bytes = Rfc2898DeriveBytes.Pbkdf2(password, salt.ToArray(), 100_000, HashAlgorithmName.SHA256, 32);
        return $"PBKDF2$100000${Convert.ToHexString(salt)}${Convert.ToHexString(bytes)}";
    }

    private static bool VerifyPassword(string password, string stored)
    {
        var parts = stored.Split('$');
        if (parts.Length != 4 || parts[0] != "PBKDF2")
            return false;
        if (!int.TryParse(parts[1], out var iterations))
            return false;
        try
        {
            var salt = Convert.FromHexString(parts[2]);
            var expected = Convert.FromHexString(parts[3]);
            var actual = Rfc2898DeriveBytes.Pbkdf2(password, salt, iterations, HashAlgorithmName.SHA256, expected.Length);
            return CryptographicOperations.FixedTimeEquals(actual, expected);
        }
        catch
        {
            return false;
        }
    }

}

public sealed class ProjectUserRegisterRequest
{
    [JsonPropertyName("name")]
    public string? Name { get; init; }
    [JsonPropertyName("projectId")]
    public Guid? ProjectId { get; init; }
    [JsonPropertyName("email")]
    public string? Email { get; init; }
    [JsonPropertyName("phoneNumber")]
    public string? PhoneNumber { get; init; }
    [JsonPropertyName("password")]
    public string? Password { get; init; }
}

public sealed class ProjectUserLoginRequest
{
    [JsonPropertyName("email")]
    public string? Email { get; init; }
    [JsonPropertyName("password")]
    public string? Password { get; init; }
}
