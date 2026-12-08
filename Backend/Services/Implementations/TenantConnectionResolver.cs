using System;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Configuration;
using MySqlConnector;
using SMS.Api.Models;
using SMS.Api.Services.Interfaces;

namespace SMS.Api.Services.Implementations
{
    public class TenantConnectionResolver : ITenantConnectionResolver
    {
        private readonly IConfiguration _configuration;
        private static readonly Regex SafeDbRegex = new(@"^[a-z][a-z0-9_]{2,63}$", RegexOptions.Compiled);

        public TenantConnectionResolver(IConfiguration configuration)
        {
            _configuration = configuration;
        }

        public string NormalizeApplicationType(string? applicationType)
        {
            var raw = (applicationType ?? "SMS").Trim().ToLowerInvariant();
            if (raw.Contains("btech") || raw.Contains("b.tech") || raw.Contains("engineering"))
                return "BTech";
            if (raw.Contains("inter") || raw.Contains("junior"))
                return "Intermediate";
            return "SMS";
        }

        public string BuildSafeDatabaseName(string applicationType, string schoolCode, string? schoolName = null)
        {
            var appType = NormalizeApplicationType(applicationType);
            var prefix = appType switch
            {
                "BTech" => "btech",
                "Intermediate" => "inter",
                _ => "sms"
            };

            var source = !string.IsNullOrWhiteSpace(schoolCode) ? schoolCode : (schoolName ?? "tenant");
            var slug = Regex.Replace(source.Trim().ToLowerInvariant(), @"[^a-z0-9]+", "_").Trim('_');
            if (string.IsNullOrWhiteSpace(slug))
            {
                slug = "tenant";
            }

            var candidate = $"{prefix}_{slug}";
            if (candidate.Length > 56)
            {
                candidate = candidate.Substring(0, 56).TrimEnd('_');
            }

            if (!SafeDbRegex.IsMatch(candidate))
            {
                candidate = $"{prefix}_inst_{Guid.NewGuid().ToString("N").Substring(0, 8)}";
            }

            return candidate;
        }

        public string ResolveRuntimeConnectionString(AppTenantInfo? tenant)
        {
            var defaultConn = GetMasterConnectionString();
            if (tenant == null || string.IsNullOrWhiteSpace(tenant.DatabaseName))
            {
                return defaultConn;
            }

            // Only route to dedicated tenant database when provisioning has completed and tenant is active
            if (!tenant.IsActive || !string.Equals(tenant.ProvisioningStatus, "Completed", StringComparison.OrdinalIgnoreCase))
            {
                return defaultConn;
            }

            return BuildTenantDatabaseConnectionString(tenant.DatabaseName, tenant.ConnectionConfigRef);
        }

        public string BuildTenantDatabaseConnectionString(string databaseName, string? configRef = null)
        {
            if (string.IsNullOrWhiteSpace(databaseName) || !SafeDbRegex.IsMatch(databaseName))
            {
                throw new InvalidOperationException("Invalid tenant database identifier.");
            }

            var baseConn = GetTemplateConnectionString(configRef);
            var builder = new MySqlConnectionStringBuilder(baseConn)
            {
                Database = databaseName
            };
            return builder.ConnectionString;
        }

        public string BuildProvisioningAdminConnectionString(string? configRef = null)
        {
            var envProvisioning = Environment.GetEnvironmentVariable("MYSQL_PROVISIONING_CONN");
            var configuredProvisioning = _configuration.GetConnectionString("ProvisioningConnection");
            var baseConn = !string.IsNullOrWhiteSpace(envProvisioning)
                ? envProvisioning
                : (!string.IsNullOrWhiteSpace(configuredProvisioning) ? configuredProvisioning : GetTemplateConnectionString(configRef));

            var builder = new MySqlConnectionStringBuilder(baseConn)
            {
                Database = string.Empty
            };
            return builder.ConnectionString;
        }

        private string GetMasterConnectionString()
        {
            return _configuration.GetConnectionString("DefaultConnection")
                ?? throw new InvalidOperationException("Connection string 'DefaultConnection' not found.");
        }

        private string GetTemplateConnectionString(string? configRef)
        {
            var envTenantTemplate = Environment.GetEnvironmentVariable("MYSQL_TENANT_TEMPLATE_CONN");
            if (!string.IsNullOrWhiteSpace(envTenantTemplate))
            {
                return envTenantTemplate;
            }

            if (!string.IsNullOrWhiteSpace(configRef))
            {
                var named = _configuration.GetConnectionString(configRef);
                if (!string.IsNullOrWhiteSpace(named))
                {
                    return named;
                }
            }

            return GetMasterConnectionString();
        }
    }
}
