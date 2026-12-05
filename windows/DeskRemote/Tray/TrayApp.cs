using System;
using System.Diagnostics;
using System.Drawing;
using System.Threading;
using System.Windows.Forms;

namespace DeskRemote
{
    /// <summary>The tray icon and its menu.</summary>
    internal sealed class TrayApp : ApplicationContext
    {
        readonly NotifyIcon icon;
        readonly ContextMenuStrip menu;
        readonly ToolStripMenuItem statusItem, loginItem;
        readonly AgentProcess agent;
        readonly RegisteredWaitHandle showWait;
        SetupForm setup;

        public static Icon AppIcon(Size size)
        {
            using (var s = typeof(TrayApp).Assembly.GetManifestResourceStream("DeskRemote.app.ico"))
                return s == null ? SystemIcons.Application : new Icon(s, size);
        }

        public TrayApp(EventWaitHandle show, bool background)
        {
            SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());
            var ui = SynchronizationContext.Current;

            menu = new ContextMenuStrip { ShowImageMargin = false, Font = new Font("Segoe UI", 9.5f) };
            statusItem = new ToolStripMenuItem("Starting…") { Enabled = false };
            loginItem = new ToolStripMenuItem("Start at sign-in", null, (s, e) => { Settings.StartAtLogin = !Settings.StartAtLogin; Refresh(); });
            menu.Items.Add(statusItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(new ToolStripMenuItem("Connect Phone…", null, (s, e) => ShowSetup()) { Font = new Font("Segoe UI", 9.5f, FontStyle.Bold) });
            menu.Items.Add(new ToolStripMenuItem("Copy Pairing Link", null, (s, e) => CopyLink()));
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(loginItem);
            menu.Items.Add(new ToolStripMenuItem("Restart Agent", null, (s, e) => agent.Restart()));
            menu.Items.Add(new ToolStripMenuItem("Open Log", null, (s, e) => OpenLog()));
            menu.Items.Add(new ToolStripMenuItem("About Desk Remote", null, (s, e) => About()));
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(new ToolStripMenuItem("Quit Desk Remote", null, (s, e) => Quit()));

            icon = new NotifyIcon
            {
                Icon = AppIcon(SystemInformation.SmallIconSize),
                Text = "Desk Remote",
                ContextMenuStrip = menu,
                Visible = true,
            };
            icon.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) ShowSetup(); };

            agent = new AgentProcess();
            agent.Changed += Refresh;
            agent.Start();
            Refresh();

            // A second launch of the app (Start menu, installer) opens the setup window here.
            showWait = ThreadPool.RegisterWaitForSingleObject(show, (_, __) => ui.Post(x => ShowSetup(), null), null, -1, false);

            // First run: walk the user through connecting a phone.
            if (!background || !Settings.HasPaired) ui.Post(_ => ShowSetup(), null);
        }

        string StatusText()
        {
            var s = agent.Current;
            if (s.LastError != null) return s.LastError;
            if (!s.Running) return "Starting…";
            if (s.Phone != null) return $"Connected: {s.Phone}";
            switch (s.Relay)
            {
                case AgentProcess.RelayState.Online: return "Ready: open Desk Remote on your phone";
                case AgentProcess.RelayState.Connecting: return "Connecting…";
                case AgentProcess.RelayState.Off: return "Ready (local network only)";
                default: return "Offline: waiting for the internet";
            }
        }

        void Refresh()
        {
            string text = StatusText();
            statusItem.Text = text;
            loginItem.Checked = Settings.StartAtLogin;
            // Tray tooltips are limited to 63 characters.
            string tip = "Desk Remote: " + text;
            icon.Text = tip.Length > 63 ? tip.Substring(0, 63) : tip;
            setup?.ShowState(agent.Current, text);
        }

        void ShowSetup()
        {
            if (setup == null || setup.IsDisposed)
            {
                setup = new SetupForm(
                    newCode: () => agent.Restart(rotateToken: true),
                    copyLink: CopyLink);
                setup.ShowState(agent.Current, StatusText());
            }
            setup.Show();
            if (setup.WindowState == FormWindowState.Minimized) setup.WindowState = FormWindowState.Normal;
            setup.Activate();
        }

        void CopyLink()
        {
            var url = agent.Current.PairingUrl;
            if (string.IsNullOrEmpty(url)) return;
            try { Clipboard.SetText(url); } catch (Exception) { }
            icon.ShowBalloonTip(2000, "Desk Remote", "Pairing link copied. In the phone app, tap “Paste pairing link”.", ToolTipIcon.None);
        }

        static void About()
        {
            var version = System.Diagnostics.FileVersionInfo.GetVersionInfo(typeof(TrayApp).Assembly.Location).ProductVersion;
            var r = MessageBox.Show($"Desk Remote {version}\nby ChromaDiv\n\nFree and open source. Open the project page?", "About Desk Remote", MessageBoxButtons.YesNo, MessageBoxIcon.Information);
            if (r == DialogResult.Yes) Open("https://github.com/ChromaDiv/mac-remote");
        }

        static void OpenLog()
        {
            if (!System.IO.File.Exists(AgentProcess.LogPath)) System.IO.File.WriteAllText(AgentProcess.LogPath, "");
            Open(AgentProcess.LogPath);
        }

        static void Open(string target)
        {
            try { Process.Start(new ProcessStartInfo(target) { UseShellExecute = true }); } catch (Exception) { }
        }

        void Quit()
        {
            showWait.Unregister(null);
            agent.Stop();
            icon.Visible = false;
            icon.Dispose();
            // Give the agent a moment to release held keys, then leave.
            var t = new System.Windows.Forms.Timer { Interval = 600 };
            t.Tick += (s, e) => { t.Dispose(); ExitThread(); };
            t.Start();
        }
    }
}
