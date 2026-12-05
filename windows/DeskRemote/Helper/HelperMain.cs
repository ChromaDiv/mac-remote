using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace DeskRemote.Helper
{
    /// <summary>
    /// The input helper: one JSON command per line on stdin, JSON replies and logs on stdout (the
    /// same protocol as the macOS helper). Exits, releasing anything held, when stdin closes, so it
    /// can never outlive the agent.
    /// </summary>
    internal static class HelperMain
    {
        public const string Version = "1.0.0";

        static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        static readonly object OutLock = new object();
        static Stream stdout;

        static readonly BlockingCollection<Dictionary<string, object>> Queue = new BlockingCollection<Dictionary<string, object>>();

        public static int Run(string[] args)
        {
            stdout = Console.OpenStandardOutput();
            Native.timeBeginPeriod(1); // 1 ms timers: smooth pointer and key timing

            if (Array.IndexOf(args, "--check") >= 0)
            {
                Send(Permissions());
                return 0;
            }

            var reader = new Thread(ReadLoop) { IsBackground = true, Name = "stdin" };
            reader.Start();
            Send(new Dictionary<string, object> { ["ready"] = true, ["version"] = Version, ["permissions"] = Permissions() });

            // Commands run on this (STA) thread: the clipboard and the shell need it.
            var batch = new List<Dictionary<string, object>>();
            while (true)
            {
                Dictionary<string, object> first;
                try { first = Queue.Take(); }
                catch (InvalidOperationException) { break; } // stdin closed
                batch.Clear();
                batch.Add(first);
                while (Queue.TryTake(out var more)) batch.Add(more);
                Drain(batch);
            }
            Input.Shared.ReleaseAll();
            return 0;
        }

        static void ReadLoop()
        {
            using (var stdin = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)))
            {
                string line;
                while ((line = stdin.ReadLine()) != null)
                {
                    if (line.Length == 0) continue;
                    try
                    {
                        if (Json.DeserializeObject(line) is Dictionary<string, object> cmd) Queue.Add(cmd);
                    }
                    catch (Exception) { /* ignore malformed lines */ }
                }
            }
            Queue.CompleteAdding();
        }

        /// <summary>Merges consecutive moves/scrolls so a backlog collapses into one event.</summary>
        static void Drain(List<Dictionary<string, object>> batch)
        {
            int i = 0;
            while (i < batch.Count)
            {
                var cmd = batch[i];
                string c = Str(cmd, "c");
                if (c == "move" || c == "scroll")
                {
                    double dx = Num(cmd, "dx") ?? 0, dy = Num(cmd, "dy") ?? 0;
                    while (i + 1 < batch.Count && Str(batch[i + 1], "c") == c)
                    {
                        i++;
                        dx += Num(batch[i], "dx") ?? 0;
                        dy += Num(batch[i], "dy") ?? 0;
                    }
                    cmd["dx"] = dx;
                    cmd["dy"] = dy;
                }
                try { Handle(cmd); }
                catch (Exception e) { Fail(Int(cmd, "id"), e.Message); }
                i++;
            }
        }

        static void Handle(Dictionary<string, object> cmd)
        {
            int? id = Int(cmd, "id");
            var input = Input.Shared;
            switch (Str(cmd, "c") ?? "")
            {
                case "move": input.Move(Num(cmd, "dx") ?? 0, Num(cmd, "dy") ?? 0); break;
                case "moveTo": input.MoveTo(Num(cmd, "x") ?? 0.5, Num(cmd, "y") ?? 0.5); break;
                case "scroll": input.Scroll(Num(cmd, "dx") ?? 0, Num(cmd, "dy") ?? 0); break;
                case "button": input.Button(Str(cmd, "b") ?? "left", Str(cmd, "a") ?? "click"); break;
                case "key":
                    var mods = Strings(cmd, "mods");
                    if (Str(cmd, "k") is string k) input.NamedKey(k, mods);
                    else if (Str(cmd, "ch") is string ch) input.CharKey(ch, mods);
                    Reply(id, null);
                    break;
                case "mod": input.SetModifier(Str(cmd, "m") ?? "", Bool(cmd, "down") ?? false); break;
                case "text": input.TypeText(Str(cmd, "s") ?? ""); Reply(id, null); break;
                case "media": Media.Key(Str(cmd, "k") ?? ""); Reply(id, null); break;
                case "volume":
                    if (Media.SetVolume(Num(cmd, "v") ?? 50)) Reply(id, null);
                    else Fail(id, "Output device has no adjustable volume");
                    break;
                case "volumeGet":
                    {
                        var (v, m) = Media.GetVolume();
                        Reply(id, new Dictionary<string, object> { ["volume"] = v, ["muted"] = m });
                        break;
                    }
                case "releaseAll": input.ReleaseAll(); Reply(id, null); break;
                case "apps": Reply(id, Apps.Running(Bool(cmd, "icons") ?? false)); break;
                case "installedApps": Reply(id, Apps.Installed(Bool(cmd, "icons") ?? false)); break;
                case "activate": Result(id, Apps.Activate(Int(cmd, "pid"), Str(cmd, "bundleId"))); break;
                case "hide": Result(id, Apps.Hide(Int(cmd, "pid") ?? -1)); break;
                case "quit": Result(id, Apps.Quit(Int(cmd, "pid") ?? -1)); break;
                case "launch": Result(id, Apps.Launch(Str(cmd, "bundleId") ?? "")); break;
                case "frontmost": Reply(id, Apps.Frontmost()); break;
                case "clipboardGet": Reply(id, Desktop.ClipboardGet()); break;
                case "clipboardSet": Result(id, Desktop.ClipboardSet(Str(cmd, "text"), Str(cmd, "imagePng"))); break;
                case "screenshot":
                    Reply(id, Desktop.Capture(
                        Math.Min(Math.Max(Int(cmd, "maxWidth") ?? 800, 160), 2560),
                        Math.Min(Math.Max(Num(cmd, "quality") ?? 0.5, 0.1), 0.95)));
                    break;
                case "power": Result(id, Power.Run(Str(cmd, "action") ?? "")); break;
                case "track": Reply(id, Track.Current()); break;
                case "permissions": Reply(id, Permissions()); break;
                case "ping": Reply(id, new Dictionary<string, object> { ["version"] = Version }); break;
                default: Fail(id, "Unknown command"); break;
            }
        }

        /// <summary>Windows has no input permission to grant (unlike macOS).</summary>
        static Dictionary<string, object> Permissions() => new Dictionary<string, object>
        {
            ["accessibility"] = true,
            ["screenRecording"] = true,
            ["postEvents"] = true,
        };

        // ---------------------------------------------------------------- output

        public static void Send(object obj)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(Json.Serialize(obj) + "\n");
            lock (OutLock)
            {
                try { stdout.Write(bytes, 0, bytes.Length); stdout.Flush(); }
                catch (IOException) { Environment.Exit(0); } // the agent is gone
            }
        }

        static void Reply(int? id, object data)
        {
            if (id == null) return;
            Send(new Dictionary<string, object> { ["id"] = id.Value, ["ok"] = true, ["data"] = data });
        }

        static void Fail(int? id, string message)
        {
            if (id == null) { Log(message); return; }
            Send(new Dictionary<string, object> { ["id"] = id.Value, ["ok"] = false, ["err"] = message });
        }

        /// <summary>Null means success; otherwise the error message.</summary>
        static void Result(int? id, string error)
        {
            if (error == null) Reply(id, null); else Fail(id, error);
        }

        public static void Log(string message)
        {
            try { Console.Error.WriteLine(message); } catch (Exception) { }
        }

        // ---------------------------------------------------------------- JSON accessors

        static string Str(Dictionary<string, object> d, string k) => d.TryGetValue(k, out var v) ? v as string : null;
        static double? Num(Dictionary<string, object> d, string k)
        {
            if (!d.TryGetValue(k, out var v) || v == null) return null;
            try { return Convert.ToDouble(v, System.Globalization.CultureInfo.InvariantCulture); } catch (Exception) { return null; }
        }
        static int? Int(Dictionary<string, object> d, string k) => Num(d, k) is double n ? (int?)(int)Math.Round(n) : null;
        static bool? Bool(Dictionary<string, object> d, string k) => d.TryGetValue(k, out var v) && v is bool b ? (bool?)b : null;
        static List<string> Strings(Dictionary<string, object> d, string k)
        {
            var list = new List<string>();
            if (d.TryGetValue(k, out var v) && v is object[] arr)
                foreach (var x in arr) if (x is string s) list.Add(s);
            if (d.TryGetValue(k, out var v2) && v2 is System.Collections.ArrayList al)
                foreach (var x in al) if (x is string s) list.Add(s);
            return list;
        }
    }
}
