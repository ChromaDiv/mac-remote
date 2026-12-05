using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows.Forms;
using static DeskRemote.Native;

namespace DeskRemote.Helper
{
    /// <summary>Mouse and keyboard injection with SendInput.</summary>
    internal sealed class Input
    {
        public static readonly Input Shared = new Input();

        // Modifiers. The phone speaks Mac: Command is the primary shortcut key, which is Ctrl here.
        static readonly Dictionary<string, ushort> ModKeys = new Dictionary<string, ushort>
        {
            ["cmd"] = 0x11,   // VK_CONTROL
            ["ctrl"] = 0x11,  // VK_CONTROL
            ["opt"] = 0x12,   // VK_MENU (Alt)
            ["shift"] = 0x10, // VK_SHIFT
            ["win"] = 0x5B,   // VK_LWIN
        };

        static readonly Dictionary<string, (ushort vk, bool ext)> Named = new Dictionary<string, (ushort, bool)>
        {
            ["esc"] = (0x1B, false), ["tab"] = (0x09, false), ["return"] = (0x0D, false), ["enter"] = (0x0D, true),
            ["delete"] = (0x08, false), ["fdelete"] = (0x2E, true), ["space"] = (0x20, false),
            ["up"] = (0x26, true), ["down"] = (0x28, true), ["left"] = (0x25, true), ["right"] = (0x27, true),
            ["home"] = (0x24, true), ["end"] = (0x23, true), ["pgup"] = (0x21, true), ["pgdn"] = (0x22, true),
            ["f1"] = (0x70, false), ["f2"] = (0x71, false), ["f3"] = (0x72, false), ["f4"] = (0x73, false),
            ["f5"] = (0x74, false), ["f6"] = (0x75, false), ["f7"] = (0x76, false), ["f8"] = (0x77, false),
            ["f9"] = (0x78, false), ["f10"] = (0x79, false), ["f11"] = (0x7A, false), ["f12"] = (0x7B, false),
        };

        /// <summary>Modifier keys currently held down by "mod" commands (sticky modifiers).</summary>
        readonly HashSet<ushort> heldMods = new HashSet<ushort>();
        readonly HashSet<string> heldButtons = new HashSet<string>();
        double remX, remY, scrollRemX, scrollRemY;

        // ---------------------------------------------------------------- pointer

        /// <summary>
        /// The phone sends Mac points; on a scaled Windows display one point is several pixels.
        /// </summary>
        static double Scale()
        {
            try
            {
                GetCursorPos(out var p);
                var mon = MonitorFromPoint(p, 2 /* MONITOR_DEFAULTTONEAREST */);
                if (GetDpiForMonitor(mon, 0, out uint dpi, out _) == 0 && dpi > 0) return dpi / 96.0;
            }
            catch (Exception) { }
            try { return GetDpiForSystem() / 96.0; } catch (Exception) { return 1; }
        }

        public void Move(double dx, double dy)
        {
            double s = Scale();
            remX += dx * s;
            remY += dy * s;
            int ix = (int)Math.Truncate(remX), iy = (int)Math.Truncate(remY);
            if (ix == 0 && iy == 0) return;
            remX -= ix;
            remY -= iy;
            GetCursorPos(out var p);
            MoveAbsolute(p.X + ix, p.Y + iy);
        }

        /// <summary>Absolute position, 0..1 across the main display.</summary>
        public void MoveTo(double nx, double ny)
        {
            var b = System.Windows.Forms.Screen.PrimaryScreen.Bounds;
            MoveAbsolute(b.Left + (int)Math.Round(Clamp01(nx) * (b.Width - 1)), b.Top + (int)Math.Round(Clamp01(ny) * (b.Height - 1)));
        }

        static double Clamp01(double v) => v < 0 ? 0 : v > 1 ? 1 : v;

        static void MoveAbsolute(int x, int y)
        {
            int vx = GetSystemMetrics(SM_XVIRTUALSCREEN), vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
            int vw = Math.Max(1, GetSystemMetrics(SM_CXVIRTUALSCREEN)), vh = Math.Max(1, GetSystemMetrics(SM_CYVIRTUALSCREEN));
            x = Math.Min(Math.Max(x, vx), vx + vw - 1);
            y = Math.Min(Math.Max(y, vy), vy + vh - 1);
            // Normalised coordinates across the whole virtual desktop (all monitors).
            int ax = (int)Math.Round((x - vx) * 65535.0 / Math.Max(1, vw - 1));
            int ay = (int)Math.Round((y - vy) * 65535.0 / Math.Max(1, vh - 1));
            Send(Mouse(MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK, ax, ay));
        }

