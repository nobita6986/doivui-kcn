using System.Runtime.InteropServices;

namespace DoVuiKCN;

internal static class CaptureWindow
{
    internal static readonly Color Background = Color.FromArgb(7, 17, 36);
    internal static readonly Size FullHdPortrait = new(1080, 1920);

    private const int WmGetMinMaxInfo = 0x24;
    private const int WmWindowPosChanging = 0x46;
    private const int WmSysCommand = 0x112;
    private const int LayeredStyle = 0x80000;
    private const int ExtendedStyleIndex = -20;

    internal static bool IsSizingCommand(Message message) =>
        message.Msg == WmSysCommand && (message.WParam.ToInt64() & 0xFFF0) is 0xF000 or 0xF020 or 0xF030;

    internal static void LockSize(ref Message message, Size size)
    {
        if (message.Msg == WmGetMinMaxInfo)
        {
            var constraints = Marshal.PtrToStructure<MinMaxInfo>(message.LParam);
            constraints.MinTrackSize = constraints.MaxTrackSize = size;
            Marshal.StructureToPtr(constraints, message.LParam, false);
        }
        else if (message.Msg == WmWindowPosChanging)
        {
            var position = Marshal.PtrToStructure<WindowPosition>(message.LParam);
            position.Width = size.Width;
            position.Height = size.Height;
            Marshal.StructureToPtr(position, message.LParam, false);
        }
    }

    internal static bool SetLayered(nint window, bool enabled)
    {
        var style = GetWindowLongPtr(window, ExtendedStyleIndex);
        SetWindowLongPtr(window, ExtendedStyleIndex, enabled ? style | LayeredStyle : style & ~LayeredStyle);
        const uint useAlpha = 2;
        return !enabled || SetLayeredWindowAttributes(window, 0, 255, useAlpha);
    }

    internal static bool Position(nint window, Point position, Size size, bool behind = false)
    {
        const uint noActivate = 0x10;
        const uint noZOrder = 0x04;
        const int bottom = 1;
        return SetWindowPos(window, behind ? bottom : 0, position.X, position.Y, size.Width, size.Height,
            behind ? noActivate : noActivate | noZOrder);
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MinMaxInfo
    {
        public Point Reserved, MaxSize, MaxPosition;
        public Size MinTrackSize, MaxTrackSize;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct WindowPosition
    {
        public nint Window, After;
        public int X, Y, Width, Height;
        public uint Flags;
    }

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
    private static extern nint GetWindowLongPtr(nint window, int index);

    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")]
    private static extern nint SetWindowLongPtr(nint window, int index, nint value);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetLayeredWindowAttributes(nint window, uint color, byte opacity, uint flags);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWindowPos(nint window, nint after, int x, int y, int width, int height, uint flags);
}
