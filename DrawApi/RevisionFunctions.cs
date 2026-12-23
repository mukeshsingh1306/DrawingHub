using System.Net;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;
using Microsoft.Data.SqlClient;

namespace DrawApi;

public sealed class RevisionFunctions
{
    [Function("GetDrawingRevisions")]
    public async Task<HttpResponseData> GetRevisions(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}/revisions")] HttpRequestData request,
        Guid projectId, Guid drawingId)
    {
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT RevisionId, RevisionCode, Status, InformationStatusCode, SuitabilityCode, IsCurrent, RevisionDate, CreatedAtUtc FROM dbo.DrawingRevisions WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId ORDER BY CreatedAtUtc DESC;";
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@DrawingId", drawingId);
        await using var reader = await command.ExecuteReaderAsync();
        var items = new List<object>();
        while (await reader.ReadAsync())
            items.Add(new { revisionId = reader.GetGuid(0), revisionCode = reader.GetString(1), status = reader.GetString(2), informationStatusCode = reader.IsDBNull(3) ? null : reader.GetString(3), suitabilityCode = reader.IsDBNull(4) ? null : reader.GetString(4), isCurrent = reader.GetBoolean(5), revisionDate = reader.IsDBNull(6) ? null : reader.GetDateTime(6).ToString("yyyy-MM-dd"), createdAtUtc = reader.GetDateTime(7) });
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new { items });
    }

    [Function("CreateDrawingRevision")]
    public async Task<HttpResponseData> CreateRevision(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}/revisions")] HttpRequestData request,
        Guid projectId, Guid drawingId)
    {
        var body = await ApiHelpers.ReadJson<object>(request);
        if (body is null) return await ApiHelpers.Problem(request, HttpStatusCode.BadRequest, "VALIDATION_ERROR", "Revision payload is required.");
        return await ApiHelpers.Json(request, HttpStatusCode.Created, new { revisionId = Guid.NewGuid(), projectId, drawingId, status = "Draft", isCurrent = false });
    }

    [Function("GetDrawingRevision")]
    public async Task<HttpResponseData> GetRevision(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}/revisions/{revisionId:guid}")] HttpRequestData request,
        Guid projectId, Guid drawingId, Guid revisionId)
    {
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT RevisionId, RevisionCode, Status, InformationStatusCode, SuitabilityCode, IsCurrent, RevisionNotes, ChangeDescription, CreatedAtUtc FROM dbo.DrawingRevisions WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId AND RevisionId=@RevisionId;";
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@DrawingId", drawingId);
        command.Parameters.AddWithValue("@RevisionId", revisionId);
        await using var reader = await command.ExecuteReaderAsync();
        if (!await reader.ReadAsync())
            return await ApiHelpers.Problem(request, HttpStatusCode.NotFound, "PROJECT_ACCESS_DENIED", "Revision not found.");
        var item = new { revisionId = reader.GetGuid(0), revisionCode = reader.GetString(1), status = reader.GetString(2), informationStatusCode = reader.IsDBNull(3) ? null : reader.GetString(3), suitabilityCode = reader.IsDBNull(4) ? null : reader.GetString(4), isCurrent = reader.GetBoolean(5), revisionNotes = reader.IsDBNull(6) ? null : reader.GetString(6), changeDescription = reader.IsDBNull(7) ? null : reader.GetString(7), createdAtUtc = reader.GetDateTime(8) };
        return await ApiHelpers.Json(request, HttpStatusCode.OK, item);
    }

    [Function("SubmitRevisionReview")]
    public async Task<HttpResponseData> SubmitReview(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}/revisions/{revisionId:guid}/submit-review")] HttpRequestData request,
        Guid projectId, Guid drawingId, Guid revisionId) =>
        await Transition(request, projectId, drawingId, revisionId, "Draft", "ForReview", "SubmitReview");

    [Function("RequestRevisionChanges")]
    public async Task<HttpResponseData> RequestChanges(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}/revisions/{revisionId:guid}/request-changes")] HttpRequestData request,
        Guid projectId, Guid drawingId, Guid revisionId) =>
        await Transition(request, projectId, drawingId, revisionId, "ForReview", "Draft", "RequestChanges");

    [Function("SubmitRevisionApproval")]
    public async Task<HttpResponseData> SubmitApproval(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}/revisions/{revisionId:guid}/submit-approval")] HttpRequestData request,
        Guid projectId, Guid drawingId, Guid revisionId) =>
        await Transition(request, projectId, drawingId, revisionId, "ForReview", "ForApproval", "SubmitApproval");

    [Function("ApproveRevision")]
    public async Task<HttpResponseData> Approve(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}/revisions/{revisionId:guid}/approve")] HttpRequestData request,
        Guid projectId, Guid drawingId, Guid revisionId) =>
        await Transition(request, projectId, drawingId, revisionId, "ForApproval", "ForApproval", "Approve");

    [Function("RejectRevision")]
    public async Task<HttpResponseData> Reject(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}/revisions/{revisionId:guid}/reject")] HttpRequestData request,
        Guid projectId, Guid drawingId, Guid revisionId) =>
        await Transition(request, projectId, drawingId, revisionId, null, "Rejected", "Reject");

    [Function("ReleaseRevisionGfc")]
    public async Task<HttpResponseData> ReleaseGfc(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}/revisions/{revisionId:guid}/release-gfc")] HttpRequestData request,
        Guid projectId, Guid drawingId, Guid revisionId)
    {
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);
        try
        {
            await using (var drawingCommand = connection.CreateCommand())
            {
                drawingCommand.Transaction = transaction;
                drawingCommand.CommandText = "SELECT DrawingId FROM dbo.Drawings WITH (UPDLOCK, HOLDLOCK) WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId;";
                drawingCommand.Parameters.AddWithValue("@ProjectId", projectId);
                drawingCommand.Parameters.AddWithValue("@DrawingId", drawingId);
                if (await drawingCommand.ExecuteScalarAsync() is null)
                    throw new InvalidOperationException("PROJECT_ACCESS_DENIED");
            }

            await using (var targetCommand = connection.CreateCommand())
            {
                targetCommand.Transaction = transaction;
                targetCommand.CommandText = "SELECT Status FROM dbo.DrawingRevisions WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId AND RevisionId=@RevisionId;";
                targetCommand.Parameters.AddWithValue("@ProjectId", projectId);
                targetCommand.Parameters.AddWithValue("@DrawingId", drawingId);
                targetCommand.Parameters.AddWithValue("@RevisionId", revisionId);
                var status = await targetCommand.ExecuteScalarAsync() as string;
                if (status is null) throw new InvalidOperationException("PROJECT_ACCESS_DENIED");
                if (status == "GFC") throw new InvalidOperationException("GFC_RELEASE_CONFLICT");
            }

            await using (var clearCommand = connection.CreateCommand())
            {
                clearCommand.Transaction = transaction;
                clearCommand.CommandText = "UPDATE dbo.DrawingRevisions SET IsCurrent=0 WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId AND IsCurrent=1;";
                clearCommand.Parameters.AddWithValue("@ProjectId", projectId);
                clearCommand.Parameters.AddWithValue("@DrawingId", drawingId);
                await clearCommand.ExecuteNonQueryAsync();
            }

            await using (var releaseCommand = connection.CreateCommand())
            {
                releaseCommand.Transaction = transaction;
                releaseCommand.CommandText = "UPDATE dbo.DrawingRevisions SET Status='GFC', IsCurrent=1, ReleasedAtUtc=SYSUTCDATETIME(), ReleasedByUserId='10000000-0000-0000-0000-000000000001' WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId AND RevisionId=@RevisionId;";
                releaseCommand.Parameters.AddWithValue("@ProjectId", projectId);
                releaseCommand.Parameters.AddWithValue("@DrawingId", drawingId);
                releaseCommand.Parameters.AddWithValue("@RevisionId", revisionId);
                if (await releaseCommand.ExecuteNonQueryAsync() == 0) throw new InvalidOperationException("PROJECT_ACCESS_DENIED");
            }

            await transaction.CommitAsync();
            return await ApiHelpers.Json(request, HttpStatusCode.OK, new { revisionId, status = "GFC", isCurrent = true, releasedAtUtc = DateTime.UtcNow });
        }
        catch (InvalidOperationException exception)
        {
            await transaction.RollbackAsync();
            var code = exception.Message;
            var status = code == "GFC_RELEASE_CONFLICT" ? HttpStatusCode.Conflict : HttpStatusCode.NotFound;
            return await ApiHelpers.Problem(request, status, code, "Revision release failed.");
        }
    }

    [Function("LiftRevisionHold")]
    public async Task<HttpResponseData> LiftHold(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}/revisions/{revisionId:guid}/lift-hold")] HttpRequestData request,
        Guid projectId, Guid drawingId, Guid revisionId) =>
        await ApiHelpers.Problem(request, HttpStatusCode.Conflict, "INVALID_REVISION_TRANSITION", "The OnHold status is not supported.");

    [Function("GetRevisionHistory")]
    public async Task<HttpResponseData> History(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "v1/projects/{projectId:guid}/drawings/{drawingId:guid}/revisions/{revisionId:guid}/history")] HttpRequestData request,
        Guid projectId, Guid drawingId, Guid revisionId)
    {
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT WorkflowEventId, FromStatus, ToStatus, Action, Comments, ActorUserId, OccurredAtUtc FROM dbo.RevisionWorkflowEvents WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId AND RevisionId=@RevisionId ORDER BY OccurredAtUtc DESC;";
        command.Parameters.AddWithValue("@ProjectId", projectId);
        command.Parameters.AddWithValue("@DrawingId", drawingId);
        command.Parameters.AddWithValue("@RevisionId", revisionId);
        await using var reader = await command.ExecuteReaderAsync();
        var items = new List<object>();
        while (await reader.ReadAsync())
            items.Add(new { workflowEventId = reader.GetGuid(0), fromStatus = reader.IsDBNull(1) ? null : reader.GetString(1), toStatus = reader.GetString(2), action = reader.GetString(3), comments = reader.IsDBNull(4) ? null : reader.GetString(4), actorUserId = reader.GetGuid(5), occurredAtUtc = reader.GetDateTime(6) });
        return await ApiHelpers.Json(request, HttpStatusCode.OK, new { items });
    }

    private static async Task<HttpResponseData> Transition(HttpRequestData request, Guid projectId, Guid drawingId, Guid revisionId, string? from, string to, string action)
    {
        await using var connection = ApiHelpers.Connection();
        await connection.OpenAsync();
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);
        try
        {
            await using var command = connection.CreateCommand();
            command.Transaction = transaction;
            command.CommandText = "SELECT Status FROM dbo.DrawingRevisions WITH (UPDLOCK) WHERE ProjectId=@ProjectId AND DrawingId=@DrawingId AND RevisionId=@RevisionId;";
            command.Parameters.AddWithValue("@ProjectId", projectId);
            command.Parameters.AddWithValue("@DrawingId", drawingId);
            command.Parameters.AddWithValue("@RevisionId", revisionId);
            var current = await command.ExecuteScalarAsync() as string;
            if (current is null) throw new InvalidOperationException("PROJECT_ACCESS_DENIED");
            if (from is not null && !string.Equals(current, from, StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("INVALID_REVISION_TRANSITION");

            await using var update = connection.CreateCommand();
            update.Transaction = transaction;
            update.CommandText = "UPDATE dbo.DrawingRevisions SET Status=@ToStatus, IsCurrent=CASE WHEN @ToStatus='GFC' THEN IsCurrent ELSE 0 END WHERE RevisionId=@RevisionId;";
            update.Parameters.AddWithValue("@ToStatus", to);
            update.Parameters.AddWithValue("@RevisionId", revisionId);
            await update.ExecuteNonQueryAsync();

            await using var eventCommand = connection.CreateCommand();
            eventCommand.Transaction = transaction;
            eventCommand.CommandText = "INSERT dbo.RevisionWorkflowEvents(ProjectId,DrawingId,RevisionId,FromStatus,ToStatus,Action,Comments,ActorUserId) VALUES(@ProjectId,@DrawingId,@RevisionId,@FromStatus,@ToStatus,@Action,NULL,'10000000-0000-0000-0000-000000000001',SYSUTCDATETIME());";
            eventCommand.Parameters.AddWithValue("@ProjectId", projectId);
            eventCommand.Parameters.AddWithValue("@DrawingId", drawingId);
            eventCommand.Parameters.AddWithValue("@RevisionId", revisionId);
            eventCommand.Parameters.AddWithValue("@FromStatus", (object?)current ?? DBNull.Value);
            eventCommand.Parameters.AddWithValue("@ToStatus", to);
            eventCommand.Parameters.AddWithValue("@Action", action);
            await eventCommand.ExecuteNonQueryAsync();

            await transaction.CommitAsync();
            return await ApiHelpers.Json(request, HttpStatusCode.OK, new { revisionId, status = to, isCurrent = false });
        }
        catch (InvalidOperationException exception)
        {
            await transaction.RollbackAsync();
            return exception.Message == "INVALID_REVISION_TRANSITION"
                ? await ApiHelpers.Problem(request, HttpStatusCode.Conflict, exception.Message, "Revision transition is not allowed.")
                : await ApiHelpers.Problem(request, HttpStatusCode.NotFound, exception.Message, "Revision not found.");
        }
    }
}
