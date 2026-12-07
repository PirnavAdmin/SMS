using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Finbuckle.MultiTenant;

namespace SMS.Api.Models.Canteen
{
    [MultiTenant]
    [Table("canteen_outlets")]
    public class CanteenOutlet
    {
        [Key]
        public int OutletId { get; set; }

        [Required]
        [MaxLength(30)]
        public string Code { get; set; } = string.Empty;

        [Required]
        [MaxLength(120)]
        public string Name { get; set; } = string.Empty;

        [MaxLength(200)]
        public string? Location { get; set; }

        [Required]
        [MaxLength(15)]
        public string OpenTime { get; set; } = string.Empty;

        [Required]
        [MaxLength(15)]
        public string CloseTime { get; set; } = string.Empty;

        [MaxLength(60)]
        public string? FssaiLicenseNo { get; set; }

        public DateTime? FssaiValidTill { get; set; }

        [MaxLength(30)]
        public string? ContactNumber { get; set; }

        [Required]
        [MaxLength(20)]
        public string Status { get; set; } = string.Empty;

        public bool IsOrderAcceptanceEnabled { get; set; }

        public string? WorkingDaysJson { get; set; }
        public string? AssignedStaffJson { get; set; }

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        [MaxLength(120)]
        public string? CreatedBy { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        [MaxLength(120)]
        public string? UpdatedBy { get; set; }
        public DateTime? UpdatedAt { get; set; }

        public ICollection<CanteenMenuItem> MenuItems { get; set; } = new List<CanteenMenuItem>();
        public ICollection<CanteenOrder> Orders { get; set; } = new List<CanteenOrder>();
        public ICollection<CanteenInventoryItem> InventoryItems { get; set; } = new List<CanteenInventoryItem>();
    }

    [MultiTenant]
    [Table("canteen_categories")]
    public class CanteenCategory
    {
        [Key]
        public int CategoryId { get; set; }

        [Required]
        [MaxLength(120)]
        public string Name { get; set; } = string.Empty;

        public string? Description { get; set; }

        public int DisplayOrder { get; set; }

        [Required]
        [MaxLength(20)]
        public string Status { get; set; } = string.Empty;

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        [MaxLength(120)]
        public string? CreatedBy { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? UpdatedAt { get; set; }

        public ICollection<CanteenMenuItem> MenuItems { get; set; } = new List<CanteenMenuItem>();
    }

    [MultiTenant]
    [Table("canteen_menu_items")]
    public class CanteenMenuItem
    {
        [Key]
        public int MenuItemId { get; set; }

        public int OutletId { get; set; }
        public CanteenOutlet? Outlet { get; set; }

        public int CategoryId { get; set; }
        public CanteenCategory? Category { get; set; }

        [Required]
        [MaxLength(40)]
        public string Code { get; set; } = string.Empty;

        [Required]
        [MaxLength(150)]
        public string Name { get; set; } = string.Empty;

        public string? Description { get; set; }

        [Required]
        [MaxLength(20)]
        public string FoodType { get; set; } = string.Empty;

        public decimal Price { get; set; }

        public int DailyCapacity { get; set; }
        public int RemainingCapacity { get; set; }
        public DateTime? LastResetDate { get; set; }

        [Required]
        [MaxLength(25)]
        public string Availability { get; set; } = string.Empty;

        [Required]
        [MaxLength(20)]
        public string Status { get; set; } = string.Empty;

        [Required]
        [MaxLength(25)]
        public string PublicationStatus { get; set; } = string.Empty;

        [MaxLength(60)]
        public string? ServingSize { get; set; }

        [MaxLength(60)]
        public string? Calories { get; set; }

        public string? ImageUrl { get; set; }
        public string? AllergensJson { get; set; }
        public string? WorkingDaysJson { get; set; }

        [MaxLength(15)]
        public string? StartTime { get; set; }

        [MaxLength(15)]
        public string? EndTime { get; set; }

        public int HistoricalOrderCount { get; set; }

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        [MaxLength(120)]
        public string? CreatedBy { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? UpdatedAt { get; set; }
    }

    [MultiTenant]
    [Table("canteen_orders")]
    public class CanteenOrder
    {
        [Key]
        public int OrderId { get; set; }

        [Required]
        [MaxLength(50)]
        public string OrderCode { get; set; } = string.Empty;

