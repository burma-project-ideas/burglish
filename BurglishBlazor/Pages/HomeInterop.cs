using Microsoft.AspNetCore.Components;
using Microsoft.JSInterop;

namespace BurglishBlazor.Pages;

internal sealed class HomeInterop(IJSRuntime js) : IAsyncDisposable
{
    internal const string ModulePath = "./Pages/Home.razor.js";
    internal const string InitializeMethod = "initialize";
    internal const string DisposeMethod = "dispose";

    private IJSObjectReference? _module;

    public async ValueTask<string> GetUnicodeTextAsync() =>
        _module is null ? string.Empty : await _module.InvokeAsync<string>("getUnicodeText");

    public ValueTask SetUnicodeTextAsync(string text) => _module is null
        ? ValueTask.CompletedTask
        : _module.InvokeVoidAsync("setUnicodeText", text);

    public async ValueTask InitializeAsync(ElementReference host, ElementReference textArea, DotNetObjectReference<Home> suggestionListener)
    {
        _module = await js.InvokeAsync<IJSObjectReference>("import", ModulePath);
        await _module.InvokeVoidAsync(InitializeMethod, host, textArea, suggestionListener);
    }

    public async ValueTask DisposeAsync()
    {
        try
        {
            if (_module is not null)
            {
                await _module.InvokeVoidAsync(DisposeMethod);
                await _module.DisposeAsync();
            }
        }
        catch (JSDisconnectedException)
        {
        }
    }
}
