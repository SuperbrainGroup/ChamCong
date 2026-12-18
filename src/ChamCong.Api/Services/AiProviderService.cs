using System.Diagnostics;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;

namespace ChamCong.Api.Services;

public record AiChatTurn(string Role, string Content);

public record AiModelProbeResult(
    bool Success,
    string? Provider,
    string? ProviderLabel,
    string? Model,
    int LatencyMs,
    string Message,
    List<string>? TestedModels = null);

public record AiChatResponse(
    bool Success,
    string? Reply,
    string? Provider,
    string? Model,
    string? ErrorMessage);

public interface IAiProviderService
{
    Task<AiModelProbeResult> TestAndDetectModelAsync(string apiKey, CancellationToken ct = default);
    Task<AiChatResponse> ChatWithContextAsync(
        string apiKey,
        string? preferredProvider,
        string? preferredModel,
        string systemPrompt,
        string userMessage,
        IReadOnlyList<AiChatTurn>? history,
        CancellationToken ct = default);
}

/// <summary>
/// Stateless AI Relay Service: API Key chỉ tồn tại trong bộ nhớ RAM của request hiện tại,
/// TUYỆT ĐỐI KHÔNG lưu Database, KHÔNG lưu file và KHÔNG ghi log.
/// </summary>
public class AiProviderService : IAiProviderService
{
    private readonly IHttpClientFactory _httpClientFactory;
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    private static readonly string[] GeminiFallbackModels =
    {
        "gemini-2.5-flash",
        "gemini-2.0-flash",
        "gemini-2.0-flash-lite",
        "gemini-1.5-flash",
        "gemini-2.5-pro",
        "gemini-1.5-pro"
    };

    private static readonly string[] OpenAiCandidateModels =
    {
        "gpt-4o-mini",
        "gpt-4.1-mini",
        "gpt-4o",
        "gpt-4.1-nano"
    };

    private static readonly string[] DeepSeekCandidateModels =
    {
        "deepseek-chat"
    };

    private static readonly string[] AnthropicCandidateModels =
    {
        "claude-3-5-sonnet-latest",
        "claude-3-5-haiku-latest",
        "claude-3-haiku-20240307"
    };

    private static readonly string[] GroqCandidateModels =
    {
        "llama-3.3-70b-versatile",
        "llama-3.1-8b-instant"
    };

    private static readonly string[] OpenRouterCandidateModels =
    {
        "google/gemini-2.0-flash-001",
        "openai/gpt-4o-mini",
        "meta-llama/llama-3.3-70b-instruct"
    };

    public AiProviderService(IHttpClientFactory httpClientFactory)
    {
        _httpClientFactory = httpClientFactory;
    }

    public static List<string> DetectCandidateProviders(string apiKey)
    {
        var key = apiKey.Trim();
        if (key.StartsWith("AIza", StringComparison.Ordinal))
            return new() { "gemini" };
        if (key.StartsWith("sk-ant-", StringComparison.Ordinal))
            return new() { "anthropic" };
        if (key.StartsWith("sk-or-", StringComparison.Ordinal))
            return new() { "openrouter" };
        if (key.StartsWith("gsk_", StringComparison.Ordinal))
            return new() { "groq" };
        if (key.StartsWith("sk-", StringComparison.Ordinal))
            return new() { "openai", "deepseek" };
        return new() { "gemini", "openai", "openrouter", "groq", "anthropic" };
    }

    public static string GetProviderLabel(string provider) => provider switch
    {
        "gemini" => "Google Gemini",
        "openai" => "OpenAI",
        "anthropic" => "Anthropic Claude",
        "groq" => "Groq",
        "openrouter" => "OpenRouter",
        "deepseek" => "DeepSeek",
        _ => provider.ToUpperInvariant()
    };

