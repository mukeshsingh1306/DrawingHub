using System.Net;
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
            await using (var existingUser = connection.CreateCommand())
            {
                existingUser.Transaction = transaction;
                existingUser.CommandText = "SELECT TOP (1) UserId FROM dbo.Users WHERE NormalizedEmail=@Email;";
                existingUser.Parameters.AddWithValue("@Email", normalizedEmail);
                var existing = await existingUser.ExecuteScalarAsync();
                if (existing is Guid foundUserId)
                    userId = foundUserId;
            }

            if (await UserExists(connection, transaction, userId) is false)
            {
                await using var insertUser = connection.CreateCommand();
                insertUser.Transaction = transaction;
                insertUser.CommandText = """
                    INSERT INTO dbo.Users
                        (UserId, Email, NormalizedEmail, PhoneNumber, NormalizedPhoneNumber,
                         PasswordHash, DisplayName, EmailVerifiedAtUtc, PhoneVerifiedAtUtc, IsActive, CreatedAtUtc)
                    VALUES
                        (@UserId, @Email, @NormalizedEmail, @PhoneNumber, @NormalizedPhoneNumber,
                         NULL, @DisplayName, NULL, NULL, 1, SYSUTCDATETIME());
                    """;
                insertUser.Parameters.AddWithValue("@UserId", userId);
                insertUser.Parameters.AddWithValue("@Email", payload.ContactEmail.Trim());
                insertUser.Parameters.AddWithValue("@NormalizedEmail", normalizedEmail);
                insertUser.Parameters.AddWithValue("@PhoneNumber", payload.ContactPhone.Trim());
                insertUser.Parameters.AddWithValue("@NormalizedPhoneNumber", normalizedPhone);
                insertUser.Parameters.AddWithValue("@DisplayName", payload.ContactPersonName.Trim());
                await insertUser.ExecuteNonQueryAsync();
            }

            var projectId = Guid.NewGuid();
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
                         'Active', SYSUTCDATETIME(), SYSUTCDATETIME(), @UserId);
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
                insertProject.Parameters.AddWithValue("@UserId", userId);
                await insertProject.ExecuteNonQueryAsync();
            }

            await using (var insertMembership = connection.CreateCommand())
            {
                insertMembership.Transaction = transaction;
                insertMembership.CommandText = """
                    INSERT INTO dbo.ProjectUsers
                        (ProjectUserId, ProjectId, UserId, Role, Status, InvitedByUserId, InvitedAtUtc, JoinedAtUtc,
                         CanUpload, CanReview, CanApprove, CanReleaseGfc, CanDownload)
                    VALUES
                        (NEWID(), @ProjectId, @UserId, 'ProjectAdmin', 'Active', @UserId, SYSUTCDATETIME(), SYSUTCDATETIME(),
                         1, 1, 1, 1, 1);
                    """;
                insertMembership.Parameters.AddWithValue("@ProjectId", projectId);
                insertMembership.Parameters.AddWithValue("@UserId", userId);
                await insertMembership.ExecuteNonQueryAsync();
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

    private static async Task<bool> UserExists(
        Microsoft.Data.SqlClient.SqlConnection connection,
        Microsoft.Data.SqlClient.SqlTransaction transaction,
        Guid userId)
    {
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = "SELECT 1 FROM dbo.Users WHERE UserId=@UserId;";
        command.Parameters.AddWithValue("@UserId", userId);
        return await command.ExecuteScalarAsync() is not null;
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

internal sealed class RegistrationConflictException : Exception
{
    public RegistrationConflictException(string code, string message) : base(message)
    {
        Code = code;
    }

    public string Code { get; }
}
