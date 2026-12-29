using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DoVuiKCN;

internal sealed class GameForm : Form
{
    private static readonly Uri GameUrl = new("https://live.hrpartner.vn/mobile/");
    private static readonly Color StageBackground = Color.FromArgb(7, 17, 36);

    private readonly WebView2 webView = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = StageBackground };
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

    public GameForm()
    {
        Text = "Đố vui KCN";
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
        Controls.Add(webView);
        Controls.Add(statusPanel);
        statusPanel.BringToFront();

        retry.Click += async (_, _) => await OpenGameAsync();
        Shown += async (_, _) => await OpenGameAsync();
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

        browser.NavigationStarting += (_, args) =>
        {
            if (IsGameOrigin(args.Uri)) return;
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
}
