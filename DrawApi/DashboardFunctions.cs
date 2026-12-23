using System.Net;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace DrawApi;

public sealed class DashboardFunctions
{
    [Function("GetProjectDashboard")]
    public async Task<HttpResponseData> GetDashboard(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "v1/projects/{projectId:guid}/dashboard")] HttpRequestData request,
        Guid projectId)
    {
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();

        await using var totals = connection.CreateCommand();
        totals.CommandText = """
            SELECT
              (SELECT COUNT(*) FROM dbo.Drawings WHERE ProjectId=@ProjectId),
              (SELECT COUNT(*) FROM dbo.DrawingRevisions r JOIN dbo.Drawings d ON d.DrawingId=r.DrawingId WHERE d.ProjectId=@ProjectId AND r.Status='GFC' AND r.IsCurrent=1),
              (SELECT COUNT(*) FROM dbo.DrawingRevisions r JOIN dbo.Drawings d ON d.DrawingId=r.DrawingId WHERE d.ProjectId=@ProjectId AND r.Status='ForReview'),
              (SELECT COUNT(*) FROM dbo.DrawingRevisions r JOIN dbo.Drawings d ON d.DrawingId=r.DrawingId WHERE d.ProjectId=@ProjectId AND r.Status='ForApproval');
            """;
        totals.Parameters.AddWithValue("@ProjectId", projectId);
        await using var reader = await totals.ExecuteReaderAsync();
        await reader.ReadAsync();
        var dashboard = new
        {
            projectId,
            totalDrawings = reader.GetInt32(0),
            currentGfcDrawings = reader.GetInt32(1),
            newerRevisionPendingCount = 0,
            revisionsAwaitingReview = reader.GetInt32(2),
            revisionsAwaitingApproval = reader.GetInt32(3),
            recentUploads = Array.Empty<object>(),
            recentWorkflowEvents = Array.Empty<object>(),
            pendingActions = Array.Empty<object>()
        };
        return await ApiHelpers.Json(request, HttpStatusCode.OK, dashboard);
    }
}
