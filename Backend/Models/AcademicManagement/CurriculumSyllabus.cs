using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Finbuckle.MultiTenant;

namespace SMS.Api.Models.AcademicManagement
{
    [MultiTenant]
    [Table("curriculum_syllabi")]
    public class CurriculumSyllabus
    {
        [Key]
        public int Id { get; set; }

        [Required]
        [MaxLength(200)]
        public string Title { get; set; } = string.Empty;

        [Required]
        [MaxLength(60)]
        public string ClassName { get; set; } = string.Empty;

        [MaxLength(40)]
        public string SectionName { get; set; } = string.Empty;

        [Required]
        [MaxLength(120)]
        public string SubjectName { get; set; } = string.Empty;

        [Required]
        [MaxLength(40)]
        public string AcademicYear { get; set; } = string.Empty;

        [MaxLength(100)]
        public string BranchName { get; set; } = string.Empty;

        [MaxLength(60)]
        public string Board { get; set; } = string.Empty;

        [MaxLength(60)]
        public string Term { get; set; } = string.Empty;

        public string? Description { get; set; }

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = "Published";

        public int TotalUnits { get; set; }
        public int CompletedUnits { get; set; }

        [MaxLength(120)]
        public string? CreatedByName { get; set; }

        [MaxLength(60)]
        public string? CreatedByRole { get; set; }

        [MaxLength(120)]
        public string? CreatedByUserId { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? UpdatedAt { get; set; }

        public ICollection<CurriculumUnit> Units { get; set; } = new List<CurriculumUnit>();
    }

    [MultiTenant]
    [Table("curriculum_units")]
    public class CurriculumUnit
    {
        [Key]
        public int Id { get; set; }

        [Required]
        public int SyllabusId { get; set; }

        [ForeignKey(nameof(SyllabusId))]
        public CurriculumSyllabus Syllabus { get; set; } = null!;

        public int UnitNumber { get; set; } = 1;

        [Required]
        [MaxLength(200)]
        public string UnitTitle { get; set; } = string.Empty;

        public string? Topics { get; set; }

        public string? LearningObjectives { get; set; }

        public string? ReferenceMaterials { get; set; }

        public int EstimatedHours { get; set; } = 4;

        [MaxLength(40)]
        public string? TargetMonth { get; set; }

        [Required]
        [MaxLength(30)]
        public string CompletionStatus { get; set; } = "Pending";

        public DateTime? CompletedDate { get; set; }

        public int DisplayOrder { get; set; }
    }
}
