using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;

namespace SMS.Api.Services.Health;

public sealed class NotificationDispatchRequest
{
    public int StudentId { get; set; }
    public string? RecipientPhone { get; set; }
    public string? RecipientDeviceToken { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
}

public sealed class NotificationDispatchResult
{
    public string Channel { get; set; } = "InApp";
    public string Status { get; set; } = "Sent"; // Sent | Failed | Skipped
    public int RetryCount { get; set; }
    public string? Error { get; set; }
    public DateTime? DeliveredAt { get; set; }
}

public interface INotificationChannel
{
    string ChannelName { get; }
    bool IsConfigured { get; }
    Task<NotificationDispatchResult> SendAsync(NotificationDispatchRequest request, CancellationToken ct = default);
}

public sealed class InAppNotificationChannel : INotificationChannel
{
    public string ChannelName => "InApp";
    public bool IsConfigured => true;

    public Task<NotificationDispatchResult> SendAsync(NotificationDispatchRequest request, CancellationToken ct = default)
    {
        return Task.FromResult(new NotificationDispatchResult
        {
            Channel = ChannelName,
            Status = "Sent",
            RetryCount = 0,
            DeliveredAt = DateTime.UtcNow
        });
    }
}

public sealed class WebhookBackedNotificationChannel : INotificationChannel
{
    private readonly string _channelName;
    private readonly string? _endpointUrl;
    private readonly string? _apiKey;
    private readonly HttpClient _http;

    public WebhookBackedNotificationChannel(
        string channelName,
        IConfiguration? config,
        string configPrefix,
        HttpClient? httpClient = null)
    {
        _channelName = channelName;
        _endpointUrl = config?[$"{configPrefix}:WebhookUrl"];
        _apiKey = config?[$"{configPrefix}:ApiKey"];
        _http = httpClient ?? new HttpClient { Timeout = TimeSpan.FromSeconds(5) };
    }

    public string ChannelName => _channelName;
    public bool IsConfigured => !string.IsNullOrWhiteSpace(_endpointUrl);

    public async Task<NotificationDispatchResult> SendAsync(NotificationDispatchRequest request, CancellationToken ct = default)
    {
        if (!IsConfigured)
        {
            return new NotificationDispatchResult
            {
                Channel = ChannelName,
                Status = "Skipped",
                RetryCount = 0,
                Error = $"{ChannelName} provider not configured."
            };
        }

        const int maxRetries = 2;
        string? lastError = null;
        for (int attempt = 0; attempt <= maxRetries; attempt++)
        {
            try
            {
                using var msg = new HttpRequestMessage(HttpMethod.Post, _endpointUrl);
                if (!string.IsNullOrWhiteSpace(_apiKey))
                    msg.Headers.TryAddWithoutValidation("Authorization", $"Bearer {_apiKey}");
                msg.Content = JsonContent.Create(new
                {
                    channel = ChannelName,
                    recipientPhone = request.RecipientPhone,
                    deviceToken = request.RecipientDeviceToken,
                    title = request.Title,
                    message = request.Message
                });

                using var resp = await _http.SendAsync(msg, ct);
                if (resp.IsSuccessStatusCode)
                {
                    return new NotificationDispatchResult
                    {
                        Channel = ChannelName,
                        Status = "Sent",
                        RetryCount = attempt,
                        DeliveredAt = DateTime.UtcNow
                    };
                }
                lastError = $"HTTP {(int)resp.StatusCode}";
            }
            catch (Exception ex)
            {
                lastError = ex.Message;
            }
        }

        return new NotificationDispatchResult
        {
            Channel = ChannelName,
            Status = "Failed",
            RetryCount = maxRetries,
            Error = lastError
        };
    }
}

public sealed class SmsNotificationChannel : INotificationChannel
{
    private readonly WebhookBackedNotificationChannel _inner;
    public SmsNotificationChannel(IConfiguration? config, HttpClient? httpClient = null)
        => _inner = new WebhookBackedNotificationChannel("SMS", config, "HealthSettings:Notifications:Sms", httpClient);
    public string ChannelName => _inner.ChannelName;
    public bool IsConfigured => _inner.IsConfigured;
    public Task<NotificationDispatchResult> SendAsync(NotificationDispatchRequest request, CancellationToken ct = default)
        => _inner.SendAsync(request, ct);
}

public sealed class WhatsAppNotificationChannel : INotificationChannel
{
    private readonly WebhookBackedNotificationChannel _inner;
    public WhatsAppNotificationChannel(IConfiguration? config, HttpClient? httpClient = null)
        => _inner = new WebhookBackedNotificationChannel("WhatsApp", config, "HealthSettings:Notifications:WhatsApp", httpClient);
    public string ChannelName => _inner.ChannelName;
    public bool IsConfigured => _inner.IsConfigured;
    public Task<NotificationDispatchResult> SendAsync(NotificationDispatchRequest request, CancellationToken ct = default)
        => _inner.SendAsync(request, ct);
}

public sealed class PushNotificationChannel : INotificationChannel
{
    private readonly WebhookBackedNotificationChannel _inner;
    public PushNotificationChannel(IConfiguration? config, HttpClient? httpClient = null)
        => _inner = new WebhookBackedNotificationChannel("Push", config, "HealthSettings:Notifications:Push", httpClient);
    public string ChannelName => _inner.ChannelName;
    public bool IsConfigured => _inner.IsConfigured;
    public Task<NotificationDispatchResult> SendAsync(NotificationDispatchRequest request, CancellationToken ct = default)
        => _inner.SendAsync(request, ct);
}

public sealed class HealthNotificationDispatcher
{
    private readonly IReadOnlyList<INotificationChannel> _channels;

    public HealthNotificationDispatcher(IEnumerable<INotificationChannel> channels)
    {
        _channels = channels.ToList();
    }

    public static HealthNotificationDispatcher CreateDefault(IConfiguration? config) => new(new INotificationChannel[]
    {
        new InAppNotificationChannel(),
        new SmsNotificationChannel(config),
        new WhatsAppNotificationChannel(config),
        new PushNotificationChannel(config)
    });

    public async Task<NotificationDispatchResult> DispatchAsync(
        string? preferredChannel,
        NotificationDispatchRequest request,
        CancellationToken ct = default)
    {
        var target = _channels.FirstOrDefault(c => c.ChannelName.Equals(preferredChannel, StringComparison.OrdinalIgnoreCase))
                     ?? _channels.First(c => c.ChannelName == "InApp");
        return await target.SendAsync(request, ct);
    }
}