        [Required]
        [MaxLength(20)]
        public string Token { get; set; } = string.Empty;

        public int OutletId { get; set; }
        public CanteenOutlet? Outlet { get; set; }

        [Required]
        [MaxLength(30)]
        public string OrderType { get; set; } = string.Empty;

        [Required]
        [MaxLength(120)]
        public string CustomerName { get; set; } = string.Empty;

        [Required]
        [MaxLength(40)]
        public string CustomerRole { get; set; } = string.Empty;

        public int? StudentId { get; set; }
        public int? StaffId { get; set; }

        [MaxLength(50)]
        public string? ReferenceNo { get; set; }

        [MaxLength(100)]
        public string? Department { get; set; }

        [MaxLength(30)]
        public string? CustomerPhone { get; set; }

        [MaxLength(120)]
        public string? CustomerEmail { get; set; }

        public decimal Subtotal { get; set; }
        public decimal TaxAmount { get; set; }
        public decimal PackagingFee { get; set; }
        public decimal TotalAmount { get; set; }

        [Required]
        [MaxLength(30)]
        public string PaymentMethod { get; set; } = string.Empty;

        [Required]
        [MaxLength(20)]
        public string PaymentStatus { get; set; } = string.Empty;

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = string.Empty;

        public string? CancellationReason { get; set; }
        public string? Notes { get; set; }

        public DateTime? PrepStartedAt { get; set; }
        public DateTime? PrepCompletedAt { get; set; }
        public int? PrepDurationSeconds { get; set; }

        public DateTime? VerifiedAt { get; set; }
        [MaxLength(120)]
        public string? VerifiedBy { get; set; }

        public DateTime OrderDate { get; set; } = DateTime.UtcNow;

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        [MaxLength(120)]
        public string? CreatedBy { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? UpdatedAt { get; set; }

        public ICollection<CanteenOrderItem> Items { get; set; } = new List<CanteenOrderItem>();
        public ICollection<CanteenOrderTimeline> Timeline { get; set; } = new List<CanteenOrderTimeline>();
    }

    [MultiTenant]
    [Table("canteen_order_items")]
    public class CanteenOrderItem
    {
        [Key]
        public int OrderItemId { get; set; }

        public int OrderId { get; set; }
        public CanteenOrder? Order { get; set; }

        public int MenuItemId { get; set; }

        [Required]
        [MaxLength(150)]
        public string ItemName { get; set; } = string.Empty;

        public int? CategoryId { get; set; }

        [MaxLength(100)]
        public string? CategoryName { get; set; }

        [MaxLength(100)]
        public string? VariantName { get; set; }

        public decimal UnitPrice { get; set; }
        public int Quantity { get; set; }
        public decimal TotalPrice { get; set; }
    }

    [MultiTenant]
    [Table("canteen_order_timelines")]
    public class CanteenOrderTimeline
    {
        [Key]
        public int TimelineId { get; set; }

        public int OrderId { get; set; }
        public CanteenOrder? Order { get; set; }

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = string.Empty;

        [MaxLength(500)]
        public string? Note { get; set; }

        [MaxLength(120)]
        public string? OperatorName { get; set; }

        public DateTime Timestamp { get; set; } = DateTime.UtcNow;
    }

    [MultiTenant]
    [Table("canteen_inventory_items")]
    public class CanteenInventoryItem
    {
        [Key]
        public int ItemId { get; set; }

        public int? OutletId { get; set; }
        public CanteenOutlet? Outlet { get; set; }

        [Required]
        [MaxLength(20)]
        public string StoreType { get; set; } = string.Empty;

        [Required]
        [MaxLength(40)]
        public string ItemCode { get; set; } = string.Empty;

        [Required]
        [MaxLength(120)]
        public string IngredientName { get; set; } = string.Empty;

        [Required]
        [MaxLength(60)]
        public string Category { get; set; } = string.Empty;

        public decimal AvailableQuantity { get; set; }

        [Required]
        [MaxLength(25)]
        public string Unit { get; set; } = string.Empty;

        public decimal ReorderLevel { get; set; }
        public decimal CostPerUnit { get; set; }

        [MaxLength(60)]
        public string? BatchNumber { get; set; }

        public DateTime? ExpiryDate { get; set; }

        [MaxLength(120)]
        public string? SupplierName { get; set; }

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = string.Empty;

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? UpdatedAt { get; set; }

