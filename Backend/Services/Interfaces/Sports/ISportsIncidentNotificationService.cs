using System.Threading.Tasks;
using SMS.Api.Dtos.Sports;
using SMS.Api.Models.Sports;

namespace SMS.Api.Services.Interfaces.Sports
{
    public interface ISportsIncidentNotificationService
    {
        Task<SportsIncidentNotificationResultDto> NotifyParentAsync(
            SportsIncident incident,
            int? callerUserId,
            string? callerName,
            string? callerRole,
            string? callerEmail);
    }
}
