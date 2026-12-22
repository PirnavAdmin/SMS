using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Security.Claims;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Authorization;
using SMS.Api.Data;
using SMS.Api.Dtos.Canteen;
using SMS.Api.Helpers;
using SMS.Api.Models.Canteen;

namespace SMS.Api.Controllers.Canteen
{
    [ApiController]
    [Route("api/canteen")]
    [Route("api/v1/canteen")]
    [Authorize]
    [Tags("Canteen Management")]
    public class CanteenController : ControllerBase
    {
        private readonly AppDbContext _context;

        public CanteenController(AppDbContext context)
        {
            _context = context;
        }

        // =========================================================
        // ROLE & CONTEXT HELPERS
        // =========================================================

        private string GetUserRole() =>
            User.FindFirst(ClaimTypes.Role)?.Value
            ?? User.FindFirst("role")?.Value
            ?? Request.Headers["X-User-Role"].FirstOrDefault()
            ?? string.Empty;

        private string GetUserName() =>
            User.FindFirst(ClaimTypes.Name)?.Value
            ?? User.FindFirst("name")?.Value
            ?? User.FindFirst(ClaimTypes.Email)?.Value
            ?? string.Empty;

        private string GetUserEmail() =>
            User.FindFirst(ClaimTypes.Email)?.Value
            ?? User.FindFirst("email")?.Value
            ?? string.Empty;

        private int? GetStaffIdClaim()
        {
            var raw = User.FindFirst("StaffId")?.Value;
            return int.TryParse(raw, out var id) && id > 0 ? id : null;
        }

        private static bool ContainsCanteenKeyword(string? value)
        {
            if (string.IsNullOrWhiteSpace(value)) return false;
            var lower = value.ToLowerInvariant();
            return lower.Contains("canteen")
                || lower.Contains("cafeteria")
                || lower.Contains("kitchen")
                || lower.Contains("mess supervisor")
                || lower.Contains("mess manager")
                || lower.Contains("chef")
                || lower.Contains("cook");
        }

        private bool IsAdminOrLeadershipRole()
        {
            var r = GetUserRole().ToLowerInvariant().Replace("_", " ").Trim();
            return r == "admin"
                || r == "school admin"
                || r == "principal"
                || r == "superadmin"
                || r == "super admin";
        }

        private async Task<bool> IsCanteenStaffAsync()
        {
            var r = GetUserRole();
            if (ContainsCanteenKeyword(r))
                return true;

            // Check linked Staff record in case an older token didn't re-normalize yet
            var staffId = GetStaffIdClaim();
            if (staffId.HasValue)
            {
                var st = await _context.Staff.AsNoTracking()
                    .FirstOrDefaultAsync(s => s.StaffId == staffId.Value);
                if (st != null && (ContainsCanteenKeyword(st.Designation) || ContainsCanteenKeyword(st.Department) || ContainsCanteenKeyword(st.SystemRole)))
                    return true;
            }

            var email = GetUserEmail().Trim().ToLowerInvariant();
            if (!string.IsNullOrEmpty(email))
            {
                var st = await _context.Staff.AsNoTracking()
                    .FirstOrDefaultAsync(s => s.Email != null && s.Email.ToLower() == email);
                if (st != null && (ContainsCanteenKeyword(st.Designation) || ContainsCanteenKeyword(st.Department) || ContainsCanteenKeyword(st.SystemRole)))
                    return true;
            }

            return false;
        }

        private async Task<bool> CanViewCanteenAsync() =>
            await IsCanteenStaffAsync() || IsAdminOrLeadershipRole();

        private async Task<ActionResult?> EnsureViewAccessAsync()
        {
            if (HttpContext?.GetEndpoint()?.Metadata.GetMetadata<RequirePermissionAttribute>() != null)
                return null;
            if (await CanViewCanteenAsync()) return null;
            return Forbid();
        }

        private async Task<ActionResult?> EnsureCanteenManageAccessAsync()
        {
            if (HttpContext?.GetEndpoint()?.Metadata.GetMetadata<RequirePermissionAttribute>() != null)
                return null;
            if (await IsCanteenStaffAsync()) return null;
            return StatusCode(403, new
            {
                success = false,
                message = "Admin has view-only access. Only Canteen Staff can perform this action."
            });
        }

