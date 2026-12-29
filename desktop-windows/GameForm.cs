using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DoVuiKCN;

internal sealed class GameForm : Form
{
    private const string GameOrigin = "https://live.hrpartner.vn";
    private static readonly Uri GameUrl = new(GameOrigin + "/mobile/?studio=1");
    private static readonly Uri OutputUrl = new(GameOrigin + "/mobile/?studio=1&output=1");

    private readonly WebView2 webView = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = CaptureWindow.Background };
    private readonly ToolStrip stageTools = new()
    {
        Dock = DockStyle.Top,
        GripStyle = ToolStripGripStyle.Hidden,
        BackColor = Color.FromArgb(23, 35, 54),
    };
    private readonly ToolStripSplitButton outputButton = new("Nguồn Full HD (F9)") { ForeColor = Color.White };
    private readonly ToolStripMenuItem closeOutputItem = new("Đóng nguồn Full HD") { Enabled = false };
    private readonly TableLayoutPanel statusPanel = new()
    {
        Dock = DockStyle.Fill,
        BackColor = CaptureWindow.Background,
        ColumnCount = 1,
        RowCount = 4,
        Padding = new Padding(24),
    };
    private readonly Label status = new()
    {
        AutoSize = true,
        Dock = DockStyle.Fill,
        ForeColor = Color.White,
        TextAlign = ContentAlignment.MiddleCenter,
    };
    private readonly Button retry = new()
    {
        Text = "Thử lại",
        AutoSize = true,
        Anchor = AnchorStyles.None,
        Margin = new Padding(0, 16, 0, 0),
    };
    private CaptureMode captureMode;
    private Size captureSize;
    private Rectangle captureArea;
    private bool showBottom;
    private bool layeredCapture;
    private Rectangle normalBounds;
    private Size normalMinimumSize;
    private FormWindowState normalWindowState;
    private StudioOutputForm? outputWindow;
    private bool openingOutput;

    private enum CaptureMode { Off, Fit, FullHd }

    public GameForm()
    {
        Text = "Đố vui KCN — TikTok LIVE Studio";
        Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = CaptureWindow.Background;
        AutoScaleDimensions = new SizeF(96, 96);
        AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(420, 780);
        MinimumSize = new Size(350, 450);
        StartPosition = FormStartPosition.CenterScreen;

        statusPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        statusPanel.RowStyles.Add(new RowStyle(SizeType.Percent, 50));
        statusPanel.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        statusPanel.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        statusPanel.RowStyles.Add(new RowStyle(SizeType.Percent, 50));
        statusPanel.Controls.Add(status, 0, 1);
        statusPanel.Controls.Add(retry, 0, 2);
        var gamePanel = new Panel { Dock = DockStyle.Fill };
        gamePanel.Controls.Add(webView);
        gamePanel.Controls.Add(statusPanel);
        statusPanel.BringToFront();

        var fitButton = new ToolStripButton("Vừa màn hình 9:16 (F11)") { ForeColor = Color.White };
        fitButton.Click += (_, _) => SetLiveFrame(CaptureMode.Fit);
        outputButton.ToolTipText = "Tạo cửa sổ phát riêng 1080×1920, giữ cửa sổ điều khiển hiện tại.";
        outputButton.ButtonClick += async (_, _) => await OpenStudioOutputAsync();
        outputButton.DropDownItems.Add("Full HD trực tiếp (Shift+F11)", null, (_, _) => SetLiveFrame(CaptureMode.FullHd));
        outputButton.DropDownItems.Add(closeOutputItem);
        closeOutputItem.Click += (_, _) => outputWindow?.Close();
        stageTools.Items.Add(fitButton);
        stageTools.Items.Add(outputButton);
        Controls.Add(gamePanel);
        Controls.Add(stageTools);
        stageTools.BringToFront();

        retry.Click += async (_, _) => await OpenGameAsync();
        Shown += async (_, _) => await OpenGameAsync();
    }

    protected override bool ProcessCmdKey(ref Message message, Keys keyData)
    {
        return HandleCaptureKey(keyData) || base.ProcessCmdKey(ref message, keyData);
    }

    private bool HandleCaptureKey(Keys keyData)
    {
        switch (keyData)
        {
            case Keys.F11:
                BeginInvoke(() => SetLiveFrame(captureMode == CaptureMode.Off ? CaptureMode.Fit : CaptureMode.Off));
                return true;
            case Keys.F11 | Keys.Shift:
                BeginInvoke(() => SetLiveFrame(CaptureMode.FullHd));
                return true;
            case Keys.F8 when captureMode == CaptureMode.FullHd && captureSize.Height > captureArea.Height:
                BeginInvoke(PanFullHd);
                return true;
            case Keys.F9:
                BeginInvoke(async () => await OpenStudioOutputAsync());
                return true;
            default:
                return false;
        }
    }

    private void SetLiveFrame(CaptureMode mode)
    {
        if (Disposing || IsDisposed || mode == captureMode) return;
        if (mode == CaptureMode.Off)
        {
            captureMode = CaptureMode.Off;
            RestoreWindow();
            return;
        }
        if (captureMode == CaptureMode.Off)
        {
            normalWindowState = WindowState;
            normalBounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            normalMinimumSize = MinimumSize;
            captureArea = Screen.FromControl(this).WorkingArea;
            WindowState = FormWindowState.Normal;
            MinimumSize = Size.Empty;
            stageTools.Hide();
            FormBorderStyle = FormBorderStyle.None;
            MaximizeBox = false;
        }

        var units = Math.Min(120, Math.Min(captureArea.Width / 9, captureArea.Height / 16));
        var fitted = new Size(9 * units, 16 * units);
        captureSize = mode == CaptureMode.FullHd ? CaptureWindow.FullHdPortrait : fitted;
        captureMode = mode;
        showBottom = false;
        // A layered window retains the pixels below a landscape monitor for Windows Graphics Capture.
        var needsOffscreenPixels = captureSize.Width > captureArea.Width || captureSize.Height > captureArea.Height;
        if (!SetLayeredCapture(needsOffscreenPixels))
        {
            SetLayeredCapture(false);
            captureMode = CaptureMode.Fit;
            captureSize = fitted;
        }
        PositionCaptureWindow();
        if (!statusPanel.Visible) webView.Focus();
    }

    private void RestoreWindow()
    {
        SetLayeredCapture(false);
        FormBorderStyle = FormBorderStyle.Sizable;
        MaximizeBox = true;
        MinimumSize = normalMinimumSize;
        stageTools.Show();
        Bounds = normalBounds;
        WindowState = normalWindowState;
        UpdateVisibleArea();
        if (!statusPanel.Visible) webView.Focus();
    }

    private void PanFullHd()
    {
        showBottom = !showBottom;
        PositionCaptureWindow();
    }

    private void PositionCaptureWindow()
    {
        var left = captureArea.Left + Math.Max(0, (captureArea.Width - captureSize.Width) / 2);
        var top = showBottom ? captureArea.Bottom - captureSize.Height : captureArea.Top + Math.Max(0, (captureArea.Height - captureSize.Height) / 2);
        CaptureWindow.Position(Handle, new Point(left, top), captureSize);
        UpdateVisibleArea();
    }

    private void UpdateVisibleArea()
    {
        if (webView.CoreWebView2 is not { } browser || !IsGameOrigin(browser.Source)) return;
        var top = captureMode == CaptureMode.FullHd ? Math.Max(0, captureArea.Top - Top) : 0;
        var height = captureMode == CaptureMode.FullHd ? Math.Min(captureSize.Height, captureArea.Height) : 0;
        _ = browser.ExecuteScriptAsync($$"""
            if (document.body) {
                document.body.style.setProperty('--studio-visible-top', ({{top}} / devicePixelRatio) + 'px');
                document.body.style.setProperty('--studio-visible-height', {{height}} ? ({{height}} / devicePixelRatio) + 'px' : '100dvh');
            }
            """);
    }

    private bool SetLayeredCapture(bool enabled)
    {
        if (layeredCapture == enabled) return true;
        layeredCapture = enabled;
        return CaptureWindow.SetLayered(Handle, enabled);
    }

    protected override void WndProc(ref Message message)
    {
        if (captureMode != CaptureMode.Off && CaptureWindow.IsSizingCommand(message)) return;
        base.WndProc(ref message);
        if (captureMode != CaptureMode.Off) CaptureWindow.LockSize(ref message, captureSize);
    }

    protected override void OnFormClosing(FormClosingEventArgs args)
    {
        base.OnFormClosing(args);
        if (!args.Cancel) outputWindow?.Close();
    }

    private async Task OpenStudioOutputAsync()
    {
        if (openingOutput || outputWindow is not null || Disposing || IsDisposed) return;
        var browser = webView.CoreWebView2;
        if (browser is null || !IsOperatorPage(browser.Source))
        {
            MessageBox.Show(this, "Đăng nhập và mở màn hình Đố vui KCN trước khi tạo nguồn Full HD.", Text);
            return;
        }

        openingOutput = true;
        outputButton.Enabled = false;
        try
        {
            var compatible = await browser.ExecuteScriptAsync($$"""
                if (typeof window.getKcnStudioPreviewState === 'function') {
                    window.open('{{OutputUrl.AbsoluteUri}}', '_blank');
                    true;
                } else {
                    false;
                }
                """);
            if (Disposing || IsDisposed) return;
            if (compatible != "true")
            {
                MessageBox.Show(this, "Nguồn Full HD cần giao diện web mới. Hãy mở lại ứng dụng trước phiên LIVE tiếp theo.", Text);
                return;
            }
            if (outputWindow is null)
                MessageBox.Show(this, "Chưa mở được nguồn Full HD. Anh có thể bấm F9 để thử lại.", Text);
        }
        catch (Exception error) when (error is COMException or InvalidOperationException)
        {
            if (!Disposing && !IsDisposed)
                MessageBox.Show(this, "Chưa mở được nguồn Full HD. Anh có thể bấm F9 để thử lại.", Text);
        }
        finally
        {
            openingOutput = false;
            if (!Disposing && !IsDisposed) outputButton.Enabled = true;
        }
    }

    private async Task CreateStudioOutputAsync(CoreWebView2 browser, CoreWebView2NewWindowRequestedEventArgs args)
    {
        if (!openingOutput || outputWindow is not null || !IsOperatorPage(browser.Source))
        {
            args.Handled = true;
            return;
        }
        var deferral = args.GetDeferral();
        var attached = false;
        var output = new StudioOutputForm(OutputUrl, IsGameOrigin);
        outputWindow = output;
        output.FormClosed += (_, _) =>
        {
            outputWindow = null;
            if (Disposing || IsDisposed) return;
            outputButton.Text = "Nguồn Full HD (F9)";
            closeOutputItem.Enabled = false;
        };
        try
        {
            output.Show();
            var target = await output.InitializeAsync(browser.Environment);
            if (Disposing || IsDisposed || output.IsDisposed || !IsOperatorPage(browser.Source))
            {
                output.Close();
                return;
            }
            args.NewWindow = target;
            attached = true;
            outputButton.Text = "Nguồn Full HD: Bật";
            closeOutputItem.Enabled = true;
        }
        catch (Exception error) when (error is COMException or InvalidOperationException)
        {
            output.Close();
        }
        finally
        {
            if (!attached) args.Handled = true;
            deferral.Complete();
        }
    }

    private async Task OpenGameAsync()
    {
        ShowStatus("Đang mở Đố vui KCN…", canRetry: false);
        try
        {
            var browser = webView.CoreWebView2;
            if (browser is null)
            {
                var profile = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "HRPartner", "DoVuiKCN", "WebView2"
                );
                var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: profile);
                if (Disposing || IsDisposed) return;
                await webView.EnsureCoreWebView2Async(environment);
                if (Disposing || IsDisposed) return;
                browser = webView.CoreWebView2 ?? throw new InvalidOperationException("WebView2 failed to initialize.");
                ConfigureBrowser(browser);
            }

            browser.Navigate(GameUrl.AbsoluteUri);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            ShowStatus("Máy chưa có Microsoft Edge WebView2 Runtime. Cài runtime rồi mở lại Đố vui KCN.", canRetry: false);
        }
        catch (Exception error) when (error is COMException or InvalidOperationException or IOException or UnauthorizedAccessException)
        {
            ShowStatus("Không mở được Đố vui KCN. Kiểm tra kết nối và bấm Thử lại.", canRetry: true);
        }
    }

    private void ConfigureBrowser(CoreWebView2 browser)
    {
        browser.Settings.AreHostObjectsAllowed = false;
        browser.Settings.IsWebMessageEnabled = false;
        browser.Settings.IsStatusBarEnabled = false;
        browser.Settings.IsBuiltInErrorPageEnabled = false;
        browser.Settings.IsZoomControlEnabled = false;
        browser.Settings.IsPinchZoomEnabled = false;
        browser.Settings.AreBrowserAcceleratorKeysEnabled = false;

        webView.KeyDown += (_, args) =>
        {
            if (HandleCaptureKey(args.KeyData)) args.SuppressKeyPress = true;
        };
        browser.NavigationStarting += (_, args) =>
        {
            if (args.Uri == OutputUrl.AbsoluteUri)
            {
                args.Cancel = true;
                return;
            }
            if (IsGameOrigin(args.Uri))
            {
                var url = new Uri(args.Uri);
                if (url.AbsolutePath is "/mobile/" or "/mobile" && string.IsNullOrEmpty(url.Query))
                {
                    args.Cancel = true;
                    BeginInvoke(() => browser.Navigate(GameUrl.AbsoluteUri));
                }
                return;
            }
            args.Cancel = true;
            if (args.IsUserInitiated && !args.IsRedirected) OpenExternalLink(args.Uri);
        };
        browser.NewWindowRequested += async (_, args) =>
        {
            if (args.Uri == OutputUrl.AbsoluteUri)
            {
                await CreateStudioOutputAsync(browser, args);
                return;
            }
            args.Handled = true;
            if (!args.IsUserInitiated) return;
            if (IsGameOrigin(args.Uri)) browser.Navigate(args.Uri);
            else OpenExternalLink(args.Uri);
        };
        browser.PermissionRequested += (_, args) =>
        {
            // Windows prompts for the MC camera. The quiz does not use the microphone.
            if (!IsGameOrigin(args.Uri) || args.PermissionKind == CoreWebView2PermissionKind.Microphone)
                args.State = CoreWebView2PermissionState.Deny;
        };
        browser.NavigationCompleted += (_, args) =>
        {
            if (args.IsSuccess)
            {
                statusPanel.Hide();
                UpdateVisibleArea();
                webView.Focus();
            }
            else if (args.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
            {
                ShowStatus("Không kết nối được Đố vui KCN. Kiểm tra Internet rồi bấm Thử lại.", canRetry: true);
            }
        };
        browser.ProcessFailed += (_, args) =>
        {
            if (args.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
                ShowStatus("Cửa sổ trò chơi đã dừng. Đóng và mở lại Đố vui KCN khi anh sẵn sàng.", canRetry: false);
            else if (args.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                ShowStatus("Màn hình trò chơi đã dừng. Bấm Thử lại khi anh sẵn sàng.", canRetry: true);
        };

    }

    private void ShowStatus(string message, bool canRetry)
    {
        if (Disposing || IsDisposed) return;
        status.Text = message;
        retry.Visible = canRetry;
        statusPanel.Show();
    }

    private static bool IsGameOrigin(string target) =>
        Uri.TryCreate(target, UriKind.Absolute, out var url)
        && url.Scheme == Uri.UriSchemeHttps && url.IdnHost == GameUrl.IdnHost
        && url.IsDefaultPort && string.IsNullOrEmpty(url.UserInfo);

    private static bool IsOperatorPage(string target) => IsGameOrigin(target) && new Uri(target) == GameUrl;

    private void OpenExternalLink(string target)
    {
        if (!Uri.TryCreate(target, UriKind.Absolute, out var url)
            || url.Scheme != Uri.UriSchemeHttps || !string.IsNullOrEmpty(url.UserInfo)) return;
        try
        {
            using var browser = Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true });
        }
        catch (Win32Exception)
        {
            BeginInvoke(() => MessageBox.Show(this, "Không mở được trình duyệt mặc định.", Text));
        }
    }
}
