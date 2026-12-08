using System;

namespace SMS.Api.Helpers;

public static class PediatricGrowthHelper
{
    public static decimal ComputeBmi(decimal heightCm, decimal weightKg)
    {
        if (heightCm <= 0 || weightKg <= 0) return 0;
        var heightM = heightCm / 100m;
        return Math.Round(weightKg / (heightM * heightM), 2);
    }

    /// <summary>
    /// Classifies BMI using age- and sex-specific pediatric BMI-for-age percentile approximations
    /// (aligned with WHO/CDC 5th, 85th, and 95th percentile curves) for children/adolescents under 20,
    /// and standard adult BMI thresholds for adults (20+ or staff).
    /// </summary>
    public static string ClassifyGrowthReference(decimal bmi, DateTime? dateOfBirth, string? gender, DateTime? referenceDate = null, bool isStaff = false)
    {
        if (bmi <= 0) return "Not Assessed";

        if (isStaff || !dateOfBirth.HasValue)
        {
            if (bmi < 18.5m) return "Underweight (Adult Reference)";
            if (bmi < 25.0m) return "Healthy Weight (Adult Reference)";
            if (bmi < 30.0m) return "Overweight (Adult Reference)";
            return "Obesity Range (Adult Reference)";
        }

        var asOf = referenceDate ?? DateTime.UtcNow;
        var ageYears = (asOf - dateOfBirth.Value).TotalDays / 365.2425;
        if (ageYears >= 20.0)
        {
            if (bmi < 18.5m) return "Underweight (Adult Reference)";
            if (bmi < 25.0m) return "Healthy Weight (Adult Reference)";
            if (bmi < 30.0m) return "Overweight (Adult Reference)";
            return "Obesity Range (Adult Reference)";
        }

        var clampedAge = Math.Max(2.0, Math.Min(19.5, ageYears));
        var isFemale = (gender ?? "").Trim().StartsWith("F", StringComparison.OrdinalIgnoreCase);

        // Age- & sex-specific 5th, 85th, and 95th BMI-for-age reference thresholds (CDC/WHO curve approximation)
        var (p5, p85, p95) = GetPediatricBmiCutoffs(clampedAge, isFemale);

        if (bmi < p5) return "Below 5th Percentile (Pediatric Underweight)";
        if (bmi < p85) return "5th–85th Percentile (Healthy Pediatric Growth)";
        if (bmi < p95) return "85th–95th Percentile (Pediatric Overweight Risk)";
        return "Above 95th Percentile (Pediatric High BMI)";
    }

    private static (decimal p5, decimal p85, decimal p95) GetPediatricBmiCutoffs(double ageYears, bool isFemale)
    {
        // Adiposity rebound dips around age 5-6, then rises steadily through adolescence.
        // Boys and girls have distinct trajectories during puberty (10-18y).
        double p5;
        double p85;
        double p95;

        if (ageYears <= 6.0)
        {
            var t = (ageYears - 2.0) / 4.0;
            p5 = 14.7 - 0.9 * t;
            p85 = 18.1 - 1.0 * t;
            p95 = 19.3 - 0.8 * t;
        }
        else if (ageYears <= 12.0)
        {
            var t = (ageYears - 6.0) / 6.0;
            p5 = 13.8 + (isFemale ? 1.2 : 1.1) * t;
            p85 = 17.1 + (isFemale ? 4.4 : 4.0) * t;
            p95 = 18.5 + (isFemale ? 6.4 : 5.9) * t;
        }
        else
        {
            var t = (ageYears - 12.0) / 7.5;
            p5 = (isFemale ? 15.0 : 14.9) + (isFemale ? 2.6 : 3.2) * t;
            p85 = (isFemale ? 21.5 : 21.1) + (isFemale ? 4.6 : 5.2) * t;
            p95 = (isFemale ? 24.9 : 24.4) + (isFemale ? 6.1 : 5.6) * t;
        }

        return (Math.Round((decimal)p5, 2), Math.Round((decimal)p85, 2), Math.Round((decimal)p95, 2));
    }
}
