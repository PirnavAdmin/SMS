using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;

namespace SMS.Api.Services.Health;

public sealed class AgeBandVitalThreshold
{
    public string BandName { get; set; } = string.Empty;
    public double MinAgeYears { get; set; }
    public double MaxAgeYears { get; set; }
    public decimal MaxTempC { get; set; } = 37.8m;
    public decimal MinTempC { get; set; } = 35.5m;
    public int MinSystolic { get; set; } = 80;
    public int MaxSystolic { get; set; } = 130;
    public int MinDiastolic { get; set; } = 50;
    public int MaxDiastolic { get; set; } = 85;
    public int MinPulseBpm { get; set; } = 60;
    public int MaxPulseBpm { get; set; } = 120;
    public int MinSpo2 { get; set; } = 94;
}

public static class HealthClinicalSafetyService
{
    public const string DoctorReviewNotice =
        "Clinical vital thresholds must be reviewed and approved by a qualified doctor before enabling.";

    // Common allergy-to-medicine cross-check groups (configurable/extensible)
    private static readonly Dictionary<string, string[]> AllergySynonyms = new(StringComparer.OrdinalIgnoreCase)
    {
        ["penicillin"] = new[] { "penicillin", "amoxicillin", "ampicillin", "augmentin", "piperacillin" },
        ["nsaid"] = new[] { "ibuprofen", "naproxen", "diclofenac", "aspirin", "ketorolac", "mefenamic" },
        ["ibuprofen"] = new[] { "ibuprofen", "brufen", "advil", "combiflam" },
        ["aspirin"] = new[] { "aspirin", "ecosprin", "disprin" },
        ["paracetamol"] = new[] { "paracetamol", "acetaminophen", "crocin", "dolo", "calpol" },
        ["acetaminophen"] = new[] { "paracetamol", "acetaminophen", "crocin", "dolo", "calpol" },
        ["sulfa"] = new[] { "sulfamethoxazole", "cotrimoxazole", "bactrim", "septran", "sulfa" },
        ["cephalosporin"] = new[] { "cefixime", "ceftriaxone", "cephalexin", "cefuroxime" },
    };

    public static List<string> CheckAllergyConflicts(string? knownAllergies, IEnumerable<string?> medicineNames)
    {
        var conflicts = new List<string>();
        if (string.IsNullOrWhiteSpace(knownAllergies)) return conflicts;

        var allergyTokens = knownAllergies
            .Split(new[] { ',', ';', '/', '\n', '|' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(t => t.Length >= 3 && !t.Equals("none", StringComparison.OrdinalIgnoreCase))
            .ToList();

        foreach (var medRaw in medicineNames.Where(m => !string.IsNullOrWhiteSpace(m)))
        {
            var med = medRaw!.Trim();
            foreach (var allergy in allergyTokens)
            {
                if (med.Contains(allergy, StringComparison.OrdinalIgnoreCase) ||
                    allergy.Contains(med, StringComparison.OrdinalIgnoreCase))
                {
                    conflicts.Add($"Medicine '{med}' matches recorded allergy '{allergy}'.");
                    continue;
                }

                foreach (var kvp in AllergySynonyms)
                {
                    if (allergy.Contains(kvp.Key, StringComparison.OrdinalIgnoreCase) &&
                        kvp.Value.Any(syn => med.Contains(syn, StringComparison.OrdinalIgnoreCase)))
                    {
                        conflicts.Add($"Medicine '{med}' is in allergy group '{kvp.Key}' (recorded allergy: '{allergy}').");
                    }
                }
            }
        }

        return conflicts.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    }

    public static List<AgeBandVitalThreshold> GetDefaultThresholds() => new()
    {
        new() { BandName = "Early Childhood (3-5y)", MinAgeYears = 0, MaxAgeYears = 6, MaxTempC = 37.8m, MinTempC = 35.5m, MinSystolic = 80, MaxSystolic = 115, MinDiastolic = 50, MaxDiastolic = 75, MinPulseBpm = 80, MaxPulseBpm = 130, MinSpo2 = 95 },
        new() { BandName = "Primary School (6-11y)", MinAgeYears = 6, MaxAgeYears = 12, MaxTempC = 37.8m, MinTempC = 35.5m, MinSystolic = 85, MaxSystolic = 120, MinDiastolic = 55, MaxDiastolic = 80, MinPulseBpm = 70, MaxPulseBpm = 115, MinSpo2 = 95 },
        new() { BandName = "Adolescent (12-18y)", MinAgeYears = 12, MaxAgeYears = 19, MaxTempC = 37.8m, MinTempC = 35.5m, MinSystolic = 90, MaxSystolic = 130, MinDiastolic = 60, MaxDiastolic = 85, MinPulseBpm = 60, MaxPulseBpm = 105, MinSpo2 = 95 },
        new() { BandName = "Adult / Staff (19+y)", MinAgeYears = 19, MaxAgeYears = 120, MaxTempC = 37.8m, MinTempC = 35.5m, MinSystolic = 90, MaxSystolic = 140, MinDiastolic = 60, MaxDiastolic = 90, MinPulseBpm = 55, MaxPulseBpm = 100, MinSpo2 = 94 },
    };

    public static List<string> EvaluateAbnormalVitals(
        double ageYears,
        decimal? temperatureC,
        int? systolic,
        int? diastolic,
        int? pulseBpm,
        int? spo2,
        string? customThresholdsJson = null)
    {
        List<AgeBandVitalThreshold>? bands = null;
        if (!string.IsNullOrWhiteSpace(customThresholdsJson))
        {
            try
            {
                bands = JsonSerializer.Deserialize<List<AgeBandVitalThreshold>>(
                    customThresholdsJson,
                    new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
            }
            catch
            {
                bands = null;
            }
        }

        bands ??= GetDefaultThresholds();
        var band = bands.FirstOrDefault(b => ageYears >= b.MinAgeYears && ageYears < b.MaxAgeYears)
                   ?? bands.Last();

        var alerts = new List<string>();
        if (temperatureC.HasValue)
        {
            if (temperatureC.Value > band.MaxTempC)
                alerts.Add($"Fever alert ({band.BandName}): Temperature {temperatureC.Value}°C > {band.MaxTempC}°C.");
            else if (temperatureC.Value < band.MinTempC)
                alerts.Add($"Low temperature ({band.BandName}): {temperatureC.Value}°C < {band.MinTempC}°C.");
        }
        if (systolic.HasValue && (systolic.Value < band.MinSystolic || systolic.Value > band.MaxSystolic))
            alerts.Add($"Abnormal systolic BP ({band.BandName}): {systolic.Value} mmHg (expected {band.MinSystolic}-{band.MaxSystolic}).");
        if (diastolic.HasValue && (diastolic.Value < band.MinDiastolic || diastolic.Value > band.MaxDiastolic))
            alerts.Add($"Abnormal diastolic BP ({band.BandName}): {diastolic.Value} mmHg (expected {band.MinDiastolic}-{band.MaxDiastolic}).");
        if (pulseBpm.HasValue && (pulseBpm.Value < band.MinPulseBpm || pulseBpm.Value > band.MaxPulseBpm))
            alerts.Add($"Abnormal pulse ({band.BandName}): {pulseBpm.Value} bpm (expected {band.MinPulseBpm}-{band.MaxPulseBpm}).");
        if (spo2.HasValue && spo2.Value < band.MinSpo2)
            alerts.Add($"Low SpO2 ({band.BandName}): {spo2.Value}% < {band.MinSpo2}%.");

        return alerts;
    }
}
