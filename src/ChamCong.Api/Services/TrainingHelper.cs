using System.Text.Json;

namespace ChamCong.Api.Services;

public class TrainingTargetDto
{
    public int? DepartmentId { get; set; }
    public int? PositionId { get; set; }
}

public class TrainingOptionDto
{
    public string Key { get; set; } = "";
    public string Text { get; set; } = "";
}

public static class TrainingHelper
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    public static bool MatchesTarget(int? targetDeptId, int? targetPosId, int? empDeptId, int? empPosId)
    {
        if (targetDeptId == null && targetPosId == null) return true;
        if (empDeptId != null && targetDeptId == empDeptId && targetPosId == null) return true;
        if (empPosId != null && targetDeptId == null && targetPosId == empPosId) return true;
        if (empDeptId != null && empPosId != null && targetDeptId == empDeptId && targetPosId == empPosId) return true;
        return false;
    }

    public static bool MatchesAnyTarget(IEnumerable<(int? DepartmentId, int? PositionId)> targets, int? empDeptId, int? empPosId)
        => targets.Any(t => MatchesTarget(t.DepartmentId, t.PositionId, empDeptId, empPosId));

    public static List<TrainingOptionDto> ParseOptions(string? optionsJson)
    {
        if (string.IsNullOrWhiteSpace(optionsJson)) return new();
        try
        {
            return JsonSerializer.Deserialize<List<TrainingOptionDto>>(optionsJson, JsonOpts) ?? new();
        }
        catch
        {
            return new();
        }
    }

    public static string SerializeOptions(IEnumerable<TrainingOptionDto> options)
        => JsonSerializer.Serialize(options, JsonOpts);

    public static List<(int? DepartmentId, int? PositionId)> DeduplicateTargets(
        IEnumerable<TrainingTargetDto>? targets,
        int? lockedDepartmentId)
    {
        var list = (targets ?? Enumerable.Empty<TrainingTargetDto>())
            .Select(t => (
                DepartmentId: lockedDepartmentId ?? (t.DepartmentId is > 0 ? t.DepartmentId : null),
                PositionId: t.PositionId is > 0 ? t.PositionId : null
            ))
            .Distinct()
            .ToList();

        if (list.Count == 0)
        {
            list.Add((lockedDepartmentId, null));
        }

        return list;
    }
}