        public ICollection<CanteenStockMovement> Movements { get; set; } = new List<CanteenStockMovement>();
    }

    [MultiTenant]
    [Table("canteen_stock_movements")]
    public class CanteenStockMovement
    {
        [Key]
        public int MovementId { get; set; }

        public int ItemId { get; set; }
        public CanteenInventoryItem? Item { get; set; }

        public int? OutletId { get; set; }

        [Required]
        [MaxLength(30)]
        public string MovementType { get; set; } = string.Empty;

        public decimal Quantity { get; set; }
        public decimal BalanceAfter { get; set; }

        [MaxLength(60)]
        public string? BatchNumber { get; set; }

        public DateTime? ExpiryDate { get; set; }

        [MaxLength(60)]
        public string? Reference { get; set; }

        [Required]
        [MaxLength(500)]
        public string Reason { get; set; } = string.Empty;

        [Required]
        [MaxLength(120)]
        public string PerformedBy { get; set; } = string.Empty;

        public DateTime DateTime { get; set; } = DateTime.UtcNow;

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }
    }

    [MultiTenant]
    [Table("canteen_stock_requests")]
    public class CanteenStockRequest
    {
        [Key]
        public int RequestId { get; set; }

        [Required]
        [MaxLength(40)]
        public string RequestCode { get; set; } = string.Empty;

        public int OutletId { get; set; }
        public int? ItemId { get; set; }

        [MaxLength(50)]
        public string? ItemCode { get; set; }

        [Required]
        [MaxLength(120)]
        public string ItemName { get; set; } = string.Empty;

        [Required]
        [MaxLength(60)]
        public string Category { get; set; } = string.Empty;

        public decimal RequestedQuantity { get; set; }
        public decimal? IssuedQuantity { get; set; }

        [Required]
        [MaxLength(25)]
        public string Unit { get; set; } = string.Empty;

        [Required]
        [MaxLength(25)]
        public string Urgency { get; set; } = string.Empty;

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = string.Empty;

        public string? Notes { get; set; }
        public string? AdminNotes { get; set; }
        public string? RejectionReason { get; set; }
        public DateTime? RequiredByDate { get; set; }

        [Required]
        [MaxLength(120)]
        public string RequestedBy { get; set; } = string.Empty;

        [MaxLength(120)]
        public string? DispatchedBy { get; set; }

        [MaxLength(120)]
        public string? ReceivedBy { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? DispatchedAt { get; set; }
        public DateTime? ReceivedAt { get; set; }
        public DateTime? UpdatedAt { get; set; }

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
    }

    [MultiTenant]
    [Table("canteen_feedback")]
    public class CanteenFeedback
    {
        [Key]
        public int FeedbackId { get; set; }

        public int? OutletId { get; set; }

        [MaxLength(50)]
        public string? OrderCode { get; set; }

        [Required]
        [MaxLength(120)]
        public string CustomerName { get; set; } = string.Empty;

        [MaxLength(40)]
        public string CustomerRole { get; set; } = string.Empty;

        public int Rating { get; set; }

        [MaxLength(60)]
        public string Category { get; set; } = string.Empty;

        [Required]
        [MaxLength(180)]
        public string Subject { get; set; } = string.Empty;

        [Required]
        public string Message { get; set; } = string.Empty;

        [Required]
        [MaxLength(25)]
        public string Status { get; set; } = string.Empty;

        public string? ResolutionNote { get; set; }

        [MaxLength(120)]
        public string? ResolvedBy { get; set; }

        public DateTime? ResolvedAt { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
    }

    [MultiTenant]
    [Table("canteen_settings")]
    public class CanteenSetting
    {
        [Key]
        public int SettingId { get; set; }

        public int? OutletId { get; set; }
        public decimal GstPercentage { get; set; }
        public decimal PackagingFee { get; set; }
        public int AutoExpireUnpaidMinutes { get; set; }
        public int PickupHoldMinutes { get; set; }

        [MaxLength(50)]
        public string CancellationPolicy { get; set; } = string.Empty;

        [MaxLength(120)]
        public string? UpiVpa { get; set; }

        [MaxLength(150)]
        public string? MerchantName { get; set; }

        public bool AllowUpi { get; set; }
        public bool AllowCards { get; set; }
        public bool AllowWallet { get; set; }
        public bool AllowCash { get; set; }

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }
}
