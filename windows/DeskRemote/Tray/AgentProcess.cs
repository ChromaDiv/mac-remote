using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using static DeskRemote.Native;

namespace DeskRemote
{
    /// <summary>
    /// Runs the bundled agent (node\node.exe agent\agent.js --events) and turns its stdout events
    /// into state. The agent's stdin is a pipe held by this process: when the app quits, the pipe
    /// closes and the agent shuts down, releasing any held keys or buttons. A job object makes sure
    /// it also goes away if the app crashes.
    /// </summary>
    internal sealed class AgentProcess
    {
        public enum RelayState { Connecting, Online, Offline, Off }

        public sealed class State
        {
            public bool Running;
            public RelayState Relay = RelayState.Connecting;
            public string PairingUrl;
            public string LanUrl;
            public string Phone;      // who is connected, null when no phone
            public string LastError;
        }

        public State Current { get; } = new State();
        public event Action Changed;

        readonly SynchronizationContext ui;
        readonly JavaScriptSerializer json = new JavaScriptSerializer();
        readonly IntPtr job;
        Process proc;
        bool stopping;
        int restarts;
        DateTime startedAt;
        string extraArgs = "";

        public static readonly string AppDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        public static readonly string DataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DeskRemote");
        public static readonly string LogPath = Path.Combine(DataDir, "desk-remote.log");
        static readonly object LogLock = new object();

        public AgentProcess()
        {
            ui = SynchronizationContext.Current ?? new SynchronizationContext();
            Directory.CreateDirectory(DataDir);
            job = CreateJobObject(IntPtr.Zero, null);
            var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            SetInformationJobObject(job, JobObjectExtendedLimitInformation, ref info, (uint)Marshal.SizeOf(info));
            // Start the log over past 5 MB.
            try { if (File.Exists(LogPath) && new FileInfo(LogPath).Length > 5_000_000) File.WriteAllText(LogPath, ""); } catch (Exception) { }
        }

        public void Start()
        {
            stopping = false;
            string node = Path.Combine(AppDir, "node", "node.exe");
            string script = Path.Combine(AppDir, "agent", "agent.js");
            if (!File.Exists(node) || !File.Exists(script))
            {
                Set(s => s.LastError = "The app is incomplete (node or agent missing). Reinstall Desk Remote.");
                return;
            }
            var psi = new ProcessStartInfo(node, $"\"{script}\" --events --no-qr{extraArgs}")
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8,
                WorkingDirectory = AppDir,
            };
            extraArgs = "";
            // The helper is this app's own executable, started with --helper.
            psi.EnvironmentVariables["MACREMOTE_HELPER"] = Path.Combine(AppDir, "DeskRemote.exe");
            psi.EnvironmentVariables["MACREMOTE_HELPER_ARGS"] = "--helper";
            psi.EnvironmentVariables["MACREMOTE_WEB"] = Path.Combine(AppDir, "web");
            psi.EnvironmentVariables["NODE_ENV"] = "production";

            var p = new Process { StartInfo = psi, EnableRaisingEvents = true };
            p.OutputDataReceived += (s, e) => { if (e.Data != null) ui.Post(_ => OnLine(e.Data), null); };
            p.ErrorDataReceived += (s, e) => { if (e.Data != null) LogLine(e.Data); };
            p.Exited += (s, e) => { int code = SafeExitCode(p); ui.Post(_ => Exited(code), null); };
            try
            {
                p.Start();
            }
            catch (Exception e)
            {
                Set(s => s.LastError = "Couldn't start the agent: " + e.Message);
                return;
            }
            try { AssignProcessToJobObject(job, p.Handle); } catch (Exception) { }
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
            proc = p;
            startedAt = DateTime.Now;
            Set(s => { s.Running = true; s.LastError = null; });
        }

        static int SafeExitCode(Process p)
        {
            try { return p.ExitCode; } catch (Exception) { return -1; }
        }

        public void Stop()
        {
            stopping = true;
            var p = proc;
            if (p == null) return;
            // Closing stdin asks the agent to shut down cleanly; killing it is the fallback.
            try { p.StandardInput.Close(); } catch (Exception) { }
            ThreadPool.QueueUserWorkItem(_ => { try { if (!p.WaitForExit(2000)) p.Kill(); } catch (Exception) { } });
        }

        /// <summary>Restarts the agent; with rotate, it makes a new pairing code first.</summary>
        public void Restart(bool rotateToken = false)
        {
            if (rotateToken) extraArgs = " --rotate-token";
            restarts = 0;
            var p = proc;
            if (p == null || p.HasExited) { Start(); return; }
            // Exited() starts it again once it's gone.
            try { p.StandardInput.Close(); } catch (Exception) { }
            ThreadPool.QueueUserWorkItem(_ => { try { if (!p.WaitForExit(2000)) p.Kill(); } catch (Exception) { } });
        }

        void Exited(int code)
        {
            proc = null;
            Set(s => { s.Running = false; s.Phone = null; });
            if (stopping) return;
            if ((DateTime.Now - startedAt).TotalSeconds > 60) restarts = 0;
            restarts++;
            double delay = extraArgs.Length > 0 ? 0.2 : Math.Min(30, Math.Pow(2, restarts - 1));
            Set(s => s.LastError = code == 0 || extraArgs.Length > 0 ? null : $"The agent stopped (code {code}); restarting…");
            var timer = new System.Windows.Forms.Timer { Interval = (int)(delay * 1000) };
            timer.Tick += (s, e) => { timer.Dispose(); if (!stopping && proc == null) Start(); };
            timer.Start();
        }

        void OnLine(string line)
        {
            Dictionary<string, object> obj;
            try { obj = json.DeserializeObject(line) as Dictionary<string, object>; } catch (Exception) { return; }
            if (obj == null || !(obj.TryGetValue("ev", out var evObj) && evObj is string ev)) return;
            switch (ev)
            {
                case "ready":
                    Set(s =>
                    {
                        s.PairingUrl = obj.TryGetValue("pairing", out var p) ? p as string : null;
                        s.LanUrl = obj.TryGetValue("lan", out var l) ? l as string : null;
                        if (obj.TryGetValue("relay", out var r) && r == null) s.Relay = RelayState.Off;
                    });
                    break;
                case "relay":
                    Set(s =>
                    {
                        string st = obj.TryGetValue("status", out var v) ? v as string : "";
                        s.Relay = st == "online" ? RelayState.Online : st == "connecting" ? RelayState.Connecting : st == "off" ? RelayState.Off : RelayState.Offline;
                    });
                    break;
                case "phone":
                    Set(s =>
                    {
                        bool connected = obj.TryGetValue("connected", out var c) && c is bool b && b;
                        if (connected)
                        {
                            string client = obj.TryGetValue("client", out var cl) ? cl as string : null;
                            s.Phone = string.IsNullOrEmpty(client) ? "Phone" : client;
                            Settings.HasPaired = true;
                        }
                        else s.Phone = null;
                    });
                    break;
            }
        }

        void Set(Action<State> change)
        {
            change(Current);
            Changed?.Invoke();
        }

        public static void LogLine(string line)
        {
            lock (LogLock)
            {
                try { File.AppendAllText(LogPath, line + Environment.NewLine); } catch (Exception) { }
            }
        }
    }
}