    public async Task<AiModelProbeResult> TestAndDetectModelAsync(string apiKey, CancellationToken ct = default)
    {
        var key = (apiKey ?? "").Trim();
        if (string.IsNullOrWhiteSpace(key) || key.Length < 12)
        {
            return new AiModelProbeResult(false, null, null, null, 0,
                "API Key không hợp lệ (quá ngắn hoặc rỗng). Vui lòng kiểm tra lại key của nhà cung cấp AI.");
        }

        var providers = DetectCandidateProviders(key);
        var testedModels = new List<string>();
        string lastError = "API Key không có model nào khả dụng hoặc đã hết hạn mức sử dụng.";
        var sw = Stopwatch.StartNew();

        foreach (var provider in providers)
        {
            var modelsToTry = provider == "gemini"
                ? await DiscoverGeminiModelsAsync(key, ct)
                : GetStaticModelsForProvider(provider);

            foreach (var model in modelsToTry)
            {
                testedModels.Add($"{provider}:{model}");
                var (ok, err, isAuthFatal) = await PingModelAsync(key, provider, model, ct);
                if (ok)
                {
                    sw.Stop();
                    return new AiModelProbeResult(
                        true,
                        provider,
                        GetProviderLabel(provider),
                        model,
                        (int)sw.ElapsedMilliseconds,
                        $"Kết nối thành công {GetProviderLabel(provider)} ({model}).",
                        testedModels);
                }

                if (!string.IsNullOrWhiteSpace(err))
                    lastError = err;

                // Nếu lỗi 401/403 xác thực sai key cho provider này thì bỏ qua các model còn lại của cùng provider
                if (isAuthFatal) break;
            }
        }

        sw.Stop();
        return new AiModelProbeResult(
            false,
            null,
            null,
            null,
            (int)sw.ElapsedMilliseconds,
            $"Không tìm thấy model AI nào sử dụng được với API Key này. Chi tiết: {lastError}",
            testedModels);
    }

    public async Task<AiChatResponse> ChatWithContextAsync(
        string apiKey,
        string? preferredProvider,
        string? preferredModel,
        string systemPrompt,
        string userMessage,
        IReadOnlyList<AiChatTurn>? history,
        CancellationToken ct = default)
    {
        var key = (apiKey ?? "").Trim();
        if (string.IsNullOrWhiteSpace(key))
            return new AiChatResponse(false, null, null, null, "Thiếu API Key để gọi AI Agent.");

        var provider = string.IsNullOrWhiteSpace(preferredProvider)
            ? DetectCandidateProviders(key).First()
            : preferredProvider.Trim().ToLowerInvariant();
        var model = preferredModel?.Trim();

        if (string.IsNullOrWhiteSpace(model))
        {
            var probe = await TestAndDetectModelAsync(key, ct);
            if (!probe.Success || probe.Provider == null || probe.Model == null)
                return new AiChatResponse(false, null, null, null, probe.Message);
            provider = probe.Provider;
            model = probe.Model;
        }

        var (ok, reply, error) = await CallProviderChatAsync(key, provider, model, systemPrompt, userMessage, history, ct);
        if (ok && !string.IsNullOrWhiteSpace(reply))
            return new AiChatResponse(true, reply.Trim(), provider, model, null);

        // Nếu model đã lưu trước đó hết hạn/bị gỡ -> tự động probe lại 1 lần sang model khả dụng khác
        var reProbe = await TestAndDetectModelAsync(key, ct);
        if (reProbe.Success && reProbe.Provider != null && reProbe.Model != null &&
            (reProbe.Model != model || reProbe.Provider != provider))
        {
            var retry = await CallProviderChatAsync(key, reProbe.Provider, reProbe.Model, systemPrompt, userMessage, history, ct);
            if (retry.Ok && !string.IsNullOrWhiteSpace(retry.Reply))
                return new AiChatResponse(true, retry.Reply.Trim(), reProbe.Provider, reProbe.Model, null);
            error = retry.Error ?? error;
        }

        return new AiChatResponse(false, null, provider, model, error ?? "AI không phản hồi. Vui lòng kiểm tra lại API Key hoặc hạn mức.");
    }

    private static List<string> GetStaticModelsForProvider(string provider) => provider switch
    {
        "openai" => OpenAiCandidateModels.ToList(),
        "deepseek" => DeepSeekCandidateModels.ToList(),
        "anthropic" => AnthropicCandidateModels.ToList(),
        "groq" => GroqCandidateModels.ToList(),
        "openrouter" => OpenRouterCandidateModels.ToList(),
        _ => GeminiFallbackModels.ToList()
    };

