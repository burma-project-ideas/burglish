using System.Text.Json;
using Bunit;
using BurglishBlazor.Pages;
using Microsoft.AspNetCore.Components.Forms;
using Microsoft.JSInterop;

namespace BurglishBlazor.Tests;

[TestClass]
public sealed class MyWordTests
{
    private const string Greeting = "မင်္ဂလာပါ";
    private const string Segmented = "မင်္ဂလာ ပါ";

    [TestMethod]
    public async Task DefaultRequestUsesSharedEditorAndRendersReturnedText()
    {
        await using var context = new BunitContext();
        var module = SetupModule(context);
        var worker = module.Setup<string>(invocation => invocation.Identifier == "segment");
        worker.SetResult(Segmented);
        var component = Render(context, Greeting);

        Assert.IsEmpty(component.FindAll("textarea"));
        component.Find("form").Submit();

        Assert.AreEqual(Segmented, ReadResult(component));
        Assert.AreEqual("Segmentation complete.", component.Find("[role=status]").TextContent);
        var options = JsonSerializer.SerializeToElement(worker.Invocations.Single().Arguments.Single());
        Assert.AreEqual(Greeting, options.GetProperty("text").GetString());
        Assert.AreEqual("word", options.GetProperty("mode").GetString());
        Assert.AreEqual(" ", options.GetProperty("delimiter").GetString());
        Assert.IsFalse(options.GetProperty("alreadySegmented").GetBoolean());
    }

    [TestMethod]
    public async Task PhraseModeForwardsCustomDelimiterAndExistingWordBoundaries()
    {
        await using var context = new BunitContext();
        var module = SetupModule(context);
        var worker = module.Setup<string>(invocation => invocation.Identifier == "segment");
        worker.SetResult("မင်္ဂလာ_ပါ");
        var component = Render(context, Segmented);

        component.Find("#myword-mode").Change("phrase");
        component.Find(".phrase-option input").Change(true);
        component.Find("#myword-delimiter").Change("custom");
        component.Find("#myword-custom-delimiter").Change(" / ");
        component.Find("form").Submit();

        var options = JsonSerializer.SerializeToElement(worker.Invocations.Single().Arguments.Single());
        Assert.AreEqual("phrase", options.GetProperty("mode").GetString());
        Assert.AreEqual(" / ", options.GetProperty("delimiter").GetString());
        Assert.IsTrue(options.GetProperty("alreadySegmented").GetBoolean());
        component.Find("#myword-mode").Change("syllable");
        Assert.IsEmpty(component.FindAll("#myword-output"));
        Assert.IsEmpty(component.FindAll(".phrase-option"));
    }

    [TestMethod]
    public async Task BlankTextAndMissingCustomDelimiterDoNotInvokeJavaScript()
    {
        await using var context = new BunitContext();
        var component = Render(context, " \t\n");

        component.Find("form").Submit();
        StringAssert.Contains(component.Find("[role=alert]").TextContent, "Enter Myanmar text");
        component.Find("#myword-delimiter").Change("custom");
        component.Find("form").Submit();
        Assert.AreEqual("Enter a custom delimiter.", component.Find("[role=alert]").TextContent);
        Assert.IsFalse(context.JSInterop.Invocations.Any(call => call.Identifier == "import"));
    }

    [TestMethod]
    public async Task MultibyteTextAboveOneMegabyteIsRejected()
    {
        await using var context = new BunitContext();
        var component = Render(context, new string('က', (1024 * 1024 / 3) + 1));

        component.Find("form").Submit();

        Assert.AreEqual("Enter 1 MB of text or less.", component.Find("[role=alert]").TextContent);
        Assert.IsFalse(context.JSInterop.Invocations.Any(call => call.Identifier == "import"));
    }

    [TestMethod]
    public async Task ExactTextLimitIsAcceptedAndPendingWorkCannotStartTwice()
    {
        await using var context = new BunitContext();
        var module = SetupModule(context);
        var worker = module.Setup<string>(invocation => invocation.Identifier == "segment");
        var component = Render(context, new string('x', 1024 * 1024));

        var submission = component.Find("form").TriggerEventAsync("onsubmit", EventArgs.Empty);
        component.WaitForAssertion(() => Assert.IsTrue(component.Find("fieldset").HasAttribute("disabled")));
        await component.Find("form").TriggerEventAsync("onsubmit", EventArgs.Empty);
        Assert.HasCount(1, worker.Invocations);
        worker.SetResult("done");
        await submission;

        Assert.IsFalse(component.Find("fieldset").HasAttribute("disabled"));
        Assert.AreEqual("done", ReadResult(component));
    }

    [TestMethod]
    public async Task AcceptedSuggestionsKeepOnlyTheLatestPendingSnapshot()
    {
        await using var context = new BunitContext();
        var module = SetupModule(context);
        var first = module.Setup<string>(call => call.Identifier == "segment" && GetRequestText(call) == "မင်္ဂလာ");
        var latest = module.Setup<string>(call => call.Identifier == "segment" && GetRequestText(call) == Segmented);
        var component = Render(context, "unused editor text");
        component.Find("#myword-mode").Change("syllable");
        component.Find("#myword-delimiter").Change("|");

        var run = component.InvokeAsync(() => component.Instance.SegmentAcceptedTextAsync("မင်္ဂလာ"));
        component.WaitForAssertion(() => Assert.HasCount(1, first.Invocations));
        await component.InvokeAsync(() => component.Instance.SegmentAcceptedTextAsync("မင်္ဂလာ အ"));
        await component.InvokeAsync(() => component.Instance.SegmentAcceptedTextAsync(Segmented));
        first.SetResult("မင်္ဂ|လာ");
        component.WaitForAssertion(() => Assert.HasCount(1, latest.Invocations));
        Assert.IsEmpty(component.FindAll("#myword-output"));
        var request = JsonSerializer.SerializeToElement(latest.Invocations.Single().Arguments.Single());
        Assert.AreEqual("syllable", request.GetProperty("mode").GetString());
        Assert.AreEqual("|", request.GetProperty("delimiter").GetString());
        latest.SetResult("မင်္ဂ|လာ|ပါ");
        await run;

        Assert.AreEqual("မင်္ဂ|လာ|ပါ", ReadResult(component));
    }

