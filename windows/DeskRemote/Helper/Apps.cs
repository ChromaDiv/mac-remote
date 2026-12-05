using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using static DeskRemote.Native;

namespace DeskRemote.Helper
{
    /// <summary>
    /// Running apps (processes with a visible top-level window), the Start menu's apps, and
    /// switching between them. Apps are identified by their executable name ("chrome.exe"); Start
    /// menu entries by their shell:AppsFolder id.
    /// </summary>
    internal static class Apps
    {
        sealed class Win
        {
            public IntPtr Hwnd;
            public uint Pid;
            public string Title;
        }

        /// <summary>Top-level windows that the taskbar would show (front to back).</summary>
        static List<Win> AppWindows()
        {
            var list = new List<Win>();
            EnumWindows((h, _) =>
            {
                if (!IsWindowVisible(h) || GetWindow(h, GW_OWNER) != IntPtr.Zero) return true;
                long ex = 0;
                try { ex = GetWindowLongPtr(h, GWL_EXSTYLE).ToInt64(); } catch (Exception) { }
                if ((ex & WS_EX_TOOLWINDOW) != 0) return true;
                if (DwmGetWindowAttribute(h, DWMWA_CLOAKED, out int cloaked, 4) == 0 && cloaked != 0) return true; // other desktops, suspended UWP
                int len = GetWindowTextLength(h);
                if (len == 0) return true;
                var sb = new StringBuilder(len + 1);
                GetWindowText(h, sb, sb.Capacity);
                GetWindowThreadProcessId(h, out uint pid);
                if (pid == (uint)Process.GetCurrentProcess().Id) return true;
                list.Add(new Win { Hwnd = h, Pid = pid, Title = sb.ToString() });
                return true;
            }, IntPtr.Zero);
            return list;
        }

        static string ExeName(string path) => path == null ? null : Path.GetFileName(path).ToLowerInvariant();

        static string FriendlyName(string path, string fallback)
        {
            try
            {
                var info = FileVersionInfo.GetVersionInfo(path);
                if (!string.IsNullOrWhiteSpace(info.FileDescription)) return info.FileDescription.Trim();
                if (!string.IsNullOrWhiteSpace(info.ProductName)) return info.ProductName.Trim();
            }
            catch (Exception) { }
            return fallback;
        }

        public static List<Dictionary<string, object>> Running(bool icons)
        {
            IntPtr front = GetForegroundWindow();
            GetWindowThreadProcessId(front, out uint frontPid);
            var seen = new Dictionary<string, Dictionary<string, object>>();
            var result = new List<Dictionary<string, object>>();
            foreach (var w in AppWindows())
            {
                string path = ProcessPath(w.Pid);
                string exe = ExeName(path) ?? $"pid{w.Pid}";
                // UWP apps all run inside ApplicationFrameHost: name them by the window title.
                bool frameHost = exe == "applicationframehost.exe";
                string key = frameHost ? "uwp:" + w.Title : exe;
                if (seen.TryGetValue(key, out var existing))
                {
                    if (w.Pid == frontPid) existing["active"] = true;
                    continue;
                }
                var app = new Dictionary<string, object>
                {
                    ["pid"] = (int)w.Pid,
                    ["name"] = frameHost ? w.Title : FriendlyName(path, Path.GetFileNameWithoutExtension(exe)),
                    ["bundleId"] = frameHost ? key : exe,
                    ["active"] = w.Pid == frontPid,
                    ["hidden"] = IsIconic(w.Hwnd),
                };
                if (icons && path != null && !frameHost) { var i = FileIcon(path); if (i != null) app["icon"] = i; }
                seen[key] = app;
                result.Add(app);
            }
            return result;
        }

        public static Dictionary<string, object> Frontmost()
        {
            IntPtr h = GetForegroundWindow();
            GetWindowThreadProcessId(h, out uint pid);
            int len = GetWindowTextLength(h);
            var sb = new StringBuilder(len + 1);
            GetWindowText(h, sb, sb.Capacity);
            string path = ProcessPath(pid);
            string exe = ExeName(path) ?? "";
            return new Dictionary<string, object>
            {
                ["pid"] = (int)pid,
                ["name"] = path != null ? FriendlyName(path, Path.GetFileNameWithoutExtension(exe)) : "",
                ["bundleId"] = exe,
                ["windowTitle"] = sb.ToString(),
            };
        }