        /// <summary>
        /// Scroll by Mac pixels. Windows counts 120 per wheel notch (about three lines); modern apps
        /// accept finer amounts for smooth scrolling. Positive dy scrolls up, as on a Mac.
        /// </summary>
        public void Scroll(double dx, double dy)
        {
            const double PerPixel = 3.0; // 40 px ≈ one notch
            scrollRemY += dy * PerPixel;
            scrollRemX += -dx * PerPixel;
            int y = (int)Math.Truncate(scrollRemY), x = (int)Math.Truncate(scrollRemX);
            scrollRemY -= y;
            scrollRemX -= x;
            var list = new List<INPUT>();
            if (y != 0) list.Add(Mouse(MOUSEEVENTF_WHEEL, data: y));
            if (x != 0) list.Add(Mouse(MOUSEEVENTF_HWHEEL, data: x));
            Send(list.ToArray());
        }

        static (uint down, uint up) ButtonFlags(string b)
        {
            switch (b)
            {
                case "right": return (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP);
                case "middle": return (MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP);
                default: return (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP);
            }
        }

        public void Button(string b, string action)
        {
            var (down, up) = ButtonFlags(b);
            switch (action)
            {
                case "down":
                case "drag":
                    heldButtons.Add(b);
                    Send(Mouse(down));
                    break;
                case "up":
                    heldButtons.Remove(b);
                    Send(Mouse(up));
                    break;
                case "dbl":
                    Send(Mouse(down), Mouse(up), Mouse(down), Mouse(up));
                    break;
                default: // click
                    Send(Mouse(down), Mouse(up));
                    break;
            }
        }

        // ---------------------------------------------------------------- keyboard

        public void SetModifier(string mod, bool down)
        {
            if (!ModKeys.TryGetValue(mod, out var vk)) return;
            if (down)
            {
                if (heldMods.Add(vk)) Send(Key(vk, false, vk == 0x5B));
            }
            else if (heldMods.Remove(vk))
            {
                Send(Key(vk, true, vk == 0x5B));
            }
        }

        /// <summary>Presses the modifiers that aren't already held, runs the key, releases them.</summary>
        void WithMods(IEnumerable<string> mods, ushort vk, bool extended, bool extraShift = false, bool extraCtrl = false, bool extraAlt = false)
        {
            var want = new List<ushort>();
            foreach (var m in mods) if (ModKeys.TryGetValue(m, out var v) && !want.Contains(v)) want.Add(v);
            if (extraShift && !want.Contains(0x10)) want.Add(0x10);
            if (extraCtrl && !want.Contains(0x11)) want.Add(0x11);
            if (extraAlt && !want.Contains(0x12)) want.Add(0x12);
            var press = want.Where(v => !heldMods.Contains(v)).ToList();

            var seq = new List<INPUT>();
            foreach (var m in press) seq.Add(Key(m, false, m == 0x5B));
            seq.Add(Key(vk, false, extended));
            seq.Add(Key(vk, true, extended));
            for (int i = press.Count - 1; i >= 0; i--) seq.Add(Key(press[i], true, press[i] == 0x5B));
            Send(seq.ToArray());
        }

        public void NamedKey(string name, List<string> mods)
        {
            if (Named.TryGetValue(name, out var k)) WithMods(mods, k.vk, k.ext);
        }

        public void CharKey(string ch, List<string> mods)
        {
            if (string.IsNullOrEmpty(ch)) return;
            bool anyMod = mods.Count > 0 || heldMods.Count > 0;
            if (ch.Length == 1)
            {
                short scan = VkKeyScanW(ch[0]);
                if (scan != -1)
                {
                    ushort vk = (ushort)(scan & 0xFF);
                    int state = (scan >> 8) & 0xFF;
                    // With Ctrl/Alt/Win, a letter is its key; Shift only when the layout needs it.
                    WithMods(mods, vk, false, extraShift: (state & 1) != 0, extraCtrl: (state & 2) != 0 && !anyMod, extraAlt: (state & 4) != 0 && !anyMod);
                    return;
                }
            }
            if (!anyMod) TypeText(ch); // not on this keyboard layout: type the character itself
        }

        /// <summary>Types any Unicode text. Newlines and tabs become real Enter/Tab presses.</summary>
        public void TypeText(string s)
        {
            var seq = new List<INPUT>();
            foreach (char c in s.Replace("\r\n", "\n"))
            {
                if (c == '\n' || c == '\r') { seq.Add(Key(0x0D, false)); seq.Add(Key(0x0D, true)); }
                else if (c == '\t') { seq.Add(Key(0x09, false)); seq.Add(Key(0x09, true)); }
                else { seq.Add(Unicode(c, false)); seq.Add(Unicode(c, true)); }
                if (seq.Count >= 200) { Send(seq.ToArray()); seq.Clear(); }
            }
            Send(seq.ToArray());
        }

        /// <summary>Never leave a button or modifier stuck down.</summary>
        public void ReleaseAll()
        {
            var seq = new List<INPUT>();
            foreach (var b in heldButtons) seq.Add(Mouse(ButtonFlags(b).up));
            foreach (var m in heldMods) seq.Add(Key(m, true, m == 0x5B));
            heldButtons.Clear();
            heldMods.Clear();
            Send(seq.ToArray());
        }
    }
}
