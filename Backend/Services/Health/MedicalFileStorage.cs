using System;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;

namespace SMS.Api.Services.Health
{
    public static class MedicalFileValidator
    {
        public static readonly string[] AllowedExtensions = { ".pdf", ".png", ".jpg", ".jpeg", ".webp" };

        public static (bool IsValid, string? CanonicalContentType, string? ErrorMessage) ValidateSignature(
            byte[] headerBytes,
            int bytesRead,
            string extension,
            long fileSizeBytes,
            long maxFileSizeBytes)
        {
            if (fileSizeBytes <= 0)
                return (false, null, "File is empty.");
            if (fileSizeBytes > maxFileSizeBytes)
                return (false, null, $"File exceeds maximum allowed size of {maxFileSizeBytes / (1024 * 1024)} MB.");

            var ext = (extension ?? string.Empty).ToLowerInvariant();
            if (!AllowedExtensions.Contains(ext))
                return (false, null, "Only PDF, PNG, JPG, JPEG, or WEBP files are supported.");

            if (ext == ".pdf")
            {
                // %PDF-
                if (bytesRead >= 5 &&
                    headerBytes[0] == 0x25 && headerBytes[1] == 0x50 &&
                    headerBytes[2] == 0x44 && headerBytes[3] == 0x46 && headerBytes[4] == 0x2D)
                    return (true, "application/pdf", null);
                return (false, null, "File content does not match a valid PDF signature.");
            }

            if (ext == ".png")
            {
                // 89 50 4E 47 0D 0A 1A 0A
                if (bytesRead >= 8 &&
                    headerBytes[0] == 0x89 && headerBytes[1] == 0x50 && headerBytes[2] == 0x4E && headerBytes[3] == 0x47 &&
                    headerBytes[4] == 0x0D && headerBytes[5] == 0x0A && headerBytes[6] == 0x1A && headerBytes[7] == 0x0A)
                    return (true, "image/png", null);
                return (false, null, "File content does not match a valid PNG signature.");
            }

            if (ext == ".jpg" || ext == ".jpeg")
            {
                // FF D8 FF
                if (bytesRead >= 3 && headerBytes[0] == 0xFF && headerBytes[1] == 0xD8 && headerBytes[2] == 0xFF)
                    return (true, "image/jpeg", null);
                return (false, null, "File content does not match a valid JPEG signature.");
            }

            if (ext == ".webp")
            {
                // RIFF....WEBP
                if (bytesRead >= 12 &&
                    headerBytes[0] == 0x52 && headerBytes[1] == 0x49 && headerBytes[2] == 0x46 && headerBytes[3] == 0x46 &&
                    headerBytes[8] == 0x57 && headerBytes[9] == 0x45 && headerBytes[10] == 0x42 && headerBytes[11] == 0x50)
                    return (true, "image/webp", null);
                return (false, null, "File content does not match a valid WEBP signature.");
            }

            return (false, null, "Unsupported file signature.");
        }
    }

    public class LocalMedicalFileStorage : IMedicalFileStorage
    {
        private readonly string _rootDir;

        public LocalMedicalFileStorage(IWebHostEnvironment env)
        {
            _rootDir = Path.Combine(env.ContentRootPath, "PrivateMedicalFiles");
        }

        public async Task<string> SaveAsync(Stream content, string extension, string contentType, CancellationToken ct = default)
        {
            Directory.CreateDirectory(_rootDir);
            var cleanExt = Path.GetExtension(extension ?? string.Empty).ToLowerInvariant();
            var safeName = $"{Guid.NewGuid():N}{cleanExt}";
            var fullPath = Path.Combine(_rootDir, safeName);

            await using var fs = new FileStream(fullPath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 65536, useAsync: true);
            await content.CopyToAsync(fs, ct);
            return safeName;
        }