        static Win MainWindow(int? pid, string bundleId)
        {
            foreach (var w in AppWindows())
            {
                if (pid != null && w.Pid == (uint)pid.Value) return w;
                if (bundleId != null)
                {
                    if (bundleId.StartsWith("uwp:") ? "uwp:" + w.Title == bundleId : ExeName(ProcessPath(w.Pid)) == bundleId.ToLowerInvariant()) return w;
                }
            }
            return null;
        }

        /// <summary>
        /// Brings a window to the front. Windows only lets the app the user is using take focus;
        /// a synthetic Alt press (we are the input source) lifts that restriction.
        /// </summary>
        public static void Focus(IntPtr hwnd)
        {
            if (IsIconic(hwnd)) ShowWindow(hwnd, SW_RESTORE);
            Send(Native.Key(0x12, false), Native.Key(0x12, true));
            if (!SetForegroundWindow(hwnd))
            {
                uint fg = GetWindowThreadProcessId(GetForegroundWindow(), out _);
                uint me = GetCurrentThreadId();
                AttachThreadInput(me, fg, true);
                BringWindowToTop(hwnd);
                SetForegroundWindow(hwnd);
                AttachThreadInput(me, fg, false);
            }
        }

        public static string Activate(int? pid, string bundleId)
        {
            var w = MainWindow(pid, bundleId);
            if (w == null)
            {
                if (!string.IsNullOrEmpty(bundleId)) return Launch(bundleId);
                return "App not running";
            }
            Focus(w.Hwnd);
            return null;
        }

        public static string Hide(int pid)
        {
            var w = MainWindow(pid, null);
            if (w == null) return "App not running";
            ShowWindow(w.Hwnd, SW_MINIMIZE);
            return null;
        }

        /// <summary>Asks the app to close (it may ask to save), like clicking its close button.</summary>
        public static string Quit(int pid)
        {
            var w = MainWindow(pid, null);
            if (w == null) return "App not running";
            PostMessage(w.Hwnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
            return null;
        }

        public static string Launch(string id)
        {
            if (string.IsNullOrWhiteSpace(id)) return "No app";
            try
            {
                // A running app's executable name: switch to it.
                if (id.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) && !id.Contains("\\"))
                {
                    var w = MainWindow(null, id);
                    if (w != null) { Focus(w.Hwnd); return null; }
                    Process.Start(new ProcessStartInfo(id) { UseShellExecute = true });
                    return null;
                }
                if (id.StartsWith("uwp:")) return "App not running";
                // A Start menu app (AppUserModelID or a known-folder path).
                Process.Start(new ProcessStartInfo("explorer.exe", "shell:AppsFolder\\" + id) { UseShellExecute = true });
                return null;
            }
            catch (Exception e) { return "Couldn't open the app: " + e.Message; }
        }

        // ---------------------------------------------------------------- Start menu apps

        static readonly string[] Skip = { "uninstall", "readme", "release notes", "help", "documentation", "website", "license", "manual" };

        public static List<Dictionary<string, object>> Installed(bool icons)
        {
            var result = new List<Dictionary<string, object>>();
            var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            try
            {
                var type = Type.GetTypeFromProgID("Shell.Application");
                dynamic shell = Activator.CreateInstance(type);
                dynamic folder = shell.NameSpace("shell:AppsFolder");
                foreach (dynamic item in folder.Items())
                {
                    string name = item.Name;
                    string id = item.Path;
                    if (string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(id)) continue;
                    string lower = name.ToLowerInvariant();
                    if (Skip.Any(s => lower.Contains(s))) continue;
                    if (id.StartsWith("http", StringComparison.OrdinalIgnoreCase)) continue;
                    if (!names.Add(name)) continue;
                    var app = new Dictionary<string, object> { ["name"] = name, ["bundleId"] = id, ["path"] = id };
                    if (icons) { var i = ShellIcon("shell:AppsFolder\\" + id); if (i != null) app["icon"] = i; }
                    result.Add(app);
                }
            }
            catch (Exception e) { HelperMain.Log("Start menu apps: " + e.Message); }
            result.Sort((a, b) => string.Compare((string)a["name"], (string)b["name"], StringComparison.CurrentCultureIgnoreCase));
            return result;
        }

