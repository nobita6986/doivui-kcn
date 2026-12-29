using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DoVuiKCN;

internal sealed class StudioOutputForm(Uri outputUrl, Func<string, bool> isGameOrigin) : Form
{
    private readonly WebView2 webView = new()
    {
        Dock = DockStyle.Fill,
        DefaultBackgroundColor = CaptureWindow.Background,
    };
    private readonly Label status = new()
    {
        Dock = DockStyle.Fill,
        BackColor = CaptureWindow.Background,
        ForeColor = Color.White,
        TextAlign = ContentAlignment.MiddleCenter,
        Text = "Đang mở nguồn LIVE Full HD…",
    };
    private bool placementFailed;

    protected override bool ShowWithoutActivation => true;

    protected override void OnLoad(EventArgs args)
    {
        Name = "StudioOutput";
        Text = "Đố vui KCN — Nguồn LIVE Full HD";
        BackColor = CaptureWindow.Background;
        ForeColor = Color.White;
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        MaximizeBox = false;
        MinimizeBox = false;
        Controls.Add(webView);
        Controls.Add(status);
        status.BringToFront();

        // Keep an edge on a monitor for Windows Graphics Capture, behind operator windows.
        var screen = Screen.AllScreens.MaxBy(display => display.Bounds.Right) ?? Screen.FromControl(this);
        var corner = new Point(screen.Bounds.Right - 24, screen.WorkingArea.Top);
        placementFailed = !CaptureWindow.SetLayered(Handle, true)
            || !CaptureWindow.Position(Handle, corner, CaptureWindow.FullHdPortrait, behind: true);
        base.OnLoad(args);
    }

    internal async Task<CoreWebView2> InitializeAsync(CoreWebView2Environment environment)
    {
        if (placementFailed) throw new InvalidOperationException("Không đặt được nguồn Full HD.");
        await webView.EnsureCoreWebView2Async(environment);
        var browser = webView.CoreWebView2 ?? throw new InvalidOperationException("WebView2 failed to initialize.");
        browser.Settings.AreHostObjectsAllowed = false;
        browser.Settings.IsWebMessageEnabled = false;
        browser.Settings.IsStatusBarEnabled = false;
        browser.Settings.IsBuiltInErrorPageEnabled = false;
        browser.Settings.AreDefaultContextMenusEnabled = false;
        browser.Settings.AreBrowserAcceleratorKeysEnabled = false;
        browser.Settings.IsZoomControlEnabled = false;
        browser.Settings.IsPinchZoomEnabled = false;
        browser.IsMuted = true; // The operator WebView supplies the only audio.
        browser.PermissionRequested += (_, args) => args.State = CoreWebView2PermissionState.Deny;
        browser.NewWindowRequested += (_, args) => args.Handled = true;
        browser.NavigationStarting += (_, args) =>
        {
            if (isGameOrigin(args.Uri) && new Uri(args.Uri) == outputUrl) return;
            args.Cancel = true;
            ShowStatus("Nguồn Full HD đang chờ cửa sổ điều khiển.");
        };
        browser.NavigationCompleted += (_, args) =>
        {
            browser.IsMuted = true;
            if (args.IsSuccess) status.Hide();
            else if (args.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                ShowStatus("Mất kết nối. Mở lại nguồn Full HD từ cửa sổ điều khiển.");
        };
        browser.ProcessFailed += (_, args) =>
        {
            if (args.ProcessFailedKind is CoreWebView2ProcessFailedKind.BrowserProcessExited or CoreWebView2ProcessFailedKind.RenderProcessExited)
                ShowStatus("Nguồn Full HD đã dừng. Mở lại từ cửa sổ điều khiển.");
        };
        return browser;
    }

    private void ShowStatus(string message)
    {
        status.Text = message;
        status.Show();
    }

    protected override void WndProc(ref Message message)
    {
        if (CaptureWindow.IsSizingCommand(message)) return;
        base.WndProc(ref message);
        CaptureWindow.LockSize(ref message, CaptureWindow.FullHdPortrait);
    }
}
