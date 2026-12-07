using System.Text.Json;
using Bunit;
using BurglishBlazor.Pages;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Forms;
using Microsoft.JSInterop;

[assembly: Parallelize(Scope = ExecutionScope.MethodLevel)]

namespace BurglishBlazor.Tests;

[TestClass]
public sealed class HomeTests
{
    [TestMethod]
    public async Task HomeInitializesOneEditorAndSharesItsReadAndWriteCallbacksWithMyWord()
    {
        await using var context = new BunitContext();
        var editor = context.JSInterop.SetupModule("./Pages/Home.razor.js");
        var initialize = editor.SetupVoid(invocation => invocation.Identifier == "initialize");
        initialize.SetVoidResult();
        editor.Setup<string>("getUnicodeText").SetResult("မင်္ဂလာပါ");
        var write = editor.SetupVoid("setUnicodeText", "မြန်မာစာ");
        write.SetVoidResult();
        editor.SetupVoid("dispose").SetVoidResult();
        var segmenter = context.JSInterop.SetupModule("./Pages/MyWord.razor.js");
        var segment = segmenter.Setup<string>(invocation => invocation.Identifier == "segment");
        segment.SetResult("မင်္ဂလာ ပါ");
        segmenter.SetupVoid("dispose").SetVoidResult();

        var home = context.Render<Home>();
        Assert.HasCount(1, home.FindAll("textarea:not([readonly])"));
        Assert.HasCount(1, home.FindAll(".editor-card #myword"));
        var initialization = initialize.Invocations.Single();
        Assert.HasCount(3, initialization.Arguments);
        Assert.IsInstanceOfType<ElementReference>(initialization.Arguments[0]);
        Assert.IsInstanceOfType<ElementReference>(initialization.Arguments[1]);
        Assert.AreSame(home.Instance, ((DotNetObjectReference<Home>)initialization.Arguments[2]!).Value);

        home.Find("#myword form").Submit();
        var options = JsonSerializer.SerializeToElement(segment.Invocations.Single().Arguments.Single());
        Assert.AreEqual("မင်္ဂလာပါ", options.GetProperty("text").GetString());
        home.FindComponent<InputFile>().UploadFiles(InputFileContent.CreateFromText("မြန်မာစာ", "sample.txt"));
        Assert.HasCount(1, write.Invocations);
        Assert.HasCount(1, initialize.Invocations);

        await context.DisposeComponentsAsync();
        Assert.HasCount(1, editor.Invocations["dispose"]);
    }

    [TestMethod]
    public async Task NotFoundRendersItsFallbackMessage()
    {
        await using var context = new BunitContext();
        var page = context.Render<NotFound>();
        StringAssert.Contains(page.Markup, "Not Found");
        StringAssert.Contains(page.Markup, "does not exist");
    }

    [TestMethod]
    public async Task EditorDisposalToleratesBrowserDisconnection()
    {
        await using var context = new BunitContext();
        var editor = context.JSInterop.SetupModule("./Pages/Home.razor.js");
        editor.SetupVoid(invocation => invocation.Identifier == "initialize").SetVoidResult();
        var dispose = editor.SetupVoid("dispose");
        dispose.SetException(new JSDisconnectedException("Browser disconnected"));
        context.Render<Home>();

        await context.DisposeComponentsAsync();

        Assert.HasCount(1, dispose.Invocations);
    }
}