    private async Task<List<string>> DiscoverGeminiModelsAsync(string apiKey, CancellationToken ct)
    {
        try
        {
            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(12);
            using var req = new HttpRequestMessage(HttpMethod.Get, "https://generativelanguage.googleapis.com/v1beta/models");
            req.Headers.Add("x-goog-api-key", apiKey);
            using var resp = await client.SendAsync(req, ct);
            if (!resp.IsSuccessStatusCode) return GeminiFallbackModels.ToList();

            var body = await resp.Content.ReadAsStringAsync(ct);
            using var doc = JsonDocument.Parse(body);
            if (!doc.RootElement.TryGetProperty("models", out var modelsEl) || modelsEl.ValueKind != JsonValueKind.Array)
                return GeminiFallbackModels.ToList();

            var available = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var discoveredFlash = new List<string>();
            foreach (var item in modelsEl.EnumerateArray())
            {
                var name = item.TryGetProperty("name", out var nEl) ? nEl.GetString() : null;
                if (string.IsNullOrWhiteSpace(name)) continue;
                var shortName = name.StartsWith("models/", StringComparison.OrdinalIgnoreCase) ? name[7..] : name;

                bool supportsGenerate = false;
                if (item.TryGetProperty("supportedGenerationMethods", out var methods) && methods.ValueKind == JsonValueKind.Array)
                {
                    supportsGenerate = methods.EnumerateArray().Any(m => string.Equals(m.GetString(), "generateContent", StringComparison.OrdinalIgnoreCase));
                }
                if (!supportsGenerate) continue;
                if (shortName.Contains("embedding", StringComparison.OrdinalIgnoreCase) ||
                    shortName.Contains("tts", StringComparison.OrdinalIgnoreCase) ||
                    shortName.Contains("image", StringComparison.OrdinalIgnoreCase))
                    continue;

                available.Add(shortName);
                if (shortName.Contains("flash", StringComparison.OrdinalIgnoreCase))
                    discoveredFlash.Add(shortName);
            }

            var ordered = new List<string>();
            foreach (var preferred in GeminiFallbackModels)
            {
                if (available.Contains(preferred)) ordered.Add(preferred);
            }
            foreach (var extra in discoveredFlash.OrderByDescending(x => x))
            {
                if (!ordered.Contains(extra, StringComparer.OrdinalIgnoreCase)) ordered.Add(extra);
            }
            return ordered.Count > 0 ? ordered.Take(6).ToList() : GeminiFallbackModels.ToList();
        }
        catch
        {
            return GeminiFallbackModels.ToList();
        }
    }

    private async Task<(bool Ok, string? Error, bool IsAuthFatal)> PingModelAsync(string apiKey, string provider, string model, CancellationToken ct)
    {
        var (ok, _, error, statusCode) = await SendRawRequestAsync(
            apiKey,
            provider,
            model,
            "Reply with OK only.",
            "OK",
            null,
            maxTokens: 8,
            timeoutSeconds: 15,
            ct);

        bool isAuthFatal = statusCode is 401 or 403 &&
            (error == null || !error.Contains("model", StringComparison.OrdinalIgnoreCase));
        return (ok, error, isAuthFatal);
    }

    private async Task<(bool Ok, string? Reply, string? Error)> CallProviderChatAsync(
        string apiKey,
        string provider,
        string model,
        string systemPrompt,
        string userMessage,
        IReadOnlyList<AiChatTurn>? history,
        CancellationToken ct)
    {
        var (ok, reply, error, _) = await SendRawRequestAsync(
            apiKey,
            provider,
            model,
            systemPrompt,
            userMessage,
            history,
            maxTokens: 1200,
            timeoutSeconds: 35,
            ct);
        return (ok, reply, error);
    }

