namespace SMS.Api.Models;

using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Finbuckle.MultiTenant.EntityFrameworkCore;

[MultiTenant]
[Table("notification_read_states")]
public class NotificationReadState
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Required]
    [MaxLength(255)]
    [Column("user_key")]
    public string UserKey { get; set; } = string.Empty;

    [Required]
    [MaxLength(100)]
    [Column("notification_id")]
    public string NotificationId { get; set; } = string.Empty;

    [Column("read_at")]
    public DateTime ReadAt { get; set; } = DateTime.UtcNow;
}
