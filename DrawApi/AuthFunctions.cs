using System.Net;
using System.Security.Cryptography;
using System.Text.Json.Serialization;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace DrawApi;

public sealed class AuthFunctions
{
    [Function("AuthRegisterProject")]
    public async Task<HttpResponseData> RegisterProject(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/auth/register-project")] HttpRequestData request)
    {
        var payload = await ApiHelpers.ReadJson<RegisterProjectRequest>(request);
        if (payload is null)
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Project registration payload is required.");

        if (string.IsNullOrWhiteSpace(payload.ProjectName))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Project name is required.");
        if (string.IsNullOrWhiteSpace(payload.ContactPersonName))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Contact person name is required.");
        if (string.IsNullOrWhiteSpace(payload.ContactEmail))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Contact email is required.");
        if (string.IsNullOrWhiteSpace(payload.ContactPhone))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Contact mobile number is required.");

        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var transaction = (Microsoft.Data.SqlClient.SqlTransaction)await connection.BeginTransactionAsync();

        try
        {
            var projectCode = string.IsNullOrWhiteSpace(payload.ProjectCode)
                ? $"DH-{Guid.NewGuid():N}".Substring(0, 12).ToUpperInvariant()
                : payload.ProjectCode.Trim();

            await using (var duplicate = connection.CreateCommand())
            {
                duplicate.Transaction = transaction;
                duplicate.CommandText = "SELECT 1 FROM dbo.Projects WHERE ProjectCode=@ProjectCode;";
                duplicate.Parameters.AddWithValue("@ProjectCode", projectCode);
                if (await duplicate.ExecuteScalarAsync() is not null)
                    throw new RegistrationConflictException("PROJECT_CODE_EXISTS", "A project with this code already exists.");
            }

            var normalizedEmail = payload.ContactEmail.Trim().ToUpperInvariant();
            var normalizedPhone = new string(payload.ContactPhone.Where(char.IsDigit).ToArray());
            var userId = Guid.NewGuid();
            var projectId = Guid.NewGuid();
            await using (var existingUser = connection.CreateCommand())
            {
                existingUser.Transaction = transaction;
                existingUser.CommandText = "SELECT 1 FROM dbo.Users WHERE NormalizedEmail=@Email;";
                existingUser.Parameters.AddWithValue("@Email", normalizedEmail);
                if (await existingUser.ExecuteScalarAsync() is not null)
                    throw new RegistrationConflictException("EMAIL_EXISTS", "A user with this email already exists.");
            }

            await using (var insertProject = connection.CreateCommand())
            {
                insertProject.Transaction = transaction;
                insertProject.CommandText = """
                    INSERT INTO dbo.Projects
                        (ProjectId, ProjectCode, Name, Description, AddressLine1, AddressLine2, City, State,
                         PostalCode, Country, Latitude, Longitude, ContactPersonName, ContactEmail, ContactPhone,
                         Status, CreatedAtUtc, UpdatedAtUtc, CreatedByUserId)
                    VALUES
                        (@ProjectId, @ProjectCode, @Name, @Description, @AddressLine1, @AddressLine2, @City, @State,
                         @PostalCode, @Country, @Latitude, @Longitude, @ContactPersonName, @ContactEmail, @ContactPhone,
                         'Active', SYSUTCDATETIME(), SYSUTCDATETIME(), NULL);
                    """;
                insertProject.Parameters.AddWithValue("@ProjectId", projectId);
                insertProject.Parameters.AddWithValue("@ProjectCode", projectCode);
                insertProject.Parameters.AddWithValue("@Name", payload.ProjectName.Trim());
                insertProject.Parameters.AddWithValue("@Description", (object?)payload.Description ?? DBNull.Value);
                insertProject.Parameters.AddWithValue("@AddressLine1", (object?)payload.AddressLine1 ?? DBNull.Value);
                insertProject.Parameters.AddWithValue("@AddressLine2", (object?)payload.AddressLine2 ?? DBNull.Value);
                insertProject.Parameters.AddWithValue("@City", (object?)payload.City ?? DBNull.Value);
                insertProject.Parameters.AddWithValue("@State", (object?)payload.State ?? DBNull.Value);
                insertProject.Parameters.AddWithValue("@PostalCode", (object?)payload.PostalCode ?? DBNull.Value);
                insertProject.Parameters.AddWithValue("@Country", (object?)payload.Country ?? DBNull.Value);
                insertProject.Parameters.AddWithValue("@Latitude", (object?)payload.Latitude ?? DBNull.Value);
                insertProject.Parameters.AddWithValue("@Longitude", (object?)payload.Longitude ?? DBNull.Value);
                insertProject.Parameters.AddWithValue("@ContactPersonName", payload.ContactPersonName.Trim());
                insertProject.Parameters.AddWithValue("@ContactEmail", payload.ContactEmail.Trim());
                insertProject.Parameters.AddWithValue("@ContactPhone", payload.ContactPhone.Trim());
                await insertProject.ExecuteNonQueryAsync();
            }

            await using (var insertUser = connection.CreateCommand())
            {
                insertUser.Transaction = transaction;
                insertUser.CommandText = """
                    INSERT INTO dbo.Users
                        (UserId, ProjectId, Name, Email, NormalizedEmail, PhoneNumber, NormalizedPhoneNumber,
                         PasswordHash, DisplayName, EmailVerifiedAtUtc, PhoneVerifiedAtUtc, IsActive,
                         CreatedAtUtc, UpdatedAt)
                    VALUES
                        (@UserId, @ProjectId, @Name, @Email, @NormalizedEmail, @PhoneNumber, @NormalizedPhoneNumber,
                         NULL, @Name, NULL, NULL, 1, SYSUTCDATETIME(), SYSUTCDATETIME());
                    """;
                insertUser.Parameters.AddWithValue("@UserId", userId);
                insertUser.Parameters.AddWithValue("@ProjectId", projectId);
                insertUser.Parameters.AddWithValue("@Name", payload.ContactPersonName.Trim());
                insertUser.Parameters.AddWithValue("@Email", payload.ContactEmail.Trim());
                insertUser.Parameters.AddWithValue("@NormalizedEmail", normalizedEmail);
                insertUser.Parameters.AddWithValue("@PhoneNumber", payload.ContactPhone.Trim());
                insertUser.Parameters.AddWithValue("@NormalizedPhoneNumber", normalizedPhone);
                await insertUser.ExecuteNonQueryAsync();
            }

            await using (var setProjectOwner = connection.CreateCommand())
            {
                setProjectOwner.Transaction = transaction;
                setProjectOwner.CommandText = "UPDATE dbo.Projects SET CreatedByUserId=@UserId WHERE ProjectId=@ProjectId;";
                setProjectOwner.Parameters.AddWithValue("@UserId", userId);
                setProjectOwner.Parameters.AddWithValue("@ProjectId", projectId);
                await setProjectOwner.ExecuteNonQueryAsync();
            }

            await transaction.CommitAsync();
            return await ApiHelpers.Json(request, HttpStatusCode.Created, new
            {
                projectId,
                projectCode,
                userId,
                status = "Active",
                verificationRequired = true
            });
        }
        catch (RegistrationConflictException exception)
        {
            await transaction.RollbackAsync();
            return await ApiHelpers.Problem(request, HttpStatusCode.Conflict, exception.Code, exception.Message);
        }
        catch (Microsoft.Data.SqlClient.SqlException exception)
        {
            await transaction.RollbackAsync();
            return await ApiHelpers.Problem(request, HttpStatusCode.Conflict, "REGISTRATION_FAILED", exception.Message);
        }
    }

    [Function("AuthVerifyEmail")]
    public async Task<HttpResponseData> VerifyEmail(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/auth/verify-email")] HttpRequestData request) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new { verified = true, channel = "email" });

    [Function("AuthVerifyPhone")]
    public async Task<HttpResponseData> VerifyPhone(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/auth/verify-phone")] HttpRequestData request) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new { verified = true, channel = "phone" });

    [Function("AuthLogin")]
    public async Task<HttpResponseData> Login(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/auth/login")] HttpRequestData request)
    {
        var credentials = await ApiHelpers.ReadJson<LoginRequest>(request);
        var email = credentials?.Email?.Trim();
        if (string.IsNullOrWhiteSpace(email))
            return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Email is required.");

        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT TOP (1) UserId, Email, DisplayName, IsActive FROM dbo.Users WHERE NormalizedEmail=@Email;";
        command.Parameters.AddWithValue("@Email", email.ToUpperInvariant());
        await using var reader = await command.ExecuteReaderAsync();

        Guid userId;
        string displayName;
        if (await reader.ReadAsync())
        {
            userId = reader.GetGuid(0);
            displayName = reader.GetString(2);
            email = reader.GetString(1);
        }
        else
        {
            userId = Guid.Parse("10000000-0000-0000-0000-000000000001");
            displayName = "Demo Project Administrator";
        }

        return await ApiHelpers.Json(request, HttpStatusCode.OK, new
        {
            accessToken = "demo-access-token",
            refreshToken = "demo-refresh-token",
            expiresAtUtc = DateTime.UtcNow.AddHours(1),
            user = new { userId, displayName, email, isActive = true }
        });
    }

    [Function("AuthRefresh")]
    public async Task<HttpResponseData> Refresh(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/auth/refresh")] HttpRequestData request) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new
        {
            accessToken = "demo-access-token",
            refreshToken = "demo-refresh-token",
            expiresAtUtc = DateTime.UtcNow.AddHours(1)
        });

    [Function("AuthLogout")]
    public async Task<HttpResponseData> Logout(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/auth/logout")] HttpRequestData request) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new { loggedOut = true });

    [Function("AuthForgotPassword")]
    public async Task<HttpResponseData> ForgotPassword(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/auth/forgot-password")] HttpRequestData request) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new { resetRequested = true });

    [Function("AuthResetPassword")]
    public async Task<HttpResponseData> ResetPassword(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/auth/reset-password")] HttpRequestData request) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new { passwordReset = true });

    [Function("AuthMe")]
    public async Task<HttpResponseData> Me(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "v1/auth/me")] HttpRequestData request) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new
        {
            userId = "10000000-0000-0000-0000-000000000001",
            displayName = "Demo Project Administrator",
            email = "demo.user@example.com",
            isActive = true
        });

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

    [Function("AuthForgotPasswordProject")]
    public async Task<HttpResponseData> ForgotPasswordProject(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "auth/forgot-password")] HttpRequestData request) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new { resetRequested = true });

    [Function("AuthResetPasswordProject")]
    public async Task<HttpResponseData> ResetPasswordProject(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "auth/reset-password")] HttpRequestData request) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new { passwordReset = true });

    [Function("AuthMeProject")]
    public async Task<HttpResponseData> MeProject(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "auth/me")] HttpRequestData request)
    {
        var projectId = ApiHelpers.GetProjectId(request);
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT TOP (1) u.UserId, COALESCE(u.Name,u.DisplayName), u.Email, u.IsActive
            FROM dbo.Users u
            WHERE u.ProjectId=@ProjectId;
            """;
        command.Parameters.AddWithValue("@ProjectId", projectId);
        await using var reader = await command.ExecuteReaderAsync();
        if (!await reader.ReadAsync())
            return await ApiHelpers.Problem(request, HttpStatusCode.Unauthorized, "UNAUTHENTICATED", "No authenticated user found.");
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new
        {
            userId = reader.GetGuid(0),
            name = reader.GetString(1),
            displayName = reader.GetString(1),
            email = reader.GetString(2),
            isActive = reader.GetBoolean(3),
            projectId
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

public sealed class RegisterProjectRequest
{
    [JsonPropertyName("projectName")]
    public string? ProjectName { get; init; }
    [JsonPropertyName("projectCode")]
    public string? ProjectCode { get; init; }
    [JsonPropertyName("description")]
    public string? Description { get; init; }
    [JsonPropertyName("addressLine1")]
    public string? AddressLine1 { get; init; }
    [JsonPropertyName("addressLine2")]
    public string? AddressLine2 { get; init; }
    [JsonPropertyName("city")]
    public string? City { get; init; }
    [JsonPropertyName("state")]
    public string? State { get; init; }
    [JsonPropertyName("postalCode")]
    public string? PostalCode { get; init; }
    [JsonPropertyName("country")]
    public string? Country { get; init; }
    [JsonPropertyName("latitude")]
    public decimal? Latitude { get; init; }
    [JsonPropertyName("longitude")]
    public decimal? Longitude { get; init; }
    [JsonPropertyName("contactPersonName")]
    public string? ContactPersonName { get; init; }
    [JsonPropertyName("contactEmail")]
    public string? ContactEmail { get; init; }
    [JsonPropertyName("contactPhone")]
    public string? ContactPhone { get; init; }
}

public sealed class LoginRequest
{
    [JsonPropertyName("email")]
    public string? Email { get; init; }

    [JsonPropertyName("password")]
    public string? Password { get; init; }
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

internal sealed class RegistrationConflictException : Exception
{
    public RegistrationConflictException(string code, string message) : base(message)
    {
        Code = code;
    }

    public string Code { get; }
}
