using System.Net;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace DrawApi;

public sealed class CorsFunctions
{
    [Function("CorsPreflight")]
    public HttpResponseData Options(
        [HttpTrigger(AuthorizationLevel.Anonymous, "options", Route = "{*path}")] HttpRequestData request)
    {
        var response = request.CreateResponse(HttpStatusCode.NoContent);
        response.Headers.Add("Access-Control-Allow-Origin", "*");
        response.Headers.Add("Access-Control-Allow-Headers", "content-type, authorization");
        response.Headers.Add("Access-Control-Allow-Methods", "GET, QUERY, POST, PUT, PATCH, DELETE, OPTIONS");
        response.Headers.Add("Access-Control-Max-Age", "86400");
        return response;
    }
}