        // ---------------------------------------------------------------- icons

        static string FileIcon(string path)
        {
            var info = new SHFILEINFO();
            IntPtr r = SHGetFileInfo(path, 0, ref info, (uint)Marshal.SizeOf(info), SHGFI_ICON | SHGFI_LARGEICON);
            if (r == IntPtr.Zero || info.hIcon == IntPtr.Zero) return null;
            try
            {
                using (var icon = Icon.FromHandle(info.hIcon))
                using (var bmp = icon.ToBitmap())
                    return Png(bmp);
            }
            catch (Exception) { return null; }
            finally { DestroyIcon(info.hIcon); }
        }

        /// <summary>Icon for any shell item (including Store apps) at 64 px, with transparency.</summary>
        static string ShellIcon(string parsingName)
        {
            try
            {
                var iid = typeof(IShellItemImageFactory).GUID;
                if (SHCreateItemFromParsingName(parsingName, IntPtr.Zero, ref iid, out var factory) != 0 || factory == null) return null;
                try
                {
                    if (factory.GetImage(new SIZE { cx = 64, cy = 64 }, 0x0 /* SIIGBF_RESIZETOFIT */, out IntPtr hbmp) != 0) return null;
                    try
                    {
                        using (var bmp = ArgbBitmap(hbmp)) return bmp == null ? null : Png(bmp);
                    }
                    finally { DeleteObject(hbmp); }
                }
                finally { Marshal.ReleaseComObject(factory); }
            }
            catch (Exception) { return null; }
        }

        /// <summary>Image.FromHbitmap drops the alpha channel; copy the 32-bit DIB bits instead.</summary>
        static Bitmap ArgbBitmap(IntPtr hbmp)
        {
            var dib = new DIBSECTION();
            if (GetObject(hbmp, Marshal.SizeOf(typeof(DIBSECTION)), ref dib) == 0 || dib.dsBm.bmBits == IntPtr.Zero || dib.dsBm.bmBitsPixel != 32)
            {
                using (var b = Image.FromHbitmap(hbmp)) return new Bitmap(b);
            }
            int w = dib.dsBm.bmWidth, h = dib.dsBm.bmHeight;
            var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb);
            var data = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
            try
            {
                int stride = dib.dsBm.bmWidthBytes;
                var row = new byte[stride];
                bool bottomUp = dib.dsBmih.biHeight > 0;
                for (int y = 0; y < h; y++)
                {
                    int src = bottomUp ? h - 1 - y : y;
                    Marshal.Copy(dib.dsBm.bmBits + src * stride, row, 0, stride);
                    Marshal.Copy(row, 0, data.Scan0 + y * data.Stride, Math.Min(stride, data.Stride));
                }
            }
            finally { bmp.UnlockBits(data); }
            return bmp;
        }

        public static string Png(Image img)
        {
            using (var ms = new MemoryStream())
            {
                img.Save(ms, ImageFormat.Png);
                return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
            }
        }

        [StructLayout(LayoutKind.Sequential)] struct SIZE { public int cx, cy; }

        [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IShellItemImageFactory
        {
            [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr phbm);
        }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = true)]
        static extern int SHCreateItemFromParsingName(string path, IntPtr pbc, ref Guid riid, out IShellItemImageFactory item);

        [StructLayout(LayoutKind.Sequential)]
        struct BITMAP
        {
            public int bmType, bmWidth, bmHeight, bmWidthBytes;
            public ushort bmPlanes, bmBitsPixel;
            public IntPtr bmBits;
        }
        [StructLayout(LayoutKind.Sequential)]
        struct BITMAPINFOHEADER
        {
            public uint biSize;
            public int biWidth, biHeight;
            public ushort biPlanes, biBitCount;
            public uint biCompression, biSizeImage;
            public int biXPelsPerMeter, biYPelsPerMeter;
            public uint biClrUsed, biClrImportant;
        }
        [StructLayout(LayoutKind.Sequential)]
        struct DIBSECTION
        {
            public BITMAP dsBm;
            public BITMAPINFOHEADER dsBmih;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 3)] public uint[] dsBitfields;
            public IntPtr dshSection;
            public uint dsOffset;
        }
        [DllImport("gdi32.dll")] static extern int GetObject(IntPtr h, int size, ref DIBSECTION obj);
    }
}