        private string? ResolveBranchFilter(string? branch)
        {
            var candidate = !string.IsNullOrWhiteSpace(branch)
                ? branch.Trim()
                : Request.Headers["X-Branch-Id"].FirstOrDefault()?.Trim();
            if (string.IsNullOrWhiteSpace(candidate)
                || candidate.Equals("All", StringComparison.OrdinalIgnoreCase)
                || candidate.Equals("All Branches", StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }
            return candidate;
        }

        private async Task<(int? branchId, string? branchName)> ResolveBranchEntityAsync(string? branch)
        {
            var effective = ResolveBranchFilter(branch);
            if (string.IsNullOrWhiteSpace(effective))
                return (null, null);

            if (int.TryParse(effective, out var bid))
            {
                var byId = await _context.Branches.AsNoTracking().FirstOrDefaultAsync(b => b.BranchId == bid);
                if (byId != null) return (byId.BranchId, byId.BranchName);
            }

            var byName = await _context.Branches.AsNoTracking()
                .FirstOrDefaultAsync(b => b.BranchName.ToLower() == effective.ToLower());
            return byName != null ? (byName.BranchId, byName.BranchName) : (null, effective);
        }

        private static bool MatchesBranch(string? recordBranch, string? filterBranch)
        {
            if (string.IsNullOrWhiteSpace(filterBranch)) return true;
            if (string.IsNullOrWhiteSpace(recordBranch)) return true; // legacy shared record
            return string.Equals(recordBranch.Trim(), filterBranch.Trim(), StringComparison.OrdinalIgnoreCase);
        }

        private static string ComputeInventoryStatus(decimal available, decimal reorder)
        {
            if (available <= 0) return "Out of Stock";
            if (available <= reorder * 0.5m) return "Critical";
            if (available <= reorder) return "Low Stock";
            return "In Stock";
        }

        private static List<string> ParseStringList(string? json)
        {
            if (string.IsNullOrWhiteSpace(json)) return new List<string>();
            try
            {
                return JsonSerializer.Deserialize<List<string>>(json) ?? new List<string>();
            }
            catch
            {
                return new List<string>();
            }
        }

        private static readonly Dictionary<string, string[]> PermittedOrderTransitions = new(StringComparer.OrdinalIgnoreCase)
        {
            ["Placed"] = new[] { "Accepted", "Preparing", "Cancelled" },
            ["Accepted"] = new[] { "Preparing", "Cancelled" },
            ["Preparing"] = new[] { "Ready for Pickup", "Cancelled" },
            ["Ready for Pickup"] = new[] { "Collected", "Completed", "Cancelled" },
            ["Collected"] = Array.Empty<string>(),
            ["Completed"] = Array.Empty<string>(),
            ["Cancelled"] = new[] { "Refunded" },
            ["Refunded"] = Array.Empty<string>()
        };

        private static string NormalizeOrderStatus(string status)
        {
            var s = (status ?? string.Empty).Trim();
            if (s.Equals("Completed", StringComparison.OrdinalIgnoreCase)) return "Collected";
            if (s.Equals("Ready", StringComparison.OrdinalIgnoreCase) || s.Equals("Ready for Pickup", StringComparison.OrdinalIgnoreCase)) return "Ready for Pickup";
            if (s.Equals("Preparing", StringComparison.OrdinalIgnoreCase)) return "Preparing";
            if (s.Equals("Accepted", StringComparison.OrdinalIgnoreCase)) return "Accepted";
            if (s.Equals("Placed", StringComparison.OrdinalIgnoreCase)) return "Placed";
            if (s.Equals("Cancelled", StringComparison.OrdinalIgnoreCase)) return "Cancelled";
            if (s.Equals("Refunded", StringComparison.OrdinalIgnoreCase)) return "Refunded";
            return s;
        }

        private static string FormatDuration(int? totalSeconds)
        {
            if (!totalSeconds.HasValue || totalSeconds.Value <= 0) return "—";
            var mins = totalSeconds.Value / 60;
            var secs = totalSeconds.Value % 60;
            return $"{mins:D2}:{secs:D2}";
        }

        // =========================================================
        // 1. CAPABILITIES & LOOKUPS
        // =========================================================

        [HttpGet("capabilities")]
        public async Task<IActionResult> GetCapabilities()
        {
            var canView = await CanViewCanteenAsync();
            var canManage = await IsCanteenStaffAsync();
            return Ok(new
            {
                canView,
                canManage,
                isReadOnly = canView && !canManage,
                role = GetUserRole(),
                userName = GetUserName()
            });
        }

        [HttpGet("lookups")]
        public async Task<IActionResult> GetLookups([FromQuery] string? branch = null)
        {
            if (await EnsureViewAccessAsync() is { } deny) return deny;
            var branchFilter = ResolveBranchFilter(branch);

            var outlets = await _context.CanteenOutlets.AsNoTracking()
                .Where(o => !o.IsDeleted)
                .OrderBy(o => o.Name)
                .ToListAsync();

            var categories = await _context.CanteenCategories.AsNoTracking()
                .Where(c => !c.IsDeleted)
                .OrderBy(c => c.DisplayOrder)
                .ThenBy(c => c.Name)
                .ToListAsync();

            var students = await _context.Students.AsNoTracking()
                .Where(s => !s.IsDeleted && (s.Status == "Active" || s.Status == "Enrolled" || string.IsNullOrEmpty(s.Status)))
                .OrderBy(s => s.StudentName)
                .Select(s => new
                {
                    studentId = s.StudentId,
                    studentName = s.StudentName,
                    admissionNumber = s.AdmissionNumber,
                    rollNumber = s.RollNumber,
                    className = s.ClassGrade != null ? s.ClassGrade.ClassName : "",
                    sectionName = s.ClassSection != null ? s.ClassSection.SectionName : "",
                    phone = s.MobileNumber,
                    email = s.Email,
                    branchName = s.Branch != null ? s.Branch.BranchName : ""
                })
                .Take(500)
                .ToListAsync();

            var staffList = await _context.Staff.AsNoTracking()
                .Where(s => s.IsActive == true)
                .OrderBy(s => s.FirstName)
                .Select(s => new
                {
                    staffId = s.StaffId,
                    employeeId = s.EmployeeId,
                    fullName = ((s.FirstName ?? "") + " " + (s.LastName ?? "")).Trim(),
                    designation = s.Designation,
                    department = s.Department,
                    phone = s.Phone,
                    email = s.Email,
                    branchName = s.BranchName
                })
                .Take(300)
                .ToListAsync();

            var branches = await _context.Branches.AsNoTracking()
                .Where(b => b.Status == "Active" && !string.IsNullOrWhiteSpace(b.BranchName))
                .OrderBy(b => b.BranchName)
                .Select(b => b.BranchName.Trim())
                .Distinct()
                .ToListAsync();

            return Ok(new
            {
                outlets = outlets.Where(o => MatchesBranch(o.BranchName, branchFilter)).Select(MapOutlet),
                categories = categories.Where(c => MatchesBranch(c.BranchName, branchFilter)).Select(MapCategory),
                students = students.Where(s => MatchesBranch(s.branchName, branchFilter)),
                staff = staffList.Where(s => MatchesBranch(s.branchName, branchFilter)),
                branches,
                canManage = await IsCanteenStaffAsync()
            });
        }

        // =========================================================
        // 2. DASHBOARD SUMMARY
        // =========================================================

        [HttpGet("dashboard")]
        [RequirePermission("canteen.dashboard.canteen_dashboard.view")]
        public async Task<IActionResult> GetDashboard([FromQuery] int? outletId = null, [FromQuery] string? branch = null)
        {
            if (await EnsureViewAccessAsync() is { } deny) return deny;
            var branchFilter = ResolveBranchFilter(branch);
            var canManage = await IsCanteenStaffAsync();

            var todayUtc = DateTime.UtcNow.Date;
            var istNow = DateTime.UtcNow.AddHours(5.5);
            var istTodayDate = istNow.Date;

            var outlets = (await _context.CanteenOutlets.AsNoTracking()
                .Where(o => !o.IsDeleted)
                .ToListAsync())
                .Where(o => MatchesBranch(o.BranchName, branchFilter))
                .ToList();

            var menuItems = (await _context.CanteenMenuItems.AsNoTracking()
                .Where(m => !m.IsDeleted)
                .ToListAsync())
                .Where(m => MatchesBranch(m.BranchName, branchFilter) && (!outletId.HasValue || m.OutletId == outletId.Value))
                .ToList();

            var allOrders = (await _context.CanteenOrders.AsNoTracking()
                .Include(o => o.Items)
                .Include(o => o.Outlet)
                .Where(o => !o.IsDeleted)
                .OrderByDescending(o => o.OrderDate)
                .ToListAsync())
                .Where(o => MatchesBranch(o.BranchName, branchFilter) && (!outletId.HasValue || o.OutletId == outletId.Value))
                .ToList();

            var activeOrders = allOrders
                .Where(o => o.Status != "Collected" && o.Status != "Completed" && o.Status != "Cancelled" && o.Status != "Refunded")
                .ToList();

            var todayOrders = allOrders
                .Where(o => o.OrderDate.AddHours(5.5).Date == istTodayDate)
                .ToList();

            var collectedToday = todayOrders.Where(o => o.Status == "Collected" || o.Status == "Completed").ToList();
            var todayRevenue = todayOrders.Where(o => o.Status != "Cancelled" && o.Status != "Refunded").Sum(o => o.TotalAmount);
            var totalRevenue = allOrders.Where(o => o.Status != "Cancelled" && o.Status != "Refunded").Sum(o => o.TotalAmount);

            var invItems = (await _context.CanteenInventoryItems.AsNoTracking()
                .Where(i => !i.IsDeleted)
                .ToListAsync())
                .Where(i => MatchesBranch(i.BranchName, branchFilter) && (!outletId.HasValue || i.OutletId == outletId.Value))
                .ToList();

            var alerts = new List<object>();
            foreach (var item in invItems)
            {
                var daysToExpiry = item.ExpiryDate.HasValue
                    ? (int)Math.Floor((item.ExpiryDate.Value.Date - todayUtc).TotalDays)
                    : (int?)null;

                if (item.AvailableQuantity <= 0)
                {
                    alerts.Add(new { item.ItemId, item.ItemCode, item.IngredientName, item.AvailableQuantity, item.Unit, item.ReorderLevel, item.ExpiryDate, daysToExpiry, statusLabel = "Out of Stock", severity = "danger", priority = 1 });
                }
                else if (item.AvailableQuantity <= item.ReorderLevel * 0.5m)
                {
                    alerts.Add(new { item.ItemId, item.ItemCode, item.IngredientName, item.AvailableQuantity, item.Unit, item.ReorderLevel, item.ExpiryDate, daysToExpiry, statusLabel = "Critical Stock", severity = "danger", priority = 2 });
                }
                else if (item.AvailableQuantity <= item.ReorderLevel)
                {
                    alerts.Add(new { item.ItemId, item.ItemCode, item.IngredientName, item.AvailableQuantity, item.Unit, item.ReorderLevel, item.ExpiryDate, daysToExpiry, statusLabel = "Low Stock", severity = "warning", priority = 3 });
                }
                else if (daysToExpiry.HasValue && daysToExpiry.Value <= 7)
                {
                    var label = daysToExpiry.Value < 0 ? "Expired" : daysToExpiry.Value == 0 ? "Expires Today" : $"Expires in {daysToExpiry.Value}d";
                    alerts.Add(new { item.ItemId, item.ItemCode, item.IngredientName, item.AvailableQuantity, item.Unit, item.ReorderLevel, item.ExpiryDate, daysToExpiry, statusLabel = label, severity = daysToExpiry.Value <= 1 ? "danger" : "warning", priority = daysToExpiry.Value < 0 ? 1 : 4 });
                }
            }

            var stockRequests = (await _context.CanteenStockRequests.AsNoTracking()
                .Where(r => !r.IsDeleted)
                .OrderByDescending(r => r.CreatedAt)
                .ToListAsync())
                .Where(r => MatchesBranch(r.BranchName, branchFilter) && (!outletId.HasValue || r.OutletId == outletId.Value))
                .ToList();

            var topSelling = allOrders
                .Where(o => o.Status != "Cancelled" && o.Status != "Refunded")
                .SelectMany(o => o.Items)
                .GroupBy(i => new { i.MenuItemId, i.ItemName })
                .Select(g => new
                {
                    menuItemId = g.Key.MenuItemId,
                    itemName = g.Key.ItemName,
                    quantitySold = g.Sum(x => x.Quantity),
                    revenue = g.Sum(x => x.TotalPrice)
                })
                .OrderByDescending(x => x.quantitySold)
                .Take(5)
                .ToList();

            var outletSales = outlets.Select(o =>
            {
                var oo = todayOrders.Where(ord => ord.OutletId == o.OutletId && ord.Status != "Cancelled" && ord.Status != "Refunded").ToList();
                return new
                {
                    outletId = o.OutletId,
                    name = o.Name,
                    code = o.Code,
                    ordersCount = oo.Count,
                    revenue = oo.Sum(x => x.TotalAmount),
                    status = o.Status
                };
            }).ToList();

            return Ok(new
            {
                canManage,
                isReadOnly = !canManage,
                kpis = new
                {
                    newOrdersCount = allOrders.Count(o => o.Status == "Placed"),
                    acceptedOrdersCount = allOrders.Count(o => o.Status == "Accepted"),
                    preparingOrdersCount = allOrders.Count(o => o.Status == "Preparing"),
                    readyOrdersCount = allOrders.Count(o => o.Status == "Ready for Pickup"),
                    collectedTodayCount = collectedToday.Count,
                    cancelledTodayCount = todayOrders.Count(o => o.Status == "Cancelled"),
                    todayRevenue,
                    totalRevenue,
                    activeOutletsCount = outlets.Count(o => o.Status == "Active"),
                    publishedMenuItemsCount = menuItems.Count(m => m.Status == "Active" && m.PublicationStatus == "Published"),
                    lowStockCount = alerts.Count,
                    pendingRequisitionsCount = stockRequests.Count(r => r.Status.StartsWith("Pending", StringComparison.OrdinalIgnoreCase))
                },
                activeOrders = activeOrders.Take(10).Select(MapOrder),
                inventoryAlerts = alerts.OrderBy(a => ((dynamic)a).priority).Take(8),
                recentStockRequests = stockRequests.Take(8).Select(r => MapStockRequest(r, outlets)),
                topSellingItems = topSelling,
                outletSales
            });
        }

        // =========================================================
        // 3. OUTLETS CRUD
        // =========================================================

        [HttpGet("outlets")]
        [RequirePermission("canteen.admin.outlets_reports_settings.view")]
        public async Task<IActionResult> GetOutlets([FromQuery] string? branch = null)
        {
            if (await EnsureViewAccessAsync() is { } deny) return deny;
            var branchFilter = ResolveBranchFilter(branch);
            var list = await _context.CanteenOutlets.AsNoTracking()
                .Where(o => !o.IsDeleted)
                .OrderBy(o => o.Name)
                .ToListAsync();
            return Ok(list.Where(o => MatchesBranch(o.BranchName, branchFilter)).Select(MapOutlet));
        }

        [HttpPost("outlets")]
        [RequirePermission("canteen.admin.outlets_reports_settings.create")]
        public async Task<IActionResult> CreateOutlet([FromBody] CreateCanteenOutletRequest dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var (branchId, branchName) = await ResolveBranchEntityAsync(dto.BranchName);
            var count = await _context.CanteenOutlets.CountAsync() + 1;
            var code = string.IsNullOrWhiteSpace(dto.Code) ? $"OUT-{count:D3}" : dto.Code.Trim().ToUpperInvariant();

            var entity = new CanteenOutlet
            {
                Code = code,
                Name = dto.Name.Trim(),
                Location = dto.Location?.Trim(),
                OpenTime = dto.OpenTime,
                CloseTime = dto.CloseTime,
                FssaiLicenseNo = dto.FssaiLicenseNo?.Trim(),
                FssaiValidTill = dto.FssaiValidTill,
                ContactNumber = dto.ContactNumber?.Trim(),
                Status = string.IsNullOrWhiteSpace(dto.Status) ? "Active" : dto.Status,
                IsOrderAcceptanceEnabled = dto.IsOrderAcceptanceEnabled ?? true,
                WorkingDaysJson = dto.WorkingDays != null ? JsonSerializer.Serialize(dto.WorkingDays) : null,
                AssignedStaffJson = dto.AssignedStaff != null ? JsonSerializer.Serialize(dto.AssignedStaff) : null,
                BranchId = branchId,
                BranchName = branchName,
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.CanteenOutlets.Add(entity);
            await _context.SaveChangesAsync();
            return Ok(MapOutlet(entity));
        }

        [HttpPut("outlets/{id:int}")]
        [RequirePermission("canteen.admin.outlets_reports_settings.edit")]
        public async Task<IActionResult> UpdateOutlet(int id, [FromBody] CreateCanteenOutletRequest dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var entity = await _context.CanteenOutlets.FirstOrDefaultAsync(o => o.OutletId == id && !o.IsDeleted);
            if (entity == null) return NotFound(new { message = "Outlet not found." });

            if (!string.IsNullOrWhiteSpace(dto.Code)) entity.Code = dto.Code.Trim().ToUpperInvariant();
            entity.Name = dto.Name.Trim();
            entity.Location = dto.Location?.Trim();
            entity.OpenTime = dto.OpenTime;
            entity.CloseTime = dto.CloseTime;
            entity.FssaiLicenseNo = dto.FssaiLicenseNo?.Trim();
            entity.FssaiValidTill = dto.FssaiValidTill;
            entity.ContactNumber = dto.ContactNumber?.Trim();
            entity.Status = string.IsNullOrWhiteSpace(dto.Status) ? entity.Status : dto.Status;
            if (dto.IsOrderAcceptanceEnabled.HasValue)
                entity.IsOrderAcceptanceEnabled = dto.IsOrderAcceptanceEnabled.Value;
            if (dto.WorkingDays != null) entity.WorkingDaysJson = JsonSerializer.Serialize(dto.WorkingDays);
            if (dto.AssignedStaff != null) entity.AssignedStaffJson = JsonSerializer.Serialize(dto.AssignedStaff);
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(MapOutlet(entity));
        }

        [HttpPatch("outlets/{id:int}/status")]
        [RequirePermission("canteen.admin.outlets_reports_settings.edit")]
        public async Task<IActionResult> ToggleOutletStatus(int id, [FromBody] UpdateOutletStatusRequest dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var entity = await _context.CanteenOutlets.FirstOrDefaultAsync(o => o.OutletId == id && !o.IsDeleted);
            if (entity == null) return NotFound(new { message = "Outlet not found." });

            if (!string.IsNullOrWhiteSpace(dto.Status)) entity.Status = dto.Status;
            if (dto.IsOrderAcceptanceEnabled.HasValue) entity.IsOrderAcceptanceEnabled = dto.IsOrderAcceptanceEnabled.Value;
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(MapOutlet(entity));
        }

        [HttpDelete("outlets/{id:int}")]
        [RequirePermission("canteen.admin.outlets_reports_settings.delete")]
        public async Task<IActionResult> DeleteOutlet(int id)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var entity = await _context.CanteenOutlets.FirstOrDefaultAsync(o => o.OutletId == id && !o.IsDeleted);
            if (entity == null) return NotFound();

            var hasOrders = await _context.CanteenOrders.AnyAsync(o => !o.IsDeleted && o.OutletId == id && o.Status != "Collected" && o.Status != "Cancelled" && o.Status != "Refunded");
            if (hasOrders) return Conflict(new { message = "Cannot delete outlet with active open orders." });

            entity.IsDeleted = true;
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true });
        }

