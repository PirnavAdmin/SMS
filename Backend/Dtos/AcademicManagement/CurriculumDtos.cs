using System.ComponentModel.DataAnnotations;

namespace SMS.Api.Dtos.AcademicManagement
{
    public class CurriculumUnitDto
    {
        public int Id { get; set; }
        public int SyllabusId { get; set; }
        public int UnitNumber { get; set; }
        public string UnitTitle { get; set; } = string.Empty;
        public string? Topics { get; set; }
        public string? LearningObjectives { get; set; }
        public string? ReferenceMaterials { get; set; }
        public int EstimatedHours { get; set; }
        public string? TargetMonth { get; set; }
        public string CompletionStatus { get; set; } = "Pending";
        public DateTime? CompletedDate { get; set; }
        public int DisplayOrder { get; set; }
    }

    public class CurriculumSyllabusDto
    {
        public int Id { get; set; }
        public string Title { get; set; } = string.Empty;
        public string ClassName { get; set; } = string.Empty;
        public string SectionName { get; set; } = string.Empty;
        public string SubjectName { get; set; } = string.Empty;
        public string AcademicYear { get; set; } = string.Empty;
        public string BranchName { get; set; } = string.Empty;
        public string Board { get; set; } = string.Empty;
        public string Term { get; set; } = string.Empty;
        public string? Description { get; set; }
        public string Status { get; set; } = "Published";
        public int TotalUnits { get; set; }
        public int CompletedUnits { get; set; }
        public string? CreatedByName { get; set; }
        public string? CreatedByRole { get; set; }
        public string? CreatedByUserId { get; set; }
        public DateTime CreatedAt { get; set; }
        public DateTime? UpdatedAt { get; set; }
        public List<CurriculumUnitDto> Units { get; set; } = new();
    }

    public class CurriculumUnitInputDto
    {
        public int? Id { get; set; }

        [Range(1, 100, ErrorMessage = "Unit number must be between 1 and 100.")]
        public int UnitNumber { get; set; } = 1;

        [Required(ErrorMessage = "Unit title is required.")]
        [StringLength(200, MinimumLength = 2, ErrorMessage = "Unit title must be between 2 and 200 characters.")]
        public string UnitTitle { get; set; } = string.Empty;

        [StringLength(2000, ErrorMessage = "Topics cannot exceed 2000 characters.")]
        public string? Topics { get; set; }

        [StringLength(2000, ErrorMessage = "Learning objectives cannot exceed 2000 characters.")]
        public string? LearningObjectives { get; set; }

        [StringLength(1000, ErrorMessage = "Reference materials cannot exceed 1000 characters.")]
        public string? ReferenceMaterials { get; set; }

        [Range(1, 500, ErrorMessage = "Estimated hours must be between 1 and 500.")]
        public int EstimatedHours { get; set; } = 4;

        [StringLength(40, ErrorMessage = "Target month cannot exceed 40 characters.")]
        public string? TargetMonth { get; set; }

        [MaxLength(30)]
        public string CompletionStatus { get; set; } = "Pending";

        public int DisplayOrder { get; set; }
    }

    public class CurriculumUpsertRequest
    {
        [Required(ErrorMessage = "Syllabus title is required.")]
        [StringLength(200, MinimumLength = 3, ErrorMessage = "Syllabus title must be between 3 and 200 characters.")]
        public string Title { get; set; } = string.Empty;

        [Required(ErrorMessage = "Class is required.")]
        [MaxLength(60)]
        public string ClassName { get; set; } = string.Empty;

        [MaxLength(40)]
        public string SectionName { get; set; } = string.Empty;

        [Required(ErrorMessage = "Subject is required.")]
        [MaxLength(120)]
        public string SubjectName { get; set; } = string.Empty;

        [Required(ErrorMessage = "Academic year is required.")]
        [StringLength(40, MinimumLength = 2, ErrorMessage = "Academic year must be between 2 and 40 characters.")]
        public string AcademicYear { get; set; } = string.Empty;

        [MaxLength(100)]
        public string BranchName { get; set; } = string.Empty;

        [MaxLength(60)]
        public string Board { get; set; } = string.Empty;

        [MaxLength(60)]
        public string Term { get; set; } = string.Empty;

        [StringLength(1000, ErrorMessage = "Description cannot exceed 1000 characters.")]
        public string? Description { get; set; }

        [MaxLength(30)]
        public string Status { get; set; } = "Published";

        [Required(ErrorMessage = "At least one curriculum unit is required.")]
        [MinLength(1, ErrorMessage = "Please add at least one curriculum unit.")]
        public List<CurriculumUnitInputDto> Units { get; set; } = new();
    }

    public class UpdateUnitStatusRequest
    {
        [Required]
        [MaxLength(30)]
        public string CompletionStatus { get; set; } = "Pending";
    }

    public class CurriculumOptionsDto
    {
        public List<string> Classes { get; set; } = new();
        public List<string> Sections { get; set; } = new();
        public List<string> Subjects { get; set; } = new();
        public List<string> AcademicYears { get; set; } = new();
        public List<string> Branches { get; set; } = new();
        public List<string> Boards { get; set; } = new();
        public List<string> Terms { get; set; } = new();
    }
}