    [TestMethod]
    public async Task WorkerFailureShowsErrorAndReenablesTheForm()
    {
        await using var context = new BunitContext();
        SetupModule(context).Setup<string>(invocation => invocation.Identifier == "segment").SetException(new JSException("model failed"));
        var component = Render(context, Greeting);

        component.Find("form").Submit();

        StringAssert.Contains(component.Find("[role=alert]").TextContent, "could not segment");
        Assert.IsEmpty(component.FindAll("#myword-output"));
        Assert.IsFalse(component.Find("fieldset").HasAttribute("disabled"));
    }

    [TestMethod]
    public async Task FileImportLoadsUnicodeIntoTheSharedEditorAndRejectsInvalidFiles()
    {
        await using var context = new BunitContext();
        var opened = new List<string>();
        var component = Render(context, "", text => { opened.Add(text); return ValueTask.CompletedTask; });
        var file = component.FindComponent<InputFile>();

        file.UploadFiles(InputFileContent.CreateFromText(Segmented, "greeting.txt"));
        CollectionAssert.AreEqual(new[] { Segmented }, opened);
        file.UploadFiles(InputFileContent.CreateFromBinary([0xFF], "broken.txt"));
        StringAssert.Contains(component.Find("[role=alert]").TextContent, "Choose a UTF-8 text file");
        file.UploadFiles(InputFileContent.CreateFromBinary(new byte[1024 * 1024 + 1], "large.txt"));
        Assert.AreEqual("Choose a text file of 1 MB or less.", component.Find("[role=alert]").TextContent);
        Assert.HasCount(1, opened);
    }

    [TestMethod]
    public async Task FileImportAcceptsTheExactOneMegabyteBoundary()
    {
        await using var context = new BunitContext();
        string? opened = null;
        var component = Render(context, "", text => { opened = text; return ValueTask.CompletedTask; });
        var text = new string('x', 1024 * 1024);

        component.FindComponent<InputFile>().UploadFiles(InputFileContent.CreateFromText(text, "size-limit.txt"));

        Assert.AreEqual(text, opened);
        Assert.IsEmpty(component.FindAll("[role=alert]"));
    }

    [TestMethod]
    public async Task CopyAndDownloadUseTheResultAndDisposeReleasesTheWorker()
    {
        await using var context = new BunitContext();
        var module = SetupModule(context);
        module.Setup<string>(invocation => invocation.Identifier == "segment").SetResult(Segmented);
        var copy = module.SetupVoid("copy", Segmented);
        copy.SetVoidResult();
        var download = module.SetupVoid("download", Segmented, "myword-word.txt");
        download.SetVoidResult();
        var component = Render(context, Greeting);
        component.Find("form").Submit();

        component.Find(".actions button:first-child").Click();
        Assert.AreEqual("Copied to clipboard.", component.Find("[role=status]").TextContent);
        component.Find(".actions button:last-child").Click();
        Assert.HasCount(1, copy.Invocations);
        Assert.HasCount(1, download.Invocations);
        await context.DisposeComponentsAsync();
        Assert.HasCount(1, module.Invocations["dispose"]);
    }

    [TestMethod]
    public async Task ClipboardFailureKeepsTheResultAvailableForManualCopy()
    {
        await using var context = new BunitContext();
        var module = SetupModule(context);
        module.Setup<string>(invocation => invocation.Identifier == "segment").SetResult(Segmented);
        module.SetupVoid("copy", Segmented).SetException(new JSException("denied"));
        var component = Render(context, Greeting);
        component.Find("form").Submit();

        component.Find(".actions button:first-child").Click();

        StringAssert.Contains(component.Find("[role=alert]").TextContent, "select and copy");
        Assert.AreEqual(Segmented, ReadResult(component));
    }

    private static BunitJSModuleInterop SetupModule(BunitContext context)
    {
        var module = context.JSInterop.SetupModule("./Pages/MyWord.razor.js");
        module.SetupVoid("dispose").SetVoidResult();
        return module;
    }

    private static string? GetRequestText(JSRuntimeInvocation call) =>
        JsonSerializer.SerializeToElement(call.Arguments.Single()).GetProperty("text").GetString();

    private static IRenderedComponent<MyWord> Render(BunitContext context, string text, Func<string, ValueTask>? open = null) =>
        context.Render<MyWord>(parameters => parameters
            .Add(component => component.ReadEditorText, () => ValueTask.FromResult(text))
            .Add(component => component.OpenEditorText, open ?? (_ => ValueTask.CompletedTask)));

    private static string ReadResult(IRenderedComponent<MyWord> component)
    {
        var result = component.Find("#myword-output");
        Assert.IsTrue(result.HasAttribute("readonly"));
        return result.GetAttribute("value") ?? result.TextContent;
    }
}