        // =========================================================
        // 4. CATEGORIES CRUD
        // =========================================================

        [HttpGet("categories")]
        [RequirePermission("canteen.menu.menu_categories.view")]
        public async Task<IActionResult> GetCategories([FromQuery] string? branch = null)
        {
            if (await EnsureViewAccessAsync() is { } deny) return deny;
            var branchFilter = ResolveBranchFilter(branch);
            var list = await _context.CanteenCategories.AsNoTracking()
                .Where(c => !c.IsDeleted)
                .OrderBy(c => c.DisplayOrder)
                .ThenBy(c => c.Name)
                .ToListAsync();
            return Ok(list.Where(c => MatchesBranch(c.BranchName, branchFilter)).Select(MapCategory));
        }

        [HttpPost("categories")]
        [RequirePermission("canteen.menu.menu_categories.create")]
        public async Task<IActionResult> CreateCategory([FromBody] CreateCanteenCategoryRequest dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            if (!ModelState.IsValid) return BadRequest(ModelState);
            var (branchId, branchName) = await ResolveBranchEntityAsync(dto.BranchName);

            var entity = new CanteenCategory
            {
                Name = dto.Name.Trim(),
                Description = dto.Description?.Trim(),
                DisplayOrder = !dto.DisplayOrder.HasValue || dto.DisplayOrder.Value <= 0 ? 1 : dto.DisplayOrder.Value,
                Status = string.IsNullOrWhiteSpace(dto.Status) ? "Active" : dto.Status,
                BranchId = branchId,
                BranchName = branchName,
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.CanteenCategories.Add(entity);
            await _context.SaveChangesAsync();
            return Ok(MapCategory(entity));
        }

        [HttpPut("categories/{id:int}")]
        [RequirePermission("canteen.menu.menu_categories.edit")]
        public async Task<IActionResult> UpdateCategory(int id, [FromBody] CreateCanteenCategoryRequest dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var entity = await _context.CanteenCategories.FirstOrDefaultAsync(c => c.CategoryId == id && !c.IsDeleted);
            if (entity == null) return NotFound();

            entity.Name = dto.Name.Trim();
            entity.Description = dto.Description?.Trim();
            entity.DisplayOrder = !dto.DisplayOrder.HasValue || dto.DisplayOrder.Value <= 0 ? entity.DisplayOrder : dto.DisplayOrder.Value;
            entity.Status = string.IsNullOrWhiteSpace(dto.Status) ? entity.Status : dto.Status;
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(MapCategory(entity));
        }

        [HttpPatch("categories/{id:int}/status")]
        [RequirePermission("canteen.menu.menu_categories.edit")]
        public async Task<IActionResult> ToggleCategoryStatus(int id, [FromBody] JsonElement body)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var entity = await _context.CanteenCategories.FirstOrDefaultAsync(c => c.CategoryId == id && !c.IsDeleted);
            if (entity == null) return NotFound();

            var status = body.TryGetProperty("status", out var st) ? st.GetString() : null;
            entity.Status = !string.IsNullOrWhiteSpace(status)
                ? status
                : (entity.Status == "Active" ? "Inactive" : "Active");
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(MapCategory(entity));
        }

        [HttpDelete("categories/{id:int}")]
        [RequirePermission("canteen.menu.menu_categories.delete")]
        public async Task<IActionResult> DeleteCategory(int id)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var entity = await _context.CanteenCategories.FirstOrDefaultAsync(c => c.CategoryId == id && !c.IsDeleted);
            if (entity == null) return NotFound();

            var inUse = await _context.CanteenMenuItems.AnyAsync(m => !m.IsDeleted && m.CategoryId == id);
            if (inUse) return Conflict(new { message = "Category has menu items assigned. Reassign or remove menu items first." });

