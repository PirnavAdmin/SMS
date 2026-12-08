using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace SMS.Api.Services.Health
{
    public interface IMedicalFileStorage
    {
        Task<string> SaveAsync(Stream content, string extension, string contentType, CancellationToken ct = default);
        Task<Stream?> OpenReadAsync(string storedFileName, CancellationToken ct = default);
        Task<bool> ExistsAsync(string storedFileName, CancellationToken ct = default);
    }
}
