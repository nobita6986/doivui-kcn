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
    private static readonly Color StageBackground = Color.FromArgb(7, 17, 36);
    private static readonly Size FullHdPortrait = new(1080, 1920);
    private const int WmGetMinMaxInfo = 0x24;
    private const int WmWindowPosChanging = 0x46;
    private const int WmSysCommand = 0x112;
    private const int LayeredStyle = 0x80000;
    private const int ExtendedStyleIndex = -20;

    private readonly WebView2 webView = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = StageBackground };
    private readonly ToolStrip stageTools = new()
    {
        Dock = DockStyle.Top,
        GripStyle = ToolStripGripStyle.Hidden,
        BackColor = Color.FromArgb(23, 35, 54),
    };
    private readonly TableLayoutPanel statusPanel = new()
    {
        Dock = DockStyle.Fill,
        BackColor = StageBackground,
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

    private enum CaptureMode { Off, Fit, FullHd }

    public GameForm()
    {
        Text = "Đố vui KCN — TikTok LIVE Studio";
        Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = StageBackground;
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
        var fullHdButton = new ToolStripButton("Full HD dọc (Shift+F11)") { ForeColor = Color.White };
        fullHdButton.ToolTipText = "Nguồn 1080×1920. F8 đổi phần trên/dưới trên màn hình thấp.";
        fullHdButton.Click += (_, _) => SetLiveFrame(CaptureMode.FullHd);
        stageTools.Items.Add(fitButton);
        stageTools.Items.Add(fullHdButton);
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
        captureSize = mode == CaptureMode.FullHd ? FullHdPortrait : fitted;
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
        const uint keepActivationAndOrder = 0x10 | 0x04;
        NativeMethods.SetWindowPos(Handle, 0, left, top, captureSize.Width, captureSize.Height, keepActivationAndOrder);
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
        var style = NativeMethods.GetWindowLongPtr(Handle, ExtendedStyleIndex);
        NativeMethods.SetWindowLongPtr(Handle, ExtendedStyleIndex, enabled ? style | LayeredStyle : style & ~LayeredStyle);
        layeredCapture = enabled;
        const uint useAlpha = 2;
        return !enabled || NativeMethods.SetLayeredWindowAttributes(Handle, 0, 255, useAlpha);
    }

    protected override void WndProc(ref Message message)
    {
        if (captureMode != CaptureMode.Off && message.Msg == WmSysCommand)
        {
            var command = message.WParam.ToInt64() & 0xFFF0;
            if (command is 0xF000 or 0xF020 or 0xF030) return; // Size, minimize, maximize.
        }
        base.WndProc(ref message);
        if (captureMode == CaptureMode.Off) return;
        if (message.Msg == WmGetMinMaxInfo)
        {
            var constraints = Marshal.PtrToStructure<NativeMethods.MinMaxInfo>(message.LParam);
            constraints.MinTrackSize = constraints.MaxTrackSize = captureSize;
            Marshal.StructureToPtr(constraints, message.LParam, false);
        }
        else if (message.Msg == WmWindowPosChanging)
        {
            var position = Marshal.PtrToStructure<NativeMethods.WindowPosition>(message.LParam);
            position.Width = captureSize.Width;
            position.Height = captureSize.Height;
            Marshal.StructureToPtr(position, message.LParam, false);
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
        browser.NewWindowRequested += (_, args) =>
        {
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

    private static class NativeMethods
    {
        [StructLayout(LayoutKind.Sequential)]
        internal struct MinMaxInfo
        {
            public Point Reserved, MaxSize, MaxPosition;
            public Size MinTrackSize, MaxTrackSize;
        }

        [StructLayout(LayoutKind.Sequential)]
        internal struct WindowPosition
        {
            public nint Window, After;
            public int X, Y, Width, Height;
            public uint Flags;
        }

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
        internal static extern nint GetWindowLongPtr(nint window, int index);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")]
        internal static extern nint SetWindowLongPtr(nint window, int index, nint value);

        [DllImport("user32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        internal static extern bool SetLayeredWindowAttributes(nint window, uint color, byte opacity, uint flags);

        [DllImport("user32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        internal static extern bool SetWindowPos(nint window, nint after, int x, int y, int width, int height, uint flags);
    }
}