            entity.IsDeleted = true;
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true });
        }

        // =========================================================
        // 5. MENU ITEMS CRUD
        // =========================================================

        [HttpGet("menu")]
        [RequirePermission("canteen.menu.menu_categories.view")]
        public async Task<IActionResult> GetMenuItems(
            [FromQuery] int? outletId = null,
            [FromQuery] int? categoryId = null,
            [FromQuery] string? foodType = null,
            [FromQuery] string? status = null,
            [FromQuery] string? search = null,
            [FromQuery] string? branch = null)
        {
            if (await EnsureViewAccessAsync() is { } deny) return deny;
            var branchFilter = ResolveBranchFilter(branch);

            var query = _context.CanteenMenuItems.AsNoTracking()
                .Include(m => m.Outlet)
                .Include(m => m.Category)
                .Where(m => !m.IsDeleted);

            if (outletId.HasValue) query = query.Where(m => m.OutletId == outletId.Value);
            if (categoryId.HasValue) query = query.Where(m => m.CategoryId == categoryId.Value);
            if (!string.IsNullOrWhiteSpace(foodType) && !foodType.Equals("ALL", StringComparison.OrdinalIgnoreCase))
                query = query.Where(m => m.FoodType.ToLower() == foodType.Trim().ToLower());
            if (!string.IsNullOrWhiteSpace(status) && !status.Equals("ALL", StringComparison.OrdinalIgnoreCase))
                query = query.Where(m => m.Status.ToLower() == status.Trim().ToLower());

            var items = (await query.OrderBy(m => m.Name).ToListAsync())
                .Where(m => MatchesBranch(m.BranchName, branchFilter));

            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLowerInvariant();
                items = items.Where(m =>
                    m.Name.ToLowerInvariant().Contains(q) ||
                    m.Code.ToLowerInvariant().Contains(q) ||
                    (m.Category?.Name?.ToLowerInvariant().Contains(q) ?? false));
            }

            return Ok(items.Select(MapMenuItem));
        }

        [HttpPost("menu")]
        [RequirePermission("canteen.menu.menu_categories.create")]
        public async Task<IActionResult> CreateMenuItem([FromBody] CreateCanteenMenuItemRequest dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            if (!ModelState.IsValid) return BadRequest(ModelState);
            if (dto.OutletId <= 0 || dto.CategoryId <= 0)
                return BadRequest(new { message = "Outlet and Category are required." });

            var (branchId, branchName) = await ResolveBranchEntityAsync(dto.BranchName);
            var count = await _context.CanteenMenuItems.CountAsync() + 1;
            var code = string.IsNullOrWhiteSpace(dto.Code) ? $"MNU-{count:D4}" : dto.Code.Trim().ToUpperInvariant();
            var cap = Math.Max(0, dto.DailyCapacity);
            var rem = dto.RemainingCapacity ?? cap;

            var entity = new CanteenMenuItem
            {
                OutletId = dto.OutletId,
                CategoryId = dto.CategoryId,
                Code = code,
                Name = dto.Name.Trim(),
                Description = dto.Description?.Trim(),
                FoodType = dto.FoodType.Trim(),
                Price = Math.Max(0, dto.Price),
                DailyCapacity = cap,
                RemainingCapacity = Math.Clamp(rem, 0, Math.Max(cap, rem)),
                LastResetDate = DateTime.UtcNow.Date,
                Availability = rem <= 0 ? "Sold Out" : (string.IsNullOrWhiteSpace(dto.Availability) ? "Available" : dto.Availability),
                Status = string.IsNullOrWhiteSpace(dto.Status) ? "Active" : dto.Status,
                PublicationStatus = string.IsNullOrWhiteSpace(dto.PublicationStatus) ? "Published" : dto.PublicationStatus,
                ServingSize = dto.ServingSize?.Trim(),
                Calories = dto.Calories?.Trim(),
                ImageUrl = dto.ImageUrl,
                AllergensJson = dto.Allergens != null ? JsonSerializer.Serialize(dto.Allergens) : null,
                WorkingDaysJson = dto.WorkingDays != null ? JsonSerializer.Serialize(dto.WorkingDays) : null,
                StartTime = dto.StartTime,
                EndTime = dto.EndTime,
                BranchId = branchId,
                BranchName = branchName,
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.CanteenMenuItems.Add(entity);
            await _context.SaveChangesAsync();

            var loaded = await _context.CanteenMenuItems.AsNoTracking()
                .Include(m => m.Outlet).Include(m => m.Category)
                .FirstAsync(m => m.MenuItemId == entity.MenuItemId);
            return Ok(MapMenuItem(loaded));
        }

        [HttpPut("menu/{id:int}")]
        [RequirePermission("canteen.menu.menu_categories.edit")]
        public async Task<IActionResult> UpdateMenuItem(int id, [FromBody] CreateCanteenMenuItemRequest dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var entity = await _context.CanteenMenuItems.FirstOrDefaultAsync(m => m.MenuItemId == id && !m.IsDeleted);
            if (entity == null) return NotFound();

            if (dto.OutletId > 0) entity.OutletId = dto.OutletId;
            if (dto.CategoryId > 0) entity.CategoryId = dto.CategoryId;
            if (!string.IsNullOrWhiteSpace(dto.Code)) entity.Code = dto.Code.Trim().ToUpperInvariant();
            entity.Name = dto.Name.Trim();
            entity.Description = dto.Description?.Trim();
            entity.FoodType = dto.FoodType;
            entity.Price = Math.Max(0, dto.Price);
            entity.DailyCapacity = Math.Max(0, dto.DailyCapacity);
            entity.RemainingCapacity = dto.RemainingCapacity.HasValue
                ? Math.Max(0, dto.RemainingCapacity.Value)
                : Math.Min(entity.RemainingCapacity, entity.DailyCapacity);
            entity.Availability = entity.RemainingCapacity <= 0 ? "Sold Out" : (dto.Availability ?? entity.Availability);
            entity.Status = dto.Status ?? entity.Status;
            entity.PublicationStatus = dto.PublicationStatus ?? entity.PublicationStatus;
            entity.ServingSize = dto.ServingSize?.Trim();
            entity.Calories = dto.Calories?.Trim();
            if (dto.ImageUrl != null) entity.ImageUrl = dto.ImageUrl;
            if (dto.Allergens != null) entity.AllergensJson = JsonSerializer.Serialize(dto.Allergens);
            if (dto.WorkingDays != null) entity.WorkingDaysJson = JsonSerializer.Serialize(dto.WorkingDays);
            entity.StartTime = dto.StartTime;
            entity.EndTime = dto.EndTime;
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            var loaded = await _context.CanteenMenuItems.AsNoTracking()
                .Include(m => m.Outlet).Include(m => m.Category)
                .FirstAsync(m => m.MenuItemId == entity.MenuItemId);
            return Ok(MapMenuItem(loaded));
        }

        [HttpPatch("menu/{id:int}/status")]
        [RequirePermission("canteen.menu.menu_categories.edit")]
        public async Task<IActionResult> ToggleMenuItemStatus(int id)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var entity = await _context.CanteenMenuItems.FirstOrDefaultAsync(m => m.MenuItemId == id && !m.IsDeleted);
            if (entity == null) return NotFound();
            entity.Status = entity.Status == "Active" ? "Inactive" : "Active";
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { menuItemId = entity.MenuItemId, status = entity.Status });
        }

        [HttpPatch("menu/{id:int}/publish")]
        [RequirePermission("canteen.menu.menu_categories.edit")]
        public async Task<IActionResult> ToggleMenuItemPublish(int id)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var entity = await _context.CanteenMenuItems.FirstOrDefaultAsync(m => m.MenuItemId == id && !m.IsDeleted);
            if (entity == null) return NotFound();
            entity.PublicationStatus = entity.PublicationStatus == "Published" ? "Draft" : "Published";
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { menuItemId = entity.MenuItemId, publicationStatus = entity.PublicationStatus });
        }

        [HttpPost("menu/reset-capacity")]
        [RequirePermission("canteen.menu.menu_categories.edit")]
        public async Task<IActionResult> ResetDailyCapacity([FromQuery] int? outletId = null)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var query = _context.CanteenMenuItems.Where(m => !m.IsDeleted);
            if (outletId.HasValue) query = query.Where(m => m.OutletId == outletId.Value);

            var items = await query.ToListAsync();
            foreach (var item in items)
            {
                item.RemainingCapacity = item.DailyCapacity;
                item.Availability = "Available";
                item.LastResetDate = DateTime.UtcNow.Date;
                item.UpdatedAt = DateTime.UtcNow;
            }
            await _context.SaveChangesAsync();
            return Ok(new { resetCount = items.Count });
        }

        [HttpDelete("menu/{id:int}")]
        [RequirePermission("canteen.menu.menu_categories.delete")]
        public async Task<IActionResult> DeleteMenuItem(int id)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var entity = await _context.CanteenMenuItems.FirstOrDefaultAsync(m => m.MenuItemId == id && !m.IsDeleted);
            if (entity == null) return NotFound();
            entity.IsDeleted = true;
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true });
        }

        // =========================================================
        // 6. ORDERS, KDS & PICKUP VERIFICATION
        // =========================================================

        [HttpGet("orders")]
        [RequirePermission("canteen.orders.pos_kds_pickup.view")]
        public async Task<IActionResult> GetOrders(
            [FromQuery] int? outletId = null,
            [FromQuery] string? status = null,
            [FromQuery] string? orderType = null,
            [FromQuery] string? dateFilter = null,
            [FromQuery] string? search = null,
            [FromQuery] string? branch = null)
        {
            if (await EnsureViewAccessAsync() is { } deny) return deny;
            var branchFilter = ResolveBranchFilter(branch);

            var query = _context.CanteenOrders.AsNoTracking()
                .Include(o => o.Outlet)
                .Include(o => o.Items)
                .Include(o => o.Timeline.OrderBy(t => t.Timestamp))
                .Where(o => !o.IsDeleted);

            if (outletId.HasValue) query = query.Where(o => o.OutletId == outletId.Value);
            if (!string.IsNullOrWhiteSpace(status) && !status.Equals("ALL", StringComparison.OrdinalIgnoreCase))
            {
                var norm = NormalizeOrderStatus(status);
                query = query.Where(o => o.Status.ToLower() == norm.ToLower());
            }
            if (!string.IsNullOrWhiteSpace(orderType) && !orderType.Equals("ALL", StringComparison.OrdinalIgnoreCase))
                query = query.Where(o => o.OrderType.ToLower() == orderType.Trim().ToLower());

            var orders = (await query.OrderByDescending(o => o.OrderDate).ToListAsync())
                .Where(o => MatchesBranch(o.BranchName, branchFilter));

            var istToday = DateTime.UtcNow.AddHours(5.5).Date;
            if (!string.IsNullOrWhiteSpace(dateFilter) && !dateFilter.Equals("ALL", StringComparison.OrdinalIgnoreCase))
            {
                if (dateFilter.Equals("TODAY", StringComparison.OrdinalIgnoreCase))
                    orders = orders.Where(o => o.OrderDate.AddHours(5.5).Date == istToday);
                else if (dateFilter.Equals("WEEK", StringComparison.OrdinalIgnoreCase))
                    orders = orders.Where(o => o.OrderDate.AddHours(5.5).Date >= istToday.AddDays(-6));
                else if (dateFilter.Equals("MONTH", StringComparison.OrdinalIgnoreCase))
                    orders = orders.Where(o => o.OrderDate.AddHours(5.5).Date >= istToday.AddDays(-29));
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLowerInvariant();
                orders = orders.Where(o =>
                    o.OrderCode.ToLowerInvariant().Contains(q) ||
                    o.Token.ToLowerInvariant().Contains(q) ||
                    o.CustomerName.ToLowerInvariant().Contains(q) ||
                    (o.ReferenceNo?.ToLowerInvariant().Contains(q) ?? false));
            }

            return Ok(orders.Select(MapOrder));
        }

        [HttpGet("orders/kds")]
        [RequirePermission("canteen.orders.pos_kds_pickup.view")]
        public async Task<IActionResult> GetKdsOrders([FromQuery] int? outletId = null, [FromQuery] string? branch = null)
        {
            if (await EnsureViewAccessAsync() is { } deny) return deny;
            var branchFilter = ResolveBranchFilter(branch);

            var orders = (await _context.CanteenOrders.AsNoTracking()
                .Include(o => o.Outlet)
                .Include(o => o.Items)
                .Include(o => o.Timeline.OrderBy(t => t.Timestamp))
                .Where(o => !o.IsDeleted && (o.Status == "Accepted" || o.Status == "Preparing" || o.Status == "Ready for Pickup"))
                .OrderBy(o => o.OrderDate)
                .ToListAsync())
                .Where(o => MatchesBranch(o.BranchName, branchFilter) && (!outletId.HasValue || o.OutletId == outletId.Value))
                .Select(MapOrder);

            return Ok(orders);
        }

        [HttpGet("orders/verify-pickup")]
        [RequirePermission("canteen.orders.pos_kds_pickup.view")]
        public async Task<IActionResult> VerifyPickupLookup([FromQuery] string? token = null, [FromQuery] int? orderId = null, [FromQuery] string? branch = null)
        {
            if (await EnsureViewAccessAsync() is { } deny) return deny;
            var branchFilter = ResolveBranchFilter(branch);

            var query = _context.CanteenOrders.AsNoTracking()
                .Include(o => o.Outlet)
                .Include(o => o.Items)
                .Include(o => o.Timeline.OrderBy(t => t.Timestamp))
                .Where(o => !o.IsDeleted);

            CanteenOrder? matched = null;
            if (orderId.HasValue)
            {
                matched = await query.FirstOrDefaultAsync(o => o.OrderId == orderId.Value);
            }
            else if (!string.IsNullOrWhiteSpace(token))
            {
                var q = token.Trim().ToLowerInvariant();
                var list = (await query.OrderByDescending(o => o.OrderDate).ToListAsync())
                    .Where(o => MatchesBranch(o.BranchName, branchFilter));
                matched = list.FirstOrDefault(o =>
                    o.Token.Equals(q, StringComparison.OrdinalIgnoreCase) ||
                    o.OrderCode.Equals(q, StringComparison.OrdinalIgnoreCase) ||
                    o.OrderId.ToString() == q);
            }

            if (matched == null)
                return NotFound(new { message = "No matching canteen order found for that token or Order ID." });

            return Ok(MapOrder(matched));
        }

        [HttpPost("orders")]
        [RequirePermission("canteen.orders.pos_kds_pickup.create")]
        public async Task<IActionResult> CreateOrder([FromBody] CreateCanteenOrderRequest dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            if (!ModelState.IsValid) return BadRequest(ModelState);
            if (dto.Items == null || dto.Items.Count == 0)
                return BadRequest(new { message = "At least one menu item is required." });

            var outlet = await _context.CanteenOutlets.FirstOrDefaultAsync(o => o.OutletId == dto.OutletId && !o.IsDeleted);
            if (outlet == null) return BadRequest(new { message = "Selected canteen outlet was not found." });

            var (branchId, branchName) = await ResolveBranchEntityAsync(dto.BranchName ?? outlet.BranchName);
            var settings = await _context.CanteenSettings.AsNoTracking()
                .FirstOrDefaultAsync(s => s.OutletId == dto.OutletId)
                ?? await _context.CanteenSettings.AsNoTracking().FirstOrDefaultAsync(s => s.OutletId == null);

            var gstPct = settings?.GstPercentage ?? 0m;
            var defaultPkg = settings?.PackagingFee ?? 0m;

            var menuIds = dto.Items.Select(i => i.MenuItemId).Distinct().ToList();
            var menuMap = await _context.CanteenMenuItems
                .Include(m => m.Category)
                .Where(m => menuIds.Contains(m.MenuItemId) && !m.IsDeleted)
                .ToDictionaryAsync(m => m.MenuItemId);

            decimal subtotal = 0m;
            var orderItems = new List<CanteenOrderItem>();

            foreach (var line in dto.Items)
            {
                if (line.Quantity <= 0) continue;
                menuMap.TryGetValue(line.MenuItemId, out var menuItem);
                var unitPrice = menuItem?.Price ?? line.UnitPrice ?? 0m;
                var lineTotal = unitPrice * line.Quantity;
                subtotal += lineTotal;

                if (menuItem != null)
                {
                    menuItem.RemainingCapacity = Math.Max(0, menuItem.RemainingCapacity - line.Quantity);
                    menuItem.HistoricalOrderCount += line.Quantity;
                    if (menuItem.RemainingCapacity <= 0) menuItem.Availability = "Sold Out";
                }

                orderItems.Add(new CanteenOrderItem
                {
                    MenuItemId = line.MenuItemId,
                    ItemName = menuItem?.Name ?? line.ItemName ?? string.Empty,
                    CategoryId = menuItem?.CategoryId,
                    CategoryName = menuItem?.Category?.Name,
                    VariantName = line.VariantName,
                    UnitPrice = unitPrice,
                    Quantity = line.Quantity,
                    TotalPrice = lineTotal
                });
            }

            if (orderItems.Count == 0)
                return BadRequest(new { message = "Order quantities must be greater than zero." });

            var taxAmount = Math.Round(subtotal * (gstPct / 100m), 2);
            var packagingFee = dto.OrderType.Equals("Takeaway", StringComparison.OrdinalIgnoreCase)
                ? (dto.PackagingFee ?? defaultPkg)
                : (dto.PackagingFee ?? 0m);
            var totalAmount = subtotal + taxAmount + packagingFee;

            var istNow = DateTime.UtcNow.AddHours(5.5);
            var todayStartUtc = istNow.Date.AddHours(-5.5);
            var todaySeq = await _context.CanteenOrders.CountAsync(o => o.OrderDate >= todayStartUtc) + 1;

            var initialStatus = string.IsNullOrWhiteSpace(dto.Status) ? "Accepted" : NormalizeOrderStatus(dto.Status);
            var operatorName = GetUserName();

            var order = new CanteenOrder
            {
                OrderCode = $"ORD-{istNow:yyyyMMdd}-{todaySeq:D4}",
                Token = $"T-{100 + todaySeq}",
                OutletId = dto.OutletId,
                OrderType = dto.OrderType.Trim(),
                CustomerName = dto.CustomerName.Trim(),
                CustomerRole = dto.CustomerRole.Trim(),
                StudentId = dto.StudentId,
                StaffId = dto.StaffId,
                ReferenceNo = dto.ReferenceNo?.Trim(),
                Department = dto.Department?.Trim(),
                CustomerPhone = dto.CustomerPhone?.Trim(),
                CustomerEmail = dto.CustomerEmail?.Trim(),
                Subtotal = subtotal,
                TaxAmount = taxAmount,
                PackagingFee = packagingFee,
                TotalAmount = totalAmount,
                PaymentMethod = dto.PaymentMethod.Trim(),
                PaymentStatus = string.IsNullOrWhiteSpace(dto.PaymentStatus) ? "Pending" : dto.PaymentStatus,
                Status = initialStatus,
                Notes = dto.Notes?.Trim(),
                PrepStartedAt = initialStatus == "Preparing" ? DateTime.UtcNow : null,
                OrderDate = DateTime.UtcNow,
                BranchId = branchId,
                BranchName = branchName,
                CreatedBy = operatorName,
                CreatedAt = DateTime.UtcNow,
                Items = orderItems,
                Timeline = new List<CanteenOrderTimeline>
                {
                    new CanteenOrderTimeline
                    {
                        Status = initialStatus,
                        Note = string.IsNullOrWhiteSpace(dto.Notes) ? $"Order created ({initialStatus})" : dto.Notes,
                        OperatorName = operatorName,
                        Timestamp = DateTime.UtcNow
                    }
                }
            };

            _context.CanteenOrders.Add(order);
            await _context.SaveChangesAsync();

            var created = await _context.CanteenOrders.AsNoTracking()
                .Include(o => o.Outlet).Include(o => o.Items).Include(o => o.Timeline)
                .FirstAsync(o => o.OrderId == order.OrderId);
            return Ok(MapOrder(created));
        }

        [HttpPatch("orders/{id:int}/status")]
        [RequirePermission("canteen.orders.pos_kds_pickup.edit")]
        public async Task<IActionResult> UpdateOrderStatus(int id, [FromBody] UpdateCanteenOrderStatusRequest dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var order = await _context.CanteenOrders
                .Include(o => o.Outlet)
                .Include(o => o.Items)
                .Include(o => o.Timeline)
                .FirstOrDefaultAsync(o => o.OrderId == id && !o.IsDeleted);
            if (order == null) return NotFound(new { message = "Order not found." });

            var nextStatus = NormalizeOrderStatus(dto.Status);
            if (!PermittedOrderTransitions.TryGetValue(order.Status, out var allowed) ||
                !allowed.Any(s => s.Equals(nextStatus, StringComparison.OrdinalIgnoreCase)))
            {
                return BadRequest(new { message = $"Invalid status transition from '{order.Status}' to '{nextStatus}'." });
            }

            var now = DateTime.UtcNow;
            var operatorName = string.IsNullOrWhiteSpace(dto.Operator) ? GetUserName() : dto.Operator.Trim();

            if (nextStatus == "Preparing" && !order.PrepStartedAt.HasValue)
            {
                order.PrepStartedAt = now;
            }
            else if (nextStatus == "Ready for Pickup")
            {
                if (!order.PrepStartedAt.HasValue) order.PrepStartedAt = now;
                order.PrepCompletedAt = now;
                order.PrepDurationSeconds = Math.Max(0, (int)(now - order.PrepStartedAt.Value).TotalSeconds);
            }
            else if (nextStatus == "Collected")
            {
                order.VerifiedAt = now;
                order.VerifiedBy = operatorName;
                if (order.PaymentStatus == "Pending") order.PaymentStatus = "Paid";
            }
            else if (nextStatus == "Cancelled")
            {
                order.CancellationReason = dto.Reason ?? dto.Note ?? "Cancelled by Canteen Staff";
                var menuIds = order.Items.Select(i => i.MenuItemId).Distinct().ToList();
                var menuMap = await _context.CanteenMenuItems.Where(m => menuIds.Contains(m.MenuItemId)).ToDictionaryAsync(m => m.MenuItemId);
                foreach (var oi in order.Items)
                {
                    if (menuMap.TryGetValue(oi.MenuItemId, out var m))
                    {
                        m.RemainingCapacity += oi.Quantity;
                        m.Availability = "Available";
                    }
                }
            }

            order.Status = nextStatus;
            order.UpdatedAt = now;
            order.Timeline.Add(new CanteenOrderTimeline
            {
                Status = nextStatus,
                Note = dto.Reason ?? dto.Note ?? $"Status updated to {nextStatus}",
                OperatorName = operatorName,
                Timestamp = now
            });

            await _context.SaveChangesAsync();
            return Ok(MapOrder(order));
        }

        [HttpPost("orders/{id:int}/refund")]
        [RequirePermission("canteen.orders.pos_kds_pickup.edit")]
        public async Task<IActionResult> RefundOrder(int id, [FromBody] UpdateCanteenOrderStatusRequest? dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var order = await _context.CanteenOrders
                .Include(o => o.Outlet)
                .Include(o => o.Items)
                .Include(o => o.Timeline)
                .FirstOrDefaultAsync(o => o.OrderId == id && !o.IsDeleted);
            if (order == null) return NotFound();
            if (order.Status != "Cancelled")
                return BadRequest(new { message = "Only Cancelled orders can be refunded." });

            order.Status = "Refunded";
            order.PaymentStatus = "Refunded";
            order.UpdatedAt = DateTime.UtcNow;
            order.Timeline.Add(new CanteenOrderTimeline
            {
                Status = "Refunded",
                Note = dto?.Note ?? "Refund processed by Canteen Staff",
                OperatorName = GetUserName(),
                Timestamp = DateTime.UtcNow
            });
            await _context.SaveChangesAsync();
            return Ok(MapOrder(order));
        }

        // =========================================================
        // 7. INVENTORY, EXPIRY, MOVEMENTS & STOCK REQUESTS
        // =========================================================

        [HttpGet("inventory/items")]
        [RequirePermission("canteen.inventory.stock_requests.view")]
        public async Task<IActionResult> GetInventoryItems(
            [FromQuery] int? outletId = null,
            [FromQuery] string? storeType = null,
            [FromQuery] string? status = null,
            [FromQuery] string? category = null,
            [FromQuery] string? search = null,
            [FromQuery] string? branch = null)
        {
            if (await EnsureViewAccessAsync() is { } deny) return deny;
            var branchFilter = ResolveBranchFilter(branch);

            var query = _context.CanteenInventoryItems.AsNoTracking()
                .Include(i => i.Outlet)
                .Where(i => !i.IsDeleted);

            if (outletId.HasValue) query = query.Where(i => i.OutletId == outletId.Value);
            if (!string.IsNullOrWhiteSpace(storeType) && !storeType.Equals("ALL", StringComparison.OrdinalIgnoreCase))
                query = query.Where(i => i.StoreType.ToLower() == storeType.Trim().ToLower());
            if (!string.IsNullOrWhiteSpace(category) && !category.Equals("ALL", StringComparison.OrdinalIgnoreCase))
                query = query.Where(i => i.Category.ToLower() == category.Trim().ToLower());

            var list = (await query.OrderBy(i => i.IngredientName).ToListAsync())
                .Where(i => MatchesBranch(i.BranchName, branchFilter));

            if (!string.IsNullOrWhiteSpace(status) && !status.Equals("ALL", StringComparison.OrdinalIgnoreCase))
                list = list.Where(i => i.Status.Equals(status.Trim(), StringComparison.OrdinalIgnoreCase));

            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLowerInvariant();
                list = list.Where(i =>
                    i.IngredientName.ToLowerInvariant().Contains(q) ||
                    i.ItemCode.ToLowerInvariant().Contains(q) ||
                    i.Category.ToLowerInvariant().Contains(q));
            }

            return Ok(list.Select(MapInventoryItem));
        }

        [HttpPost("inventory/items")]
        [RequirePermission("canteen.inventory.stock_requests.create")]
        public async Task<IActionResult> CreateInventoryItem([FromBody] CreateCanteenInventoryItemRequest dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            if (!ModelState.IsValid) return BadRequest(ModelState);
            var (branchId, branchName) = await ResolveBranchEntityAsync(dto.BranchName);

            var count = await _context.CanteenInventoryItems.CountAsync() + 1;
            var code = string.IsNullOrWhiteSpace(dto.ItemCode) ? $"ING-{count:D4}" : dto.ItemCode.Trim().ToUpperInvariant();
            var qty = Math.Max(0, dto.AvailableQuantity);
            var reorder = Math.Max(0, dto.ReorderLevel);

            var entity = new CanteenInventoryItem
            {
                OutletId = dto.OutletId,
                StoreType = string.IsNullOrWhiteSpace(dto.StoreType) ? "Kitchen" : dto.StoreType.Trim(),
                ItemCode = code,
                IngredientName = dto.IngredientName.Trim(),
                Category = dto.Category.Trim(),
                AvailableQuantity = qty,
                Unit = dto.Unit.Trim(),
                ReorderLevel = reorder,
                CostPerUnit = Math.Max(0, dto.CostPerUnit),
                BatchNumber = dto.BatchNumber?.Trim(),
                ExpiryDate = dto.ExpiryDate,
                SupplierName = dto.SupplierName?.Trim(),
                Status = ComputeInventoryStatus(qty, reorder),
                BranchId = branchId,
                BranchName = branchName,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            _context.CanteenInventoryItems.Add(entity);
            await _context.SaveChangesAsync();

            if (qty > 0)
            {
                _context.CanteenStockMovements.Add(new CanteenStockMovement
                {
                    ItemId = entity.ItemId,
                    OutletId = entity.OutletId,
                    MovementType = "Stock In",
                    Quantity = qty,
                    BalanceAfter = qty,
                    BatchNumber = entity.BatchNumber,
                    ExpiryDate = entity.ExpiryDate,
                    Reference = $"OPEN-{entity.ItemCode}",
                    Reason = "Initial opening kitchen inventory entry",
                    PerformedBy = GetUserName(),
                    DateTime = DateTime.UtcNow,
                    BranchId = branchId,
                    BranchName = branchName
                });
                await _context.SaveChangesAsync();
            }

            var loaded = await _context.CanteenInventoryItems.AsNoTracking()
                .Include(i => i.Outlet)
                .FirstAsync(i => i.ItemId == entity.ItemId);
            return Ok(MapInventoryItem(loaded));
        }

        [HttpPut("inventory/items/{id:int}")]
        [RequirePermission("canteen.inventory.stock_requests.edit")]
        public async Task<IActionResult> UpdateInventoryItem(int id, [FromBody] CreateCanteenInventoryItemRequest dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var entity = await _context.CanteenInventoryItems.FirstOrDefaultAsync(i => i.ItemId == id && !i.IsDeleted);
            if (entity == null) return NotFound();

            if (dto.OutletId.HasValue) entity.OutletId = dto.OutletId;
            if (!string.IsNullOrWhiteSpace(dto.ItemCode)) entity.ItemCode = dto.ItemCode.Trim().ToUpperInvariant();
            entity.IngredientName = dto.IngredientName.Trim();
            entity.Category = string.IsNullOrWhiteSpace(dto.Category) ? entity.Category : dto.Category.Trim();
            entity.AvailableQuantity = Math.Max(0, dto.AvailableQuantity);
            entity.Unit = string.IsNullOrWhiteSpace(dto.Unit) ? entity.Unit : dto.Unit.Trim();
            entity.ReorderLevel = Math.Max(0, dto.ReorderLevel);
            entity.CostPerUnit = Math.Max(0, dto.CostPerUnit);
            entity.BatchNumber = dto.BatchNumber?.Trim();
            entity.ExpiryDate = dto.ExpiryDate;
            entity.SupplierName = dto.SupplierName?.Trim();
            entity.Status = ComputeInventoryStatus(entity.AvailableQuantity, entity.ReorderLevel);
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            var loaded = await _context.CanteenInventoryItems.AsNoTracking()
                .Include(i => i.Outlet)
                .FirstAsync(i => i.ItemId == entity.ItemId);
            return Ok(MapInventoryItem(loaded));
        }

        [HttpDelete("inventory/items/{id:int}")]
        [RequirePermission("canteen.inventory.stock_requests.delete")]
        public async Task<IActionResult> DeleteInventoryItem(int id)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var entity = await _context.CanteenInventoryItems.FirstOrDefaultAsync(i => i.ItemId == id && !i.IsDeleted);
            if (entity == null) return NotFound();
            entity.IsDeleted = true;
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true });
        }

        [HttpPost("inventory/movements")]
        [RequirePermission("canteen.inventory.stock_requests.create")]
        public async Task<IActionResult> RecordStockMovement([FromBody] RecordCanteenStockMovementRequest dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            if (!ModelState.IsValid) return BadRequest(ModelState);
            if (dto.Quantity <= 0 && !dto.MovementType.Equals("Adjustment", StringComparison.OrdinalIgnoreCase))
                return BadRequest(new { message = "Quantity must be greater than zero." });

            var item = await _context.CanteenInventoryItems.FirstOrDefaultAsync(i => i.ItemId == dto.IngredientId && !i.IsDeleted);
            if (item == null) return NotFound(new { message = "Inventory item not found." });

            var mType = dto.MovementType.Trim();
            decimal newQty = item.AvailableQuantity;
            if (mType.Equals("Stock In", StringComparison.OrdinalIgnoreCase))
            {
                newQty += dto.Quantity;
                if (!string.IsNullOrWhiteSpace(dto.BatchNumber)) item.BatchNumber = dto.BatchNumber.Trim();
                if (dto.ExpiryDate.HasValue) item.ExpiryDate = dto.ExpiryDate.Value;
            }
            else if (mType.Equals("Stock Out", StringComparison.OrdinalIgnoreCase) || mType.Equals("Wastage", StringComparison.OrdinalIgnoreCase))
            {
                if (dto.Quantity > item.AvailableQuantity)
                    return BadRequest(new { message = $"Insufficient stock. Available: {item.AvailableQuantity} {item.Unit}" });
                newQty -= dto.Quantity;
            }
            else if (mType.Equals("Adjustment", StringComparison.OrdinalIgnoreCase))
            {
                newQty = Math.Max(0, dto.Quantity);
            }
            else
            {
                return BadRequest(new { message = "Invalid MovementType. Allowed: Stock In, Stock Out, Wastage, Adjustment." });
            }

            item.AvailableQuantity = newQty;
            item.Status = ComputeInventoryStatus(newQty, item.ReorderLevel);
            item.UpdatedAt = DateTime.UtcNow;

            var mov = new CanteenStockMovement
            {
                ItemId = item.ItemId,
                OutletId = item.OutletId,
                MovementType = mType,
                Quantity = dto.Quantity,
                BalanceAfter = newQty,
                BatchNumber = dto.BatchNumber?.Trim() ?? item.BatchNumber,
                ExpiryDate = dto.ExpiryDate ?? item.ExpiryDate,
                Reference = dto.Reference?.Trim() ?? $"MOV-{DateTime.UtcNow:yyyyMMddHHmmss}",
                Reason = dto.Reason.Trim(),
                PerformedBy = string.IsNullOrWhiteSpace(dto.PerformedBy) ? GetUserName() : dto.PerformedBy.Trim(),
                DateTime = DateTime.UtcNow,
                BranchId = item.BranchId,
                BranchName = item.BranchName
            };
            _context.CanteenStockMovements.Add(mov);
            await _context.SaveChangesAsync();

            return Ok(new
            {
                movementId = mov.MovementId,
                itemId = item.ItemId,
                ingredientName = item.IngredientName,
                unit = item.Unit,
                movementType = mov.MovementType,
                quantity = mov.Quantity,
                balanceAfter = mov.BalanceAfter,
                batchNumber = mov.BatchNumber,
                expiryDate = mov.ExpiryDate,
                reference = mov.Reference,
                reason = mov.Reason,
                performedBy = mov.PerformedBy,
                dateTime = mov.DateTime
            });
        }

        [HttpGet("inventory/ledger")]
        [RequirePermission("canteen.inventory.stock_requests.view")]
        public async Task<IActionResult> GetInventoryLedger(
            [FromQuery] int? outletId = null,
            [FromQuery] string? movementType = null,
            [FromQuery] string? branch = null)
        {
            if (await EnsureViewAccessAsync() is { } deny) return deny;
            var branchFilter = ResolveBranchFilter(branch);

            var query = _context.CanteenStockMovements.AsNoTracking()
                .Include(m => m.Item)
                .AsQueryable();

            if (outletId.HasValue) query = query.Where(m => m.OutletId == outletId.Value);
            if (!string.IsNullOrWhiteSpace(movementType) && !movementType.Equals("ALL", StringComparison.OrdinalIgnoreCase))
                query = query.Where(m => m.MovementType.ToLower() == movementType.Trim().ToLower());

            var list = (await query.OrderByDescending(m => m.DateTime).Take(300).ToListAsync())
                .Where(m => MatchesBranch(m.BranchName, branchFilter))
                .Select(m => new
                {
                    movementId = m.MovementId,
                    itemId = m.ItemId,
                    outletId = m.OutletId,
                    itemCode = m.Item?.ItemCode,
                    ingredientName = m.Item?.IngredientName ?? string.Empty,
                    unit = m.Item?.Unit ?? string.Empty,
                    movementType = m.MovementType,
                    quantity = m.Quantity,
                    balanceAfter = m.BalanceAfter,
                    batchNumber = m.BatchNumber,
                    expiryDate = m.ExpiryDate,
                    reference = m.Reference,
                    reason = m.Reason,
                    performedBy = m.PerformedBy,
                    dateTime = m.DateTime
                });

            return Ok(list);
        }

        [HttpGet("inventory/batches")]
        [RequirePermission("canteen.inventory.stock_requests.view")]
        public async Task<IActionResult> GetExpiringBatches([FromQuery] int? outletId = null, [FromQuery] int maxDays = 14, [FromQuery] string? branch = null)
        {
            if (await EnsureViewAccessAsync() is { } deny) return deny;
            var branchFilter = ResolveBranchFilter(branch);
            var today = DateTime.UtcNow.Date;

            var list = (await _context.CanteenInventoryItems.AsNoTracking()
                .Include(i => i.Outlet)
                .Where(i => !i.IsDeleted && i.ExpiryDate != null)
                .ToListAsync())
                .Where(i => MatchesBranch(i.BranchName, branchFilter) && (!outletId.HasValue || i.OutletId == outletId.Value))
                .Select(i =>
                {
                    var days = (int)Math.Floor((i.ExpiryDate!.Value.Date - today).TotalDays);
                    return new
                    {
                        itemId = i.ItemId,
                        id = i.ItemId,
                        itemCode = i.ItemCode,
                        ingredientName = i.IngredientName,
                        category = i.Category,
                        outletId = i.OutletId,
                        outletName = i.Outlet?.Name,
                        availableQuantity = i.AvailableQuantity,
                        unit = i.Unit,
                        reorderLevel = i.ReorderLevel,
                        batchNumber = i.BatchNumber,
                        expiryDate = i.ExpiryDate,
                        daysToExpiry = days
                    };
                })
                .Where(x => x.daysToExpiry <= maxDays)
                .OrderBy(x => x.daysToExpiry)
                .ToList();

            return Ok(list);
        }

        [HttpGet("inventory/stock-requests")]
        [RequirePermission("canteen.inventory.stock_requests.view")]
        public async Task<IActionResult> GetStockRequests([FromQuery] int? outletId = null, [FromQuery] string? status = null, [FromQuery] string? branch = null)
        {
            if (await EnsureViewAccessAsync() is { } deny) return deny;
            var branchFilter = ResolveBranchFilter(branch);
            var outlets = await _context.CanteenOutlets.AsNoTracking().Where(o => !o.IsDeleted).ToListAsync();

            var query = _context.CanteenStockRequests.AsNoTracking().Where(r => !r.IsDeleted);
            if (outletId.HasValue) query = query.Where(r => r.OutletId == outletId.Value);
            if (!string.IsNullOrWhiteSpace(status) && !status.Equals("ALL", StringComparison.OrdinalIgnoreCase))
                query = query.Where(r => r.Status.ToLower() == status.Trim().ToLower());

            var list = (await query.OrderByDescending(r => r.CreatedAt).ToListAsync())
                .Where(r => MatchesBranch(r.BranchName, branchFilter))
                .Select(r => MapStockRequest(r, outlets));

            return Ok(list);
        }

        [HttpPost("inventory/stock-requests")]
        [RequirePermission("canteen.inventory.stock_requests.create")]
        public async Task<IActionResult> CreateStockRequest([FromBody] CreateCanteenStockRequestDto dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            if (!ModelState.IsValid) return BadRequest(ModelState);
            if (dto.RequestedQuantity <= 0)
                return BadRequest(new { message = "Requested quantity must be greater than zero." });

            var outlet = await _context.CanteenOutlets.AsNoTracking().FirstOrDefaultAsync(o => o.OutletId == dto.OutletId && !o.IsDeleted);
            var (branchId, branchName) = await ResolveBranchEntityAsync(dto.BranchName ?? outlet?.BranchName);

            var seq = await _context.CanteenStockRequests.CountAsync() + 1;
            var req = new CanteenStockRequest
            {
                RequestCode = $"REQ-{DateTime.UtcNow:yyyyMMdd}-{seq:D4}",
                OutletId = dto.OutletId,
                ItemId = dto.ItemId,
                ItemCode = dto.ItemCode?.Trim(),
                ItemName = dto.ItemName.Trim(),
                Category = (dto.Category ?? string.Empty).Trim(),
                RequestedQuantity = dto.RequestedQuantity,
                Unit = dto.Unit.Trim(),
                Urgency = dto.Urgency.Trim(),
                Status = "Pending Review",
                Notes = dto.Notes?.Trim(),
                RequiredByDate = dto.RequiredByDate,
                RequestedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow,
                BranchId = branchId,
                BranchName = branchName
            };
            _context.CanteenStockRequests.Add(req);
            await _context.SaveChangesAsync();

            var outlets = outlet != null ? new List<CanteenOutlet> { outlet } : new List<CanteenOutlet>();
            return Ok(MapStockRequest(req, outlets));
        }

        [HttpPut("inventory/stock-requests/{id:int}")]
        [RequirePermission("canteen.inventory.stock_requests.edit")]
        public async Task<IActionResult> UpdateStockRequest(int id, [FromBody] CreateCanteenStockRequestDto dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var req = await _context.CanteenStockRequests.FirstOrDefaultAsync(r => r.RequestId == id && !r.IsDeleted);
            if (req == null) return NotFound();
            if (!req.Status.StartsWith("Pending", StringComparison.OrdinalIgnoreCase))
                return BadRequest(new { message = "Only pending stock requests can be edited." });

            if (dto.RequestedQuantity > 0) req.RequestedQuantity = dto.RequestedQuantity;
            if (!string.IsNullOrWhiteSpace(dto.Urgency)) req.Urgency = dto.Urgency;
            if (dto.Notes != null) req.Notes = dto.Notes.Trim();
            if (dto.RequiredByDate.HasValue) req.RequiredByDate = dto.RequiredByDate;
            req.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            var outlets = await _context.CanteenOutlets.AsNoTracking().Where(o => !o.IsDeleted).ToListAsync();
            return Ok(MapStockRequest(req, outlets));
        }

        [HttpDelete("inventory/stock-requests/{id:int}")]
        [RequirePermission("canteen.inventory.stock_requests.delete")]
        public async Task<IActionResult> DeleteStockRequest(int id)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var req = await _context.CanteenStockRequests.FirstOrDefaultAsync(r => r.RequestId == id && !r.IsDeleted);
            if (req == null) return NotFound();
            if (!req.Status.StartsWith("Pending", StringComparison.OrdinalIgnoreCase))
                return BadRequest(new { message = "Only pending stock requests can be cancelled." });

            req.IsDeleted = true;
            req.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true });
        }

        [HttpPatch("inventory/stock-requests/{id:int}/dispatch")]
        [RequirePermission("canteen.inventory.stock_requests.edit")]
        public async Task<IActionResult> DispatchStockRequest(int id, [FromBody] DispatchCanteenStockRequestDto? dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var req = await _context.CanteenStockRequests.FirstOrDefaultAsync(r => r.RequestId == id && !r.IsDeleted);
            if (req == null) return NotFound();
            if (!req.Status.StartsWith("Pending", StringComparison.OrdinalIgnoreCase))
                return BadRequest(new { message = "Stock request is not in Pending state." });

            req.IssuedQuantity = dto?.IssuedQuantity ?? req.RequestedQuantity;
            req.AdminNotes = dto?.AdminNotes?.Trim();
            req.Status = "Dispatched";
            req.DispatchedBy = GetUserName();
            req.DispatchedAt = DateTime.UtcNow;
            req.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            var outlets = await _context.CanteenOutlets.AsNoTracking().Where(o => !o.IsDeleted).ToListAsync();
            return Ok(MapStockRequest(req, outlets));
        }

        [HttpPatch("inventory/stock-requests/{id:int}/received")]
        [RequirePermission("canteen.inventory.stock_requests.edit")]
        public async Task<IActionResult> ReceiveStockRequest(int id, [FromBody] ReceiveCanteenStockRequestDto? dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var req = await _context.CanteenStockRequests.FirstOrDefaultAsync(r => r.RequestId == id && !r.IsDeleted);
            if (req == null) return NotFound();
            if (req.Status.Equals("Received", StringComparison.OrdinalIgnoreCase) ||
                req.Status.Equals("Rejected", StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(new { message = $"Stock request is already {req.Status}." });
            }

            var receivedQty = dto?.ReceivedQuantity ?? req.IssuedQuantity ?? req.RequestedQuantity;
            if (receivedQty <= 0)
                return BadRequest(new { message = "Received quantity must be greater than zero." });

            req.IssuedQuantity = receivedQty;
            req.Status = "Received";
            req.ReceivedBy = GetUserName();
            req.ReceivedAt = DateTime.UtcNow;
            if (!string.IsNullOrWhiteSpace(dto?.Remarks)) req.AdminNotes = dto.Remarks.Trim();
            req.UpdatedAt = DateTime.UtcNow;

            // Increment or create outlet inventory item & log Stock In movement
            CanteenInventoryItem? invItem = null;
            if (req.ItemId.HasValue)
            {
                invItem = await _context.CanteenInventoryItems.FirstOrDefaultAsync(i => i.ItemId == req.ItemId.Value && !i.IsDeleted);
            }
            invItem ??= await _context.CanteenInventoryItems.FirstOrDefaultAsync(i =>
                !i.IsDeleted && i.OutletId == req.OutletId && i.IngredientName.ToLower() == req.ItemName.ToLower());

            if (invItem == null)
            {
                var nextIdx = await _context.CanteenInventoryItems.CountAsync() + 1;
                invItem = new CanteenInventoryItem
                {
                    OutletId = req.OutletId,
                    StoreType = "Kitchen",
                    ItemCode = !string.IsNullOrWhiteSpace(req.ItemCode) ? req.ItemCode : $"ING-{nextIdx:D4}",
                    IngredientName = req.ItemName,
                    Category = req.Category,
                    AvailableQuantity = 0,
                    Unit = req.Unit,
                    ReorderLevel = 0,
                    BranchId = req.BranchId,
                    BranchName = req.BranchName,
                    CreatedAt = DateTime.UtcNow
                };
                _context.CanteenInventoryItems.Add(invItem);
                await _context.SaveChangesAsync();
            }

            invItem.AvailableQuantity += receivedQty;
            invItem.Status = ComputeInventoryStatus(invItem.AvailableQuantity, invItem.ReorderLevel);
            invItem.UpdatedAt = DateTime.UtcNow;

            _context.CanteenStockMovements.Add(new CanteenStockMovement
            {
                ItemId = invItem.ItemId,
                OutletId = invItem.OutletId,
                MovementType = "Stock In",
                Quantity = receivedQty,
                BalanceAfter = invItem.AvailableQuantity,
                Reference = $"INDENT-RECV-{req.RequestCode}",
                Reason = string.IsNullOrWhiteSpace(dto?.Remarks) ? $"Requisition receipt ({req.RequestCode})" : dto.Remarks.Trim(),
                PerformedBy = GetUserName(),
                DateTime = DateTime.UtcNow,
                BranchId = invItem.BranchId,
                BranchName = invItem.BranchName
            });

            await _context.SaveChangesAsync();
            var outlets = await _context.CanteenOutlets.AsNoTracking().Where(o => !o.IsDeleted).ToListAsync();
            return Ok(MapStockRequest(req, outlets));
        }

        [HttpPatch("inventory/stock-requests/{id:int}/reject")]
        [RequirePermission("canteen.inventory.stock_requests.edit")]
        public async Task<IActionResult> RejectStockRequest(int id, [FromBody] RejectCanteenStockRequestDto dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            if (!ModelState.IsValid) return BadRequest(ModelState);
            var req = await _context.CanteenStockRequests.FirstOrDefaultAsync(r => r.RequestId == id && !r.IsDeleted);
            if (req == null) return NotFound();
            if (!req.Status.StartsWith("Pending", StringComparison.OrdinalIgnoreCase))
                return BadRequest(new { message = "Only pending stock requests can be rejected." });

            req.Status = "Rejected";
            req.RejectionReason = dto.Reason.Trim();
            req.AdminNotes = dto.Reason.Trim();
            req.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            var outlets = await _context.CanteenOutlets.AsNoTracking().Where(o => !o.IsDeleted).ToListAsync();
            return Ok(MapStockRequest(req, outlets));
        }

        // =========================================================
        // 8. FEEDBACK, REPORTS & SETTINGS
        // =========================================================

        [HttpGet("feedback")]
        [RequirePermission("canteen.admin.outlets_reports_settings.view")]
        public async Task<IActionResult> GetFeedback([FromQuery] string? status = null, [FromQuery] string? branch = null)
        {
            if (await EnsureViewAccessAsync() is { } deny) return deny;
            var branchFilter = ResolveBranchFilter(branch);

            var query = _context.CanteenFeedbacks.AsNoTracking().Where(f => !f.IsDeleted);
            if (!string.IsNullOrWhiteSpace(status) && !status.Equals("ALL", StringComparison.OrdinalIgnoreCase))
                query = query.Where(f => f.Status.ToLower() == status.Trim().ToLower());

            var list = (await query.OrderByDescending(f => f.CreatedAt).ToListAsync())
                .Where(f => MatchesBranch(f.BranchName, branchFilter));

            return Ok(list);
        }

        [HttpPost("feedback")]
        public async Task<IActionResult> CreateFeedback([FromBody] CreateCanteenFeedbackRequest dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            if (!ModelState.IsValid) return BadRequest(ModelState);
            var (branchId, branchName) = await ResolveBranchEntityAsync(dto.BranchName);

            var fb = new CanteenFeedback
            {
                OutletId = dto.OutletId,
                OrderCode = dto.OrderCode?.Trim(),
                CustomerName = dto.CustomerName.Trim(),
                CustomerRole = (dto.CustomerRole ?? string.Empty).Trim(),
                Rating = Math.Clamp(dto.Rating, 1, 5),
                Category = (dto.Category ?? string.Empty).Trim(),
                Subject = dto.Subject.Trim(),
                Message = dto.Message.Trim(),
                Status = "Open",
                BranchId = branchId,
                BranchName = branchName,
                CreatedAt = DateTime.UtcNow
            };
            _context.CanteenFeedbacks.Add(fb);
            await _context.SaveChangesAsync();
            return Ok(fb);
        }

        [HttpPost("feedback/{id:int}/resolve")]
        [RequirePermission("canteen.admin.outlets_reports_settings.edit")]
        public async Task<IActionResult> ResolveFeedback(int id, [FromBody] ResolveCanteenFeedbackRequest dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var fb = await _context.CanteenFeedbacks.FirstOrDefaultAsync(f => f.FeedbackId == id && !f.IsDeleted);
            if (fb == null) return NotFound();

            fb.Status = string.IsNullOrWhiteSpace(dto.Status) ? "Resolved" : dto.Status;
            fb.ResolutionNote = dto.ResolutionNote.Trim();
            fb.ResolvedBy = GetUserName();
            fb.ResolvedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(fb);
        }

        [HttpGet("reports/sales")]
        [RequirePermission("canteen.admin.outlets_reports_settings.view")]
        public async Task<IActionResult> GetSalesReport(
            [FromQuery] int? outletId = null,
            [FromQuery] DateTime? fromDate = null,
            [FromQuery] DateTime? toDate = null,
            [FromQuery] string? branch = null)
        {
            if (await EnsureViewAccessAsync() is { } deny) return deny;
            var branchFilter = ResolveBranchFilter(branch);

            var orders = (await _context.CanteenOrders.AsNoTracking()
                .Include(o => o.Items)
                .Include(o => o.Outlet)
                .Where(o => !o.IsDeleted)
                .OrderByDescending(o => o.OrderDate)
                .ToListAsync())
                .Where(o => MatchesBranch(o.BranchName, branchFilter) && (!outletId.HasValue || o.OutletId == outletId.Value));

            if (fromDate.HasValue) orders = orders.Where(o => o.OrderDate.Date >= fromDate.Value.Date);
            if (toDate.HasValue) orders = orders.Where(o => o.OrderDate.Date <= toDate.Value.Date);

            var orderList = orders.ToList();
            var validOrders = orderList.Where(o => o.Status != "Cancelled" && o.Status != "Refunded").ToList();

            var paymentBreakdown = validOrders
                .GroupBy(o => o.PaymentMethod)
                .Select(g => new { method = g.Key, count = g.Count(), amount = g.Sum(x => x.TotalAmount) })
                .ToList();

            var itemBreakdown = validOrders
                .SelectMany(o => o.Items)
                .GroupBy(i => new { i.MenuItemId, i.ItemName, i.CategoryName })
                .Select(g => new
                {
                    menuItemId = g.Key.MenuItemId,
                    itemName = g.Key.ItemName,
                    categoryName = g.Key.CategoryName ?? string.Empty,
                    quantitySold = g.Sum(x => x.Quantity),
                    totalSales = g.Sum(x => x.TotalPrice)
                })
                .OrderByDescending(x => x.totalSales)
                .ToList();

            var wastageMovements = (await _context.CanteenStockMovements.AsNoTracking()
                .Include(m => m.Item)
                .Where(m => m.MovementType == "Wastage")
                .OrderByDescending(m => m.DateTime)
                .ToListAsync())
                .Where(m => MatchesBranch(m.BranchName, branchFilter) && (!outletId.HasValue || m.OutletId == outletId.Value))
                .Take(50)
                .Select(m => new
                {
                    ingredientName = m.Item?.IngredientName ?? string.Empty,
                    quantity = m.Quantity,
                    unit = m.Item?.Unit ?? string.Empty,
                    reason = m.Reason,
                    performedBy = m.PerformedBy,
                    dateTime = m.DateTime
                })
                .ToList();

            return Ok(new
            {
                summary = new
                {
                    totalOrders = orderList.Count,
                    completedOrders = validOrders.Count(o => o.Status == "Collected" || o.Status == "Completed"),
                    cancelledOrders = orderList.Count(o => o.Status == "Cancelled" || o.Status == "Refunded"),
                    grossSubtotal = validOrders.Sum(o => o.Subtotal),
                    gstCollected = validOrders.Sum(o => o.TaxAmount),
                    packagingFees = validOrders.Sum(o => o.PackagingFee),
                    netRevenue = validOrders.Sum(o => o.TotalAmount),
                    averageOrderValue = validOrders.Count > 0 ? Math.Round(validOrders.Average(o => o.TotalAmount), 2) : 0m
                },
                paymentBreakdown,
                itemBreakdown,
                wastageMovements
            });
        }

        [HttpGet("settings")]
        [RequirePermission("canteen.admin.outlets_reports_settings.view")]
        public async Task<IActionResult> GetSettings([FromQuery] int? outletId = null, [FromQuery] string? branch = null)
        {
            if (await EnsureViewAccessAsync() is { } deny) return deny;
            var branchFilter = ResolveBranchFilter(branch);

            var all = (await _context.CanteenSettings.AsNoTracking().ToListAsync())
                .Where(s => MatchesBranch(s.BranchName, branchFilter))
                .ToList();

            var match = (outletId.HasValue ? all.FirstOrDefault(s => s.OutletId == outletId.Value) : null)
                        ?? all.FirstOrDefault(s => s.OutletId == null)
                        ?? all.FirstOrDefault();

            return Ok(match);
        }

        [HttpPut("settings")]
        [RequirePermission("canteen.admin.outlets_reports_settings.edit")]
        public async Task<IActionResult> UpdateSettings([FromBody] UpdateCanteenSettingsRequest dto)
        {
            if (await EnsureCanteenManageAccessAsync() is { } deny) return deny;
            var (branchId, branchName) = await ResolveBranchEntityAsync(dto.BranchName);

            var existing = await _context.CanteenSettings.FirstOrDefaultAsync(s => s.OutletId == dto.OutletId);
            if (existing == null)
            {
                existing = new CanteenSetting { OutletId = dto.OutletId, BranchId = branchId, BranchName = branchName };
                _context.CanteenSettings.Add(existing);
            }

            existing.GstPercentage = Math.Max(0, dto.GstPercentage);
            existing.PackagingFee = Math.Max(0, dto.PackagingFee);
            existing.AutoExpireUnpaidMinutes = Math.Max(1, dto.AutoExpireUnpaidMinutes);
            existing.PickupHoldMinutes = Math.Max(1, dto.PickupHoldMinutes);
            existing.CancellationPolicy = dto.CancellationPolicy ?? existing.CancellationPolicy ?? string.Empty;
            existing.UpiVpa = dto.UpiVpa?.Trim();
            existing.MerchantName = dto.MerchantName?.Trim();
            existing.AllowUpi = dto.AllowUpi;
            existing.AllowCards = dto.AllowCards;
            existing.AllowWallet = dto.AllowWallet;
            existing.AllowCash = dto.AllowCash;
            existing.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(existing);
        }

        // =========================================================
        // MAPPERS
        // =========================================================

        private static object MapOutlet(CanteenOutlet o) => new
        {
            outletId = o.OutletId,
            code = o.Code,
            name = o.Name,
            location = o.Location,
            openTime = o.OpenTime,
            closeTime = o.CloseTime,
            fssaiLicenseNo = o.FssaiLicenseNo,
            fssaiValidTill = o.FssaiValidTill,
            contactNumber = o.ContactNumber,
            status = o.Status,
            isOrderAcceptanceEnabled = o.IsOrderAcceptanceEnabled,
            workingDays = ParseStringList(o.WorkingDaysJson),
            assignedStaff = ParseStringList(o.AssignedStaffJson),
            branchName = o.BranchName,
            createdAt = o.CreatedAt
        };

        private static object MapCategory(CanteenCategory c) => new
        {
            categoryId = c.CategoryId,
            name = c.Name,
            description = c.Description,
            displayOrder = c.DisplayOrder,
            status = c.Status,
            branchName = c.BranchName
        };

        private static object MapMenuItem(CanteenMenuItem m) => new
        {
            menuItemId = m.MenuItemId,
            outletId = m.OutletId,
            outletName = m.Outlet?.Name,
            categoryId = m.CategoryId,
            categoryName = m.Category?.Name,
            code = m.Code,
            name = m.Name,
            description = m.Description,
            foodType = m.FoodType,
            price = m.Price,
            dailyCapacity = m.DailyCapacity,
            remainingCapacity = m.RemainingCapacity,
            availability = m.Availability,
            status = m.Status,
            publicationStatus = m.PublicationStatus,
            servingSize = m.ServingSize,
            calories = m.Calories,
            imageUrl = m.ImageUrl,
            allergens = ParseStringList(m.AllergensJson),
            workingDays = ParseStringList(m.WorkingDaysJson),
            startTime = m.StartTime,
            endTime = m.EndTime,
            historicalOrderCount = m.HistoricalOrderCount,
            branchName = m.BranchName
        };

        private static object MapOrder(CanteenOrder o) => new
        {
            orderId = o.OrderId,
            id = o.OrderId,
            orderCode = o.OrderCode,
            token = o.Token,
            outletId = o.OutletId,
            outletName = o.Outlet?.Name ?? string.Empty,
            orderType = o.OrderType,
            customerName = o.CustomerName,
            customerRole = o.CustomerRole,
            referenceNo = o.ReferenceNo,
            department = o.Department,
            customerPhone = o.CustomerPhone,
            customerEmail = o.CustomerEmail,
            subtotal = o.Subtotal,
            taxAmount = o.TaxAmount,
            packagingFee = o.PackagingFee,
            totalAmount = o.TotalAmount,
            paymentMethod = o.PaymentMethod,
            paymentStatus = o.PaymentStatus,
            status = o.Status,
            cancellationReason = o.CancellationReason,
            notes = o.Notes,
            prepStartedAt = o.PrepStartedAt,
            prepCompletedAt = o.PrepCompletedAt,
            prepDurationSeconds = o.PrepDurationSeconds,
            prepDurationFormatted = FormatDuration(o.PrepDurationSeconds),
            verifiedAt = o.VerifiedAt,
            verifiedBy = o.VerifiedBy,
            orderDate = o.OrderDate,
            branchName = o.BranchName,
            items = o.Items.Select(i => new
            {
                orderItemId = i.OrderItemId,
                menuItemId = i.MenuItemId,
                itemName = i.ItemName,
                categoryId = i.CategoryId,
                categoryName = i.CategoryName,
                variantName = i.VariantName,
                unitPrice = i.UnitPrice,
                quantity = i.Quantity,
                totalPrice = i.TotalPrice
            }),
            timeline = o.Timeline.OrderBy(t => t.Timestamp).Select(t => new
            {
                status = t.Status,
                note = t.Note,
                operatorName = t.OperatorName,
                timestamp = t.Timestamp
            })
        };

        private static object MapInventoryItem(CanteenInventoryItem i) => new
        {
            itemId = i.ItemId,
            id = i.ItemId,
            outletId = i.OutletId,
            outletName = i.Outlet?.Name ?? string.Empty,
            storeType = i.StoreType,
            itemCode = i.ItemCode,
            ingredientName = i.IngredientName,
            category = i.Category,
            availableQuantity = i.AvailableQuantity,
            unit = i.Unit,
            reorderLevel = i.ReorderLevel,
            costPerUnit = i.CostPerUnit,
            batchNumber = i.BatchNumber,
            expiryDate = i.ExpiryDate,
            supplierName = i.SupplierName,
            status = i.Status,
            branchName = i.BranchName,
            updatedAt = i.UpdatedAt
        };

        private static object MapStockRequest(CanteenStockRequest r, IEnumerable<CanteenOutlet> outlets) => new
        {
            requestId = r.RequestId,
            id = r.RequestId,
            requestCode = r.RequestCode,
            outletId = r.OutletId,
            outletName = outlets.FirstOrDefault(o => o.OutletId == r.OutletId)?.Name ?? string.Empty,
            itemId = r.ItemId,
            itemCode = r.ItemCode,
            itemName = r.ItemName,
            category = r.Category,
            requestedQuantity = r.RequestedQuantity,
            issuedQuantity = r.IssuedQuantity,
            unit = r.Unit,
            urgency = r.Urgency,
            status = r.Status,
            notes = r.Notes,
            adminNotes = r.AdminNotes,
            rejectionReason = r.RejectionReason,
            requiredByDate = r.RequiredByDate,
            requestedBy = r.RequestedBy,
            dispatchedBy = r.DispatchedBy,
            receivedBy = r.ReceivedBy,
            createdAt = r.CreatedAt,
            dispatchedAt = r.DispatchedAt,
            receivedAt = r.ReceivedAt
        };
    }
}
