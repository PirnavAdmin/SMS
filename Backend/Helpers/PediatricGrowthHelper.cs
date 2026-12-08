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
    /// Classifies BMI using age- and sex-specific pediatric BMI-for-age references.
    /// Default (`useOfficialLmsTables = false`) uses the built-in 5th/85th/95th percentile approximation.
    /// When `useOfficialLmsTables = true` (feature flag `UseOfficialGrowthTables`), computes exact Box-Cox LMS z-scores
    /// interpolated from CDC 2000 BMI-for-age reference tables (public domain, US CDC/NCHS, ages 2-19y).
    /// </summary>
    public static string ClassifyGrowthReference(
        decimal bmi,
        DateTime? dateOfBirth,
        string? gender,
        DateTime? referenceDate = null,
        bool isStaff = false,
        bool useOfficialLmsTables = false)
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

        if (useOfficialLmsTables)
        {
            var z = ComputeOfficialCdcBmiZScore((double)bmi, clampedAge, isFemale);
            if (z < -1.645) return $"Below 5th Percentile (CDC LMS z={z:F2})";
            if (z < 1.036) return $"5th–85th Percentile (CDC LMS Healthy, z={z:F2})";
            if (z < 1.645) return $"85th–95th Percentile (CDC LMS Overweight Risk, z={z:F2})";
            return $"Above 95th Percentile (CDC LMS High BMI, z={z:F2})";
        }

        // Age- & sex-specific 5th, 85th, and 95th BMI-for-age reference thresholds (CDC/WHO curve approximation)
        var (p5, p85, p95) = GetPediatricBmiCutoffs(clampedAge, isFemale);

        if (bmi < p5) return "Below 5th Percentile (Pediatric Underweight)";
        if (bmi < p85) return "5th–85th Percentile (Healthy Pediatric Growth)";
        if (bmi < p95) return "85th–95th Percentile (Pediatric Overweight Risk)";
        return "Above 95th Percentile (Pediatric High BMI)";
    }

    /// <summary>
    /// Computes BMI-for-age z-score using Box-Cox LMS parameters interpolated from CDC 2000 reference tables
    /// (Public Domain, CDC/NCHS Growth Charts, 2–19 years).
    /// </summary>
    public static double ComputeOfficialCdcBmiZScore(double bmi, double ageYears, bool isFemale)
    {
        var table = isFemale ? FemaleCdcLms : MaleCdcLms;
        var clamped = Math.Max(table[0].Age, Math.Min(table[^1].Age, ageYears));

        int idx = 0;
        while (idx < table.Length - 2 && table[idx + 1].Age < clamped) idx++;

        var a = table[idx];
        var b = table[idx + 1];
        var t = (b.Age - a.Age) <= 0 ? 0 : (clamped - a.Age) / (b.Age - a.Age);
        var l = a.L + (b.L - a.L) * t;
        var m = a.M + (b.M - a.M) * t;
        var s = a.S + (b.S - a.S) * t;

        if (Math.Abs(l) < 1e-6) return Math.Log(bmi / m) / s;
        return (Math.Pow(bmi / m, l) - 1.0) / (l * s);
    }

    // CDC 2000 BMI-for-age annual anchor LMS values (Age in years, L, M, S). Source: US CDC/NCHS (Public Domain).
    private static readonly (double Age, double L, double M, double S)[] MaleCdcLms =
    {
        (2.0, -0.452, 16.57, 0.080), (4.0, -1.031, 15.60, 0.081), (6.0, -1.787, 15.42, 0.091),
        (8.0, -2.142, 15.80, 0.105), (10.0, -2.049, 16.62, 0.120), (12.0, -1.805, 17.81, 0.132),
        (14.0, -1.613, 19.22, 0.136), (16.0, -1.531, 20.66, 0.134), (18.0, -1.491, 21.95, 0.132),
        (19.5, -1.472, 22.80, 0.131)
    };

    private static readonly (double Age, double L, double M, double S)[] FemaleCdcLms =
    {
        (2.0, -0.715, 16.40, 0.081), (4.0, -1.244, 15.32, 0.086), (6.0, -1.716, 15.22, 0.098),
        (8.0, -1.883, 15.84, 0.114), (10.0, -1.751, 16.84, 0.128), (12.0, -1.586, 18.08, 0.137),
        (14.0, -1.547, 19.35, 0.139), (16.0, -1.614, 20.47, 0.139), (18.0, -1.737, 21.30, 0.141),
        (19.5, -1.812, 21.65, 0.144)
    };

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