        public Task<Stream?> OpenReadAsync(string storedFileName, CancellationToken ct = default)
        {
            var safeName = Path.GetFileName(storedFileName);
            if (string.IsNullOrWhiteSpace(safeName))
                return Task.FromResult<Stream?>(null);

            var fullPath = Path.Combine(_rootDir, safeName);
            if (!File.Exists(fullPath))
                return Task.FromResult<Stream?>(null);

            Stream stream = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.Read, 65536, useAsync: true);
            return Task.FromResult<Stream?>(stream);
        }

        public Task<bool> ExistsAsync(string storedFileName, CancellationToken ct = default)
        {
            var safeName = Path.GetFileName(storedFileName);
            if (string.IsNullOrWhiteSpace(safeName))
                return Task.FromResult(false);
            return Task.FromResult(File.Exists(Path.Combine(_rootDir, safeName)));
        }
    }

    /// <summary>
    /// S3-backed private medical file storage using AWS Signature V4 + SSE-KMS.
    /// Activated via configuration HealthStorage:Provider = "S3".
    /// </summary>
    public class S3MedicalFileStorage : IMedicalFileStorage
    {
        private readonly IConfiguration _config;
        private readonly HttpClient _httpClient;

        public S3MedicalFileStorage(IConfiguration config, IHttpClientFactory httpClientFactory)
        {
            _config = config;
            _httpClient = httpClientFactory.CreateClient("HealthS3");
        }

        public async Task<string> SaveAsync(Stream content, string extension, string contentType, CancellationToken ct = default)
        {
            var cleanExt = Path.GetExtension(extension ?? string.Empty).ToLowerInvariant();
            var safeName = $"{Guid.NewGuid():N}{cleanExt}";
            var (bucket, region, prefix, kmsKeyId, accessKey, secretKey) = ReadSettings();

            using var ms = new MemoryStream();
            await content.CopyToAsync(ms, ct);
            var payload = ms.ToArray();

            var key = string.IsNullOrWhiteSpace(prefix) ? safeName : $"{prefix.TrimEnd('/')}/{safeName}";
            var endpoint = $"https://{bucket}.s3.{region}.amazonaws.com/{key}";
            using var req = new HttpRequestMessage(HttpMethod.Put, endpoint)
            {
                Content = new ByteArrayContent(payload)
            };
            req.Content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue(contentType);
            req.Headers.Add("x-amz-server-side-encryption", "aws:kms");
            if (!string.IsNullOrWhiteSpace(kmsKeyId))
            {
                req.Headers.Add("x-amz-server-side-encryption-aws-kms-key-id", kmsKeyId);
            }

            SignRequest(req, payload, region, accessKey, secretKey);
            using var res = await _httpClient.SendAsync(req, ct);
            res.EnsureSuccessStatusCode();
            return safeName;
        }

        public async Task<Stream?> OpenReadAsync(string storedFileName, CancellationToken ct = default)
        {
            var safeName = Path.GetFileName(storedFileName);
            if (string.IsNullOrWhiteSpace(safeName)) return null;

            var (bucket, region, prefix, _, accessKey, secretKey) = ReadSettings();
            var key = string.IsNullOrWhiteSpace(prefix) ? safeName : $"{prefix.TrimEnd('/')}/{safeName}";
            var endpoint = $"https://{bucket}.s3.{region}.amazonaws.com/{key}";

            using var req = new HttpRequestMessage(HttpMethod.Get, endpoint);
            SignRequest(req, Array.Empty<byte>(), region, accessKey, secretKey);
            var res = await _httpClient.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
            if (res.StatusCode == System.Net.HttpStatusCode.NotFound)
            {
                res.Dispose();
                return null;
            }
            res.EnsureSuccessStatusCode();
            return await res.Content.ReadAsStreamAsync(ct);
        }

        public async Task<bool> ExistsAsync(string storedFileName, CancellationToken ct = default)
        {
            var safeName = Path.GetFileName(storedFileName);
            if (string.IsNullOrWhiteSpace(safeName)) return false;

            var (bucket, region, prefix, _, accessKey, secretKey) = ReadSettings();
            var key = string.IsNullOrWhiteSpace(prefix) ? safeName : $"{prefix.TrimEnd('/')}/{safeName}";
            var endpoint = $"https://{bucket}.s3.{region}.amazonaws.com/{key}";

            using var req = new HttpRequestMessage(HttpMethod.Head, endpoint);
            SignRequest(req, Array.Empty<byte>(), region, accessKey, secretKey);
            using var res = await _httpClient.SendAsync(req, ct);
            return res.IsSuccessStatusCode;
        }

        private (string Bucket, string Region, string Prefix, string? KmsKeyId, string AccessKey, string SecretKey) ReadSettings()
        {
            var bucket = _config["HealthStorage:S3:Bucket"]
                ?? throw new InvalidOperationException("HealthStorage:S3:Bucket is required for S3 storage.");
            var region = _config["HealthStorage:S3:Region"] ?? "ap-south-1";
            var prefix = _config["HealthStorage:S3:Prefix"] ?? "medical-files";
            var kmsKeyId = _config["HealthStorage:S3:KmsKeyId"];
            var accessKey = Environment.GetEnvironmentVariable("HEALTH_S3_ACCESS_KEY")
                ?? _config["HealthStorage:S3:AccessKey"]
                ?? throw new InvalidOperationException("S3 AccessKey not configured.");
            var secretKey = Environment.GetEnvironmentVariable("HEALTH_S3_SECRET_KEY")
                ?? _config["HealthStorage:S3:SecretKey"]
                ?? throw new InvalidOperationException("S3 SecretKey not configured.");
            return (bucket, region, prefix, kmsKeyId, accessKey, secretKey);
        }

        private static void SignRequest(HttpRequestMessage req, byte[] payload, string region, string accessKey, string secretKey)
        {
            var now = DateTime.UtcNow;
            var amzDate = now.ToString("yyyyMMddTHHmmssZ");
            var dateStamp = now.ToString("yyyyMMdd");
            var payloadHash = ToHex(SHA256.HashData(payload));

            req.Headers.Host = req.RequestUri!.Host;
            req.Headers.Add("x-amz-date", amzDate);
            req.Headers.Add("x-amz-content-sha256", payloadHash);

            var canonicalHeaders = $"host:{req.RequestUri.Host}\nx-amz-content-sha256:{payloadHash}\nx-amz-date:{amzDate}\n";
            const string signedHeaders = "host;x-amz-content-sha256;x-amz-date";
            var canonicalRequest = $"{req.Method.Method}\n{req.RequestUri.AbsolutePath}\n\n{canonicalHeaders}\n{signedHeaders}\n{payloadHash}";
            var credentialScope = $"{dateStamp}/{region}/s3/aws4_request";
            var stringToSign = $"AWS4-HMAC-SHA256\n{amzDate}\n{credentialScope}\n{ToHex(SHA256.HashData(Encoding.UTF8.GetBytes(canonicalRequest)))}";

            var kDate = HmacSha256(Encoding.UTF8.GetBytes("AWS4" + secretKey), dateStamp);
            var kRegion = HmacSha256(kDate, region);
            var kService = HmacSha256(kRegion, "s3");
            var kSigning = HmacSha256(kService, "aws4_request");
            var signature = ToHex(HmacSha256(kSigning, stringToSign));

            req.Headers.TryAddWithoutValidation("Authorization",
                $"AWS4-HMAC-SHA256 Credential={accessKey}/{credentialScope}, SignedHeaders={signedHeaders}, Signature={signature}");
        }

        private static byte[] HmacSha256(byte[] key, string data)
        {
            using var hmac = new HMACSHA256(key);
            return hmac.ComputeHash(Encoding.UTF8.GetBytes(data));
        }

        private static string ToHex(byte[] bytes) => BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant();
    }
}
