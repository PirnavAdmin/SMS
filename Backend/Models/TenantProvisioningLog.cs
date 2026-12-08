using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace SMS.Api.Models
{
    [Table("tenant_provisioning_logs")]
    public class TenantProvisioningLog
    {
        [Key]
        public int Id { get; set; }

        [Required]
        [MaxLength(64)]
        public string TenantId { get; set; } = string.Empty;

        public int? SchoolId { get; set; }

        [Required]
        [MaxLength(64)]
        public string Stage { get; set; } = string.Empty;

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = string.Empty;

        [MaxLength(1000)]
        public string Message { get; set; } = string.Empty;

        public int? TriggeredByUserId { get; set; }

        [MaxLength(150)]
        public string? TriggeredByName { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }
}
