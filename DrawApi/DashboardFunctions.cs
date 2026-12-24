using System.Net;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;
using Microsoft.Data.SqlClient;

namespace DrawApi;

public sealed class DashboardFunctions
{
    [Function("GetProjectDashboardRefactored")]
    public async Task<HttpResponseData> GetProjectDashboardRefactored(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "dashboard")] HttpRequestData request)
    {
        var projectId = ApiHelpers.GetProjectId(request);
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        int totalDrawings;
        await using (var totals = connection.CreateCommand())
        {
            totals.CommandText = "SELECT COUNT(*) FROM dbo.Drawings WHERE ProjectId=@ProjectId;";
            totals.Parameters.AddWithValue("@ProjectId", projectId);
            totalDrawings = Convert.ToInt32(await totals.ExecuteScalarAsync());
        }

        var byLevel = new List<object>();
        await using (var levels = connection.CreateCommand())
        {
            levels.CommandText = """
                SELECT COALESCE(Level,'Unassigned'), COUNT(*)
                FROM dbo.Drawings
                WHERE ProjectId=@ProjectId
                GROUP BY Level
                ORDER BY COALESCE(Level,'Unassigned');
                """;
            levels.Parameters.AddWithValue("@ProjectId", projectId);
            await using var reader = await levels.ExecuteReaderAsync();
            while (await reader.ReadAsync())
                byLevel.Add(new { level = reader.GetString(0), count = reader.GetInt32(1) });
        }

        var byTower = new List<object>();
        await using (var towers = connection.CreateCommand())
        {
            towers.CommandText = """
                SELECT COALESCE(Tower,'Unassigned'), COUNT(*)
                FROM dbo.Drawings
                WHERE ProjectId=@ProjectId
                GROUP BY Tower
                ORDER BY COALESCE(Tower,'Unassigned');
                """;
            towers.Parameters.AddWithValue("@ProjectId", projectId);
            await using var reader = await towers.ExecuteReaderAsync();
            while (await reader.ReadAsync())
                byTower.Add(new { tower = reader.GetString(0), count = reader.GetInt32(1) });
        }

        return await ApiHelpers.Json(request, HttpStatusCode.OK, new
        {
            projectId,
            totalDrawings,
            recentUploads = Array.Empty<object>(),
            drawingsByLevel = byLevel,
            drawingsByTower = byTower,
            drawingsByFileType = await GetDrawingFileTypes(connection, projectId)
        });
    }

    [Function("GetProjectDashboard")]
    public async Task<HttpResponseData> GetDashboard(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "v1/projects/{projectId:guid}/dashboard")] HttpRequestData request,
        Guid projectId)
    {
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();

        await using var totals = connection.CreateCommand();
        totals.CommandText = """
            SELECT COUNT(*)
            FROM dbo.Drawings
            WHERE ProjectId=@ProjectId;
            """;
        totals.Parameters.AddWithValue("@ProjectId", projectId);
        var totalDrawings = Convert.ToInt32(await totals.ExecuteScalarAsync());
        var dashboard = new
        {
            projectId,
            totalDrawings,
            recentUploads = Array.Empty<object>(),
            recentWorkflowEvents = Array.Empty<object>(),
            pendingActions = Array.Empty<object>()
        };
        return await ApiHelpers.Json(request, HttpStatusCode.OK, dashboard);
    }

    private static async Task<object[]> GetDrawingFileTypes(SqlConnection connection, Guid projectId)
    {
        await using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT COALESCE(FileType, 'Unknown'), COUNT(*)
            FROM dbo.Drawings
            WHERE ProjectId=@ProjectId
            GROUP BY FileType
            ORDER BY COALESCE(FileType, 'Unknown');
            """;
        command.Parameters.AddWithValue("@ProjectId", projectId);
        await using var reader = await command.ExecuteReaderAsync();
        var items = new List<object>();
        while (await reader.ReadAsync())
            items.Add(new { fileType = reader.GetString(0), count = reader.GetInt32(1) });
        return items.ToArray();
    }
}
