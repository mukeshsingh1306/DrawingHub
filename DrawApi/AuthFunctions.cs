using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Serialization;
using Google.Apis.Auth;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;
using Microsoft.Data.SqlClient;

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
            string.IsNullOrWhiteSpace(payload.Password))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Name, email and password are required.");

        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var transaction = (Microsoft.Data.SqlClient.SqlTransaction)await connection.BeginTransactionAsync();
        try
        {
            if (payload.ProjectId is Guid requestedProjectId)
            {
                await using var project = connection.CreateCommand();
                project.Transaction = transaction;
                project.CommandText = "SELECT 1 FROM dbo.Projects WHERE ProjectId=@ProjectId;";
                project.Parameters.AddWithValue("@ProjectId", requestedProjectId);
                if (await project.ExecuteScalarAsync() is null)
                    return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Project not found.");
            }

            var userId = Guid.NewGuid();
            var normalizedEmail = payload.Email.Trim().ToUpperInvariant();
            var setupToken = payload.ProjectId is null ? NewSetupToken() : null;
            await using var insert = connection.CreateCommand();
            insert.Transaction = transaction;
            insert.CommandText = """
                INSERT INTO dbo.Users
                    (UserId, ProjectId, Name, DisplayName, Email, NormalizedEmail,
                     PhoneNumber, PasswordHash, SetupTokenHash, SetupTokenExpiresAtUtc,
                     IsActive, CreatedAtUtc, UpdatedAt)
                VALUES
                    (@UserId, @ProjectId, @Name, @Name, @Email, @NormalizedEmail,
                     @PhoneNumber, @PasswordHash, @SetupTokenHash, @SetupTokenExpiresAtUtc,
                     1, SYSUTCDATETIME(), SYSUTCDATETIME());
                """;
            insert.Parameters.AddWithValue("@UserId", userId);
            insert.Parameters.AddWithValue("@ProjectId", (object?)payload.ProjectId ?? DBNull.Value);
            insert.Parameters.AddWithValue("@Name", payload.Name.Trim());
            insert.Parameters.AddWithValue("@Email", payload.Email.Trim());
            insert.Parameters.AddWithValue("@NormalizedEmail", normalizedEmail);
            insert.Parameters.AddWithValue("@PhoneNumber", (object?)payload.PhoneNumber?.Trim() ?? DBNull.Value);
            insert.Parameters.AddWithValue("@PasswordHash", HashPassword(payload.Password));
            insert.Parameters.AddWithValue("@SetupTokenHash", setupToken is null ? DBNull.Value : HashSetupToken(setupToken));
            insert.Parameters.AddWithValue("@SetupTokenExpiresAtUtc", setupToken is null ? DBNull.Value : DateTime.UtcNow.AddHours(8));
            await insert.ExecuteNonQueryAsync();

            await transaction.CommitAsync();
            return await ApiHelpers.Json(request, HttpStatusCode.Created, new
            {
                userId,
                projectId = payload.ProjectId,
                name = payload.Name.Trim(),
                email = payload.Email.Trim(),
                accessToken = payload.ProjectId is Guid projectId ? $"project:{projectId}" : setupToken
            });
        }
        catch (Microsoft.Data.SqlClient.SqlException exception) when (exception.Number is 2601 or 2627)
        {
            await transaction.RollbackAsync();
            return await ApiHelpers.Problem(request, HttpStatusCode.Conflict, "EMAIL_EXISTS", "A user with this email already exists.");
        }
    }

    [Function("AuthGoogleSignIn")]
    public async Task<HttpResponseData> GoogleSignIn(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "auth/google")] HttpRequestData request)
    {
        var clientIds = GoogleClientIds();
        if (clientIds.Length == 0)
            return await ApiHelpers.Problem(request, HttpStatusCode.ServiceUnavailable, "GOOGLE_SSO_NOT_CONFIGURED",
                "Google sign-in is not configured. Set GOOGLE_OAUTH_CLIENT_IDS on the API.");

        var body = await ApiHelpers.ReadJson<GoogleSignInRequest>(request);
        if (string.IsNullOrWhiteSpace(body?.IdToken))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "A Google ID token is required.");

        GoogleJsonWebSignature.Payload identity;
        try
        {
            identity = await GoogleJsonWebSignature.ValidateAsync(body.IdToken, new GoogleJsonWebSignature.ValidationSettings
            {
                Audience = clientIds
            });
        }
        catch (InvalidJwtException)
        {
            return await ApiHelpers.Problem(request, HttpStatusCode.Unauthorized, "INVALID_GOOGLE_TOKEN", "Google sign-in could not verify your account.");
        }

        if (!identity.EmailVerified || string.IsNullOrWhiteSpace(identity.Subject) || string.IsNullOrWhiteSpace(identity.Email))
            return await ApiHelpers.Problem(request, HttpStatusCode.Unauthorized, "UNVERIFIED_GOOGLE_ACCOUNT", "Use a Google account with a verified email address.");

        var email = identity.Email.Trim();
        var normalizedEmail = email.ToUpperInvariant();
        var displayName = string.IsNullOrWhiteSpace(identity.Name) ? email.Split('@')[0] : identity.Name.Trim();
        if (displayName.Length > 150)
            displayName = displayName[..150];

        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync();
        try
        {
            await using var find = connection.CreateCommand();
            find.Transaction = transaction;
            find.CommandText = """
                SELECT TOP (1) UserId, Name, Email, IsActive, ProjectId, GoogleSubject
                FROM dbo.Users WITH (UPDLOCK, HOLDLOCK)
                WHERE GoogleSubject=@GoogleSubject OR NormalizedEmail=@NormalizedEmail;
                """;
            find.Parameters.AddWithValue("@GoogleSubject", identity.Subject);
            find.Parameters.AddWithValue("@NormalizedEmail", normalizedEmail);
            await using var reader = await find.ExecuteReaderAsync();

            Guid userId;
            string name;
            string storedEmail;
            bool active;
            Guid? projectId;
            string? googleSubject;
            bool isNewUser;
            if (await reader.ReadAsync())
            {
                userId = reader.GetGuid(0);
                name = reader.GetString(1);
                storedEmail = reader.GetString(2);
                active = reader.GetBoolean(3);
                projectId = reader.IsDBNull(4) ? null : reader.GetGuid(4);
                googleSubject = reader.IsDBNull(5) ? null : reader.GetString(5);
                isNewUser = false;
            }
            else
            {
                userId = Guid.NewGuid();
                name = displayName;
                storedEmail = email;
                active = true;
                projectId = null;
                googleSubject = null;
                isNewUser = true;
            }
            await reader.CloseAsync();

            if (!active)
                return await ApiHelpers.Problem(request, HttpStatusCode.Forbidden, "USER_INACTIVE", "This user account is inactive.");
            if (googleSubject is not null && !string.Equals(googleSubject, identity.Subject, StringComparison.Ordinal))
                return await ApiHelpers.Problem(request, HttpStatusCode.Conflict, "GOOGLE_ACCOUNT_CONFLICT",
                    "This email is already linked to a different Google account.");

            var setupToken = projectId is null ? NewSetupToken() : null;
            await using var save = connection.CreateCommand();
            save.Transaction = transaction;
            if (isNewUser)
            {
                save.CommandText = """
                    INSERT INTO dbo.Users
                        (UserId, ProjectId, Name, DisplayName, Email, NormalizedEmail, PhoneNumber,
                         PasswordHash, GoogleSubject, SetupTokenHash, SetupTokenExpiresAtUtc,
                         EmailVerifiedAtUtc, IsActive, CreatedAtUtc, UpdatedAt)
                    VALUES
                        (@UserId, NULL, @Name, @Name, @Email, @NormalizedEmail, NULL,
                         NULL, @GoogleSubject, @SetupTokenHash, @SetupTokenExpiresAtUtc,
                         SYSUTCDATETIME(), 1, SYSUTCDATETIME(), SYSUTCDATETIME());
                    """;
            }
            else
            {
                save.CommandText = """
                    UPDATE dbo.Users
                    SET GoogleSubject=@GoogleSubject, SetupTokenHash=@SetupTokenHash,
                        SetupTokenExpiresAtUtc=@SetupTokenExpiresAtUtc,
                        EmailVerifiedAtUtc=SYSUTCDATETIME(), UpdatedAt=SYSUTCDATETIME()
                    WHERE UserId=@UserId AND (GoogleSubject IS NULL OR GoogleSubject=@GoogleSubject);
                    """;
            }
            save.Parameters.AddWithValue("@UserId", userId);
            save.Parameters.AddWithValue("@Name", name);
            save.Parameters.AddWithValue("@Email", storedEmail);
            save.Parameters.AddWithValue("@NormalizedEmail", normalizedEmail);
            save.Parameters.AddWithValue("@GoogleSubject", identity.Subject);
            save.Parameters.AddWithValue("@SetupTokenHash", setupToken is null ? DBNull.Value : HashSetupToken(setupToken));
            save.Parameters.AddWithValue("@SetupTokenExpiresAtUtc", setupToken is null ? DBNull.Value : DateTime.UtcNow.AddHours(8));
            await save.ExecuteNonQueryAsync();
            await transaction.CommitAsync();

            return await ApiHelpers.Json(request, HttpStatusCode.OK, new
            {
                accessToken = projectId is Guid associatedProject ? $"project:{associatedProject}" : setupToken,
                refreshToken = projectId is Guid refreshProject ? $"project:{refreshProject}" : setupToken,
                expiresAtUtc = DateTime.UtcNow.AddHours(8),
                user = new { userId, displayName = name, email = storedEmail, isActive = active, projectId }
            });
        }
        catch (SqlException exception) when (exception.Number is 2601 or 2627)
        {
            await transaction.RollbackAsync();
            return await ApiHelpers.Problem(request, HttpStatusCode.Conflict, "GOOGLE_ACCOUNT_CONFLICT",
                "A user account already exists with this email or Google identity.");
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
        Guid? projectId = reader.IsDBNull(5) ? null : reader.GetGuid(5);
        await reader.CloseAsync();
        if (!active)
            return await ApiHelpers.Problem(request, HttpStatusCode.Unauthorized, "USER_INACTIVE", "This user account is inactive.");
        if (passwordHash is null || !VerifyPassword(payload.Password, passwordHash))
            return await ApiHelpers.Problem(request, HttpStatusCode.Unauthorized, "INVALID_CREDENTIALS", "Email or password is incorrect.");

        string accessToken;
        if (projectId is Guid associatedProject)
        {
            accessToken = $"project:{associatedProject}";
        }
        else
        {
            accessToken = NewSetupToken();
            await using var update = connection.CreateCommand();
            update.CommandText = """
                UPDATE dbo.Users
                SET SetupTokenHash=@SetupTokenHash, SetupTokenExpiresAtUtc=@ExpiresAtUtc, UpdatedAt=SYSUTCDATETIME()
                WHERE UserId=@UserId AND ProjectId IS NULL AND IsActive=1;
                """;
            update.Parameters.AddWithValue("@SetupTokenHash", HashSetupToken(accessToken));
            update.Parameters.AddWithValue("@ExpiresAtUtc", DateTime.UtcNow.AddHours(8));
            update.Parameters.AddWithValue("@UserId", userId);
            if (await update.ExecuteNonQueryAsync() != 1)
                return await ApiHelpers.Problem(request, HttpStatusCode.Conflict, "PROJECT_ALREADY_CONFIGURED", "This account already has a project.");
        }

        return await ApiHelpers.Json(request, HttpStatusCode.OK, new
        {
            accessToken,
            refreshToken = accessToken,
            expiresAtUtc = DateTime.UtcNow.AddHours(8),
            user = new { userId, name, displayName = name, email, isActive = active, projectId }
        });
    }

    [Function("SetupAccountProject")]
    public async Task<HttpResponseData> SetupAccountProject(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "auth/setup-project")] HttpRequestData request)
    {
        var pendingToken = GetBearerToken(request);
        if (pendingToken is null)
            return await ApiHelpers.Problem(request, HttpStatusCode.Unauthorized, "INVALID_SESSION", "Sign in before setting up a project.");

        var payload = await ApiHelpers.ReadJson<AccountProjectSetupRequest>(request);
        if (payload is null || string.IsNullOrWhiteSpace(payload.Name) ||
            string.IsNullOrWhiteSpace(payload.ContactPersonName) || string.IsNullOrWhiteSpace(payload.ContactEmail))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR",
                "Project name, contact person and contact email are required.");

        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync();
        try
        {
            Guid userId;
            string email;
            await using (var user = connection.CreateCommand())
            {
                user.Transaction = transaction;
                user.CommandText = """
                    SELECT UserId, Email FROM dbo.Users WITH (UPDLOCK, HOLDLOCK)
                    WHERE SetupTokenHash=@SetupTokenHash AND SetupTokenExpiresAtUtc>SYSUTCDATETIME()
                      AND IsActive=1 AND ProjectId IS NULL;
                    """;
                user.Parameters.AddWithValue("@SetupTokenHash", HashSetupToken(pendingToken));
                await using var reader = await user.ExecuteReaderAsync();
                if (!await reader.ReadAsync())
                    return await ApiHelpers.Problem(request, HttpStatusCode.Conflict, "PROJECT_ALREADY_CONFIGURED",
                        "This account needs to sign in again before setting up a project.");
                userId = reader.GetGuid(0);
                email = reader.GetString(1);
            }

            var projectId = Guid.NewGuid();
            var projectCode = string.IsNullOrWhiteSpace(payload.ProjectCode)
                ? $"DH-{Guid.NewGuid():N}".ToUpperInvariant()
                : payload.ProjectCode.Trim();
            await using (var createProject = connection.CreateCommand())
            {
                createProject.Transaction = transaction;
                createProject.CommandText = """
                    INSERT INTO dbo.Projects
                        (ProjectId, ProjectCode, Name, Description, City, ContactPersonName, ContactEmail,
                         ContactPhone, Status, CreatedAtUtc, UpdatedAtUtc)
                    VALUES
                        (@ProjectId, @ProjectCode, @Name, @Description, @City, @ContactPersonName,
                         @ContactEmail, @ContactPhone, 'Active', SYSUTCDATETIME(), SYSUTCDATETIME());
                    """;
                createProject.Parameters.AddWithValue("@ProjectId", projectId);
                createProject.Parameters.AddWithValue("@ProjectCode", projectCode);
                createProject.Parameters.AddWithValue("@Name", payload.Name.Trim());
                createProject.Parameters.AddWithValue("@Description", (object?)payload.Description?.Trim() ?? DBNull.Value);
                createProject.Parameters.AddWithValue("@City", (object?)payload.City?.Trim() ?? DBNull.Value);
                createProject.Parameters.AddWithValue("@ContactPersonName", payload.ContactPersonName.Trim());
                createProject.Parameters.AddWithValue("@ContactEmail", payload.ContactEmail.Trim());
                createProject.Parameters.AddWithValue("@ContactPhone", (object?)payload.ContactPhone?.Trim() ?? "");
                await createProject.ExecuteNonQueryAsync();
            }

            await using (var associate = connection.CreateCommand())
            {
                associate.Transaction = transaction;
                associate.CommandText = """
                    UPDATE dbo.Users
                    SET ProjectId=@ProjectId, SetupTokenHash=NULL, SetupTokenExpiresAtUtc=NULL, UpdatedAt=SYSUTCDATETIME()
                    WHERE UserId=@UserId AND ProjectId IS NULL AND IsActive=1;
                    """;
                associate.Parameters.AddWithValue("@ProjectId", projectId);
                associate.Parameters.AddWithValue("@UserId", userId);
                if (await associate.ExecuteNonQueryAsync() != 1)
                    return await ApiHelpers.Problem(request, HttpStatusCode.Conflict, "PROJECT_ALREADY_CONFIGURED",
                        "This account already has a project.");
            }

            await transaction.CommitAsync();
            return await ApiHelpers.Json(request, HttpStatusCode.Created, new
            {
                projectId,
                projectCode,
                name = payload.Name.Trim(),
                status = "Active",
                accessToken = $"project:{projectId}",
                user = new { userId, displayName = payload.ContactPersonName.Trim(), email, isActive = true, projectId }
            });
        }
        catch (SqlException exception) when (exception.Number is 2601 or 2627)
        {
            await transaction.RollbackAsync();
            return await ApiHelpers.Problem(request, HttpStatusCode.Conflict, "PROJECT_CODE_EXISTS",
                "A project with this code already exists.");
        }
    }

    private static string? GetBearerToken(HttpRequestData request)
    {
        if (!request.Headers.TryGetValues("Authorization", out var values))
            return null;
        var authorization = values.FirstOrDefault() ?? string.Empty;
        const string prefix = "Bearer ";
        return authorization.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)
            ? authorization[prefix.Length..].Trim()
            : null;
    }

    private static string NewSetupToken() =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
            .TrimEnd('=')
            .Replace('+', '-')
            .Replace('/', '_');

    private static string HashSetupToken(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private static string[] GoogleClientIds() =>
        (Environment.GetEnvironmentVariable("GOOGLE_OAUTH_CLIENT_IDS") ?? string.Empty)
            .Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);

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

public sealed class GoogleSignInRequest
{
    [JsonPropertyName("idToken")]
    public string? IdToken { get; init; }
}

public sealed class AccountProjectSetupRequest
{
    [JsonPropertyName("name")]
    public string? Name { get; init; }
    [JsonPropertyName("projectCode")]
    public string? ProjectCode { get; init; }
    [JsonPropertyName("description")]
    public string? Description { get; init; }
    [JsonPropertyName("city")]
    public string? City { get; init; }
    [JsonPropertyName("contactPersonName")]
    public string? ContactPersonName { get; init; }
    [JsonPropertyName("contactEmail")]
    public string? ContactEmail { get; init; }
    [JsonPropertyName("contactPhone")]
    public string? ContactPhone { get; init; }
}

public sealed class ProjectUserLoginRequest
{
    [JsonPropertyName("email")]
    public string? Email { get; init; }
    [JsonPropertyName("password")]
    public string? Password { get; init; }
}
