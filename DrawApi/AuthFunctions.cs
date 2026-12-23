using System.Net;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace DrawApi;

public sealed class AuthFunctions
{
    [Function("AuthRegisterProject")]
    public async Task<HttpResponseData> RegisterProject(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/auth/register-project")] HttpRequestData request)
    {
        var body = await ApiHelpers.ReadJson<object>(request);
        return await ApiHelpers.Json(request, HttpStatusCode.Created, new
        {
            projectId = "20000000-0000-0000-0000-000000000001",
            userId = "10000000-0000-0000-0000-000000000001",
            status = "PendingVerification",
            verificationRequired = true,
            received = body != null
        });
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
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/auth/login")] HttpRequestData request) =>
        await ApiHelpers.Json(request, HttpStatusCode.OK, new
        {
            accessToken = "demo-access-token",
            refreshToken = "demo-refresh-token",
            expiresAtUtc = DateTime.UtcNow.AddHours(1)
        });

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
}