    private async Task<(bool Ok, string? Reply, string? Error, int StatusCode)> SendRawRequestAsync(
        string apiKey,
        string provider,
        string model,
        string systemPrompt,
        string userMessage,
        IReadOnlyList<AiChatTurn>? history,
        int maxTokens,
        int timeoutSeconds,
        CancellationToken ct)
    {
        try
        {
            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(timeoutSeconds);

            if (provider == "gemini")
            {
                var contents = new List<object>();
                if (history != null)
                {
                    foreach (var turn in history.TakeLast(6))
                    {
                        contents.Add(new
                        {
                            role = turn.Role == "assistant" ? "model" : "user",
                            parts = new[] { new { text = turn.Content } }
                        });
                    }
                }
                contents.Add(new { role = "user", parts = new[] { new { text = userMessage } } });

                var payload = new
                {
                    system_instruction = new { parts = new[] { new { text = systemPrompt } } },
                    contents,
                    generationConfig = new { maxOutputTokens = maxTokens, temperature = 0.3 }
                };

                using var req = new HttpRequestMessage(HttpMethod.Post,
                    $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent");
                req.Headers.Add("x-goog-api-key", apiKey);
                req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

                using var resp = await client.SendAsync(req, ct);
                var raw = await resp.Content.ReadAsStringAsync(ct);
                if (!resp.IsSuccessStatusCode)
                    return (false, null, ExtractProviderError(raw, (int)resp.StatusCode), (int)resp.StatusCode);

                using var doc = JsonDocument.Parse(raw);
                var text = doc.RootElement.TryGetProperty("candidates", out var cands) && cands.GetArrayLength() > 0
                    ? cands[0].GetProperty("content").GetProperty("parts")[0].GetProperty("text").GetString()
                    : null;
                return (!string.IsNullOrWhiteSpace(text), text, null, (int)resp.StatusCode);
            }

            if (provider == "anthropic")
            {
                var msgs = new List<object>();
                if (history != null)
                {
                    foreach (var turn in history.TakeLast(6))
                        msgs.Add(new { role = turn.Role == "assistant" ? "assistant" : "user", content = turn.Content });
                }
                msgs.Add(new { role = "user", content = userMessage });

                var payload = new
                {
                    model,
                    max_tokens = maxTokens,
                    system = systemPrompt,
                    messages = msgs
                };

                using var req = new HttpRequestMessage(HttpMethod.Post, "https://api.anthropic.com/v1/messages");
                req.Headers.Add("x-api-key", apiKey);
                req.Headers.Add("anthropic-version", "2023-06-01");
                req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

                using var resp = await client.SendAsync(req, ct);
                var raw = await resp.Content.ReadAsStringAsync(ct);
                if (!resp.IsSuccessStatusCode)
                    return (false, null, ExtractProviderError(raw, (int)resp.StatusCode), (int)resp.StatusCode);

                using var doc = JsonDocument.Parse(raw);
                var text = doc.RootElement.TryGetProperty("content", out var contentArr) && contentArr.GetArrayLength() > 0
                    ? contentArr[0].GetProperty("text").GetString()
                    : null;
                return (!string.IsNullOrWhiteSpace(text), text, null, (int)resp.StatusCode);
            }

            // OpenAI-compatible (OpenAI, OpenRouter, Groq, DeepSeek)
            var endpoint = provider switch
            {
                "openrouter" => "https://openrouter.ai/api/v1/chat/completions",
                "groq" => "https://api.groq.com/openai/v1/chat/completions",
                "deepseek" => "https://api.deepseek.com/chat/completions",
                _ => "https://api.openai.com/v1/chat/completions"
            };

            var openAiMessages = new List<object> { new { role = "system", content = systemPrompt } };
            if (history != null)
            {
                foreach (var turn in history.TakeLast(6))
                    openAiMessages.Add(new { role = turn.Role == "assistant" ? "assistant" : "user", content = turn.Content });
            }
            openAiMessages.Add(new { role = "user", content = userMessage });

            var openAiPayload = new
            {
                model,
                messages = openAiMessages,
                max_tokens = maxTokens,
                temperature = 0.3
            };

            using var oReq = new HttpRequestMessage(HttpMethod.Post, endpoint);
            oReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);
            if (provider == "openrouter")
            {
                oReq.Headers.Add("HTTP-Referer", "https://superbrain.edu.vn");
                oReq.Headers.Add("X-Title", "Superbrain Director Assistant");
            }
            oReq.Content = new StringContent(JsonSerializer.Serialize(openAiPayload), Encoding.UTF8, "application/json");

            using var oResp = await client.SendAsync(oReq, ct);
            var oRaw = await oResp.Content.ReadAsStringAsync(ct);
            if (!oResp.IsSuccessStatusCode)
                return (false, null, ExtractProviderError(oRaw, (int)oResp.StatusCode), (int)oResp.StatusCode);

            using var oDoc = JsonDocument.Parse(oRaw);
            var oText = oDoc.RootElement.TryGetProperty("choices", out var choices) && choices.GetArrayLength() > 0
                ? choices[0].GetProperty("message").GetProperty("content").GetString()
                : null;
            return (!string.IsNullOrWhiteSpace(oText), oText, null, (int)oResp.StatusCode);
        }
        catch (TaskCanceledException)
        {
            return (false, null, "Hết thời gian kết nối tới nhà cung cấp AI (timeout).", 408);
        }
        catch (Exception ex)
        {
            return (false, null, $"Lỗi kết nối tới dịch vụ AI: {ex.Message}", 500);
        }
    }

    private static string ExtractProviderError(string raw, int statusCode)
    {
        try
        {
            using var doc = JsonDocument.Parse(raw);
            if (doc.RootElement.TryGetProperty("error", out var errObj))
            {
                if (errObj.ValueKind == JsonValueKind.Object && errObj.TryGetProperty("message", out var msg))
                    return $"HTTP {statusCode}: {msg.GetString()}";
                if (errObj.ValueKind == JsonValueKind.String)
                    return $"HTTP {statusCode}: {errObj.GetString()}";
            }
        }
        catch { }

        return statusCode switch
        {
            401 => "API Key không chính xác hoặc đã bị thu hồi (401).",
            403 => "API Key không có quyền truy cập model này (403).",
            429 => "API Key đã hết hạn mức (quota) hoặc vượt giới hạn tốc độ (429).",
            _ => $"Nhà cung cấp AI phản hồi lỗi HTTP {statusCode}."
        };
    }
}
