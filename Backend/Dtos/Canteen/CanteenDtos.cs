using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;

namespace SMS.Api.Dtos.Canteen
{
    public class CreateCanteenOutletRequest
    {
        [MaxLength(30)]
        public string? Code { get; set; }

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

        public string? Status { get; set; }
        public bool? IsOrderAcceptanceEnabled { get; set; }
        public List<string>? WorkingDays { get; set; }
        public List<string>? AssignedStaff { get; set; }
        public string? BranchName { get; set; }
    }

    public class UpdateOutletStatusRequest
    {
        public string? Status { get; set; }
        public bool? IsOrderAcceptanceEnabled { get; set; }
    }

    public class CreateCanteenCategoryRequest
    {
        [Required]
        [MaxLength(120)]
        public string Name { get; set; } = string.Empty;
        public string? Description { get; set; }
        public int? DisplayOrder { get; set; }
        public string? Status { get; set; }
        public string? BranchName { get; set; }
    }

    public class CreateCanteenMenuItemRequest
    {
        public int OutletId { get; set; }
        public int CategoryId { get; set; }
        [MaxLength(40)]
        public string? Code { get; set; }
        [Required]
        [MaxLength(150)]
        public string Name { get; set; } = string.Empty;
        public string? Description { get; set; }
        [Required]
        public string FoodType { get; set; } = string.Empty;
        public decimal Price { get; set; }
        public int DailyCapacity { get; set; }
        public int? RemainingCapacity { get; set; }
        public string? Availability { get; set; }
        public string? Status { get; set; }
        public string? PublicationStatus { get; set; }
        public string? ServingSize { get; set; }
        public string? Calories { get; set; }
        public string? ImageUrl { get; set; }
        public List<string>? Allergens { get; set; }
        public List<string>? WorkingDays { get; set; }
        public string? StartTime { get; set; }
        public string? EndTime { get; set; }
        public string? BranchName { get; set; }
    }

    public class CreateCanteenOrderRequest
    {
        public int OutletId { get; set; }
        [Required]
        public string OrderType { get; set; } = string.Empty;
        [Required]
        [MaxLength(120)]
        public string CustomerName { get; set; } = string.Empty;
        [Required]
        public string CustomerRole { get; set; } = string.Empty;
        public int? StudentId { get; set; }
        public int? StaffId { get; set; }
        public string? ReferenceNo { get; set; }
        public string? Department { get; set; }
        public string? CustomerPhone { get; set; }
        public string? CustomerEmail { get; set; }
        [Required]
        public string PaymentMethod { get; set; } = string.Empty;
        public string? PaymentStatus { get; set; }
        public string? Status { get; set; }
        public string? Notes { get; set; }
        public decimal? PackagingFee { get; set; }
        public List<CreateCanteenOrderItemDto> Items { get; set; } = new();
        public string? BranchName { get; set; }
    }

    public class CreateCanteenOrderItemDto
    {
        public int MenuItemId { get; set; }
        public string? ItemName { get; set; }
        public string? VariantName { get; set; }
        public decimal? UnitPrice { get; set; }
        public int Quantity { get; set; }
    }

    public class UpdateCanteenOrderStatusRequest
    {
        [Required]
        public string Status { get; set; } = string.Empty;
        public string? Note { get; set; }
        public string? Reason { get; set; }
        public string? Operator { get; set; }
    }

    public class CreateCanteenInventoryItemRequest
    {
        public int? OutletId { get; set; }
        public string? StoreType { get; set; }
        public string? ItemCode { get; set; }
        [Required]
        [MaxLength(120)]
        public string IngredientName { get; set; } = string.Empty;
        [Required]
        public string Category { get; set; } = string.Empty;
        public decimal AvailableQuantity { get; set; }
        [Required]
        public string Unit { get; set; } = string.Empty;
        public decimal ReorderLevel { get; set; }
        public decimal CostPerUnit { get; set; }
        public string? BatchNumber { get; set; }
        public DateTime? ExpiryDate { get; set; }
        public string? SupplierName { get; set; }
        public string? BranchName { get; set; }
    }

    public class RecordCanteenStockMovementRequest
    {
        [Required]
        public int IngredientId { get; set; }
        [Required]
        public string MovementType { get; set; } = string.Empty;
        public decimal Quantity { get; set; }
        public string? BatchNumber { get; set; }
        public DateTime? ExpiryDate { get; set; }
        public string? Reference { get; set; }
        [Required]
        public string Reason { get; set; } = string.Empty;
        public string? PerformedBy { get; set; }
    }

    public class CreateCanteenStockRequestDto
    {
        public int OutletId { get; set; }
        public int? ItemId { get; set; }
        public string? ItemCode { get; set; }
        [Required]
        [MaxLength(120)]
        public string ItemName { get; set; } = string.Empty;
        public string? Category { get; set; }
        public decimal RequestedQuantity { get; set; }
        [Required]
        public string Unit { get; set; } = string.Empty;
        [Required]
        public string Urgency { get; set; } = string.Empty;
        public string? Notes { get; set; }
        public DateTime? RequiredByDate { get; set; }
        public string? BranchName { get; set; }
    }

    public class DispatchCanteenStockRequestDto
    {
        public decimal? IssuedQuantity { get; set; }
        public string? AdminNotes { get; set; }
    }

    public class ReceiveCanteenStockRequestDto
    {
        public decimal? ReceivedQuantity { get; set; }
        public string? Remarks { get; set; }
    }

    public class RejectCanteenStockRequestDto
    {
        [Required]
        public string Reason { get; set; } = string.Empty;
    }

    public class CreateCanteenFeedbackRequest
    {
        public int? OutletId { get; set; }
        public string? OrderCode { get; set; }
        [Required]
        public string CustomerName { get; set; } = string.Empty;
        public string? CustomerRole { get; set; }
        public int Rating { get; set; }
        public string? Category { get; set; }
        [Required]
        public string Subject { get; set; } = string.Empty;
        [Required]
        public string Message { get; set; } = string.Empty;
        public string? BranchName { get; set; }
    }

    public class ResolveCanteenFeedbackRequest
    {
        public string? Status { get; set; }
        [Required]
        public string ResolutionNote { get; set; } = string.Empty;
    }

    public class UpdateCanteenSettingsRequest
    {
        public int? OutletId { get; set; }
        public decimal GstPercentage { get; set; }
        public decimal PackagingFee { get; set; }
        public int AutoExpireUnpaidMinutes { get; set; }
        public int PickupHoldMinutes { get; set; }
        public string? CancellationPolicy { get; set; }
        public string? UpiVpa { get; set; }
        public string? MerchantName { get; set; }
        public bool AllowUpi { get; set; }
        public bool AllowCards { get; set; }
        public bool AllowWallet { get; set; }
        public bool AllowCash { get; set; }
        public string? BranchName { get; set; }
    }
}
