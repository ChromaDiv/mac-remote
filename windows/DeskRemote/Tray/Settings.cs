using System;
using Microsoft.Win32;

namespace DeskRemote
{
    /// <summary>Small per-user settings in the registry, and the start-at-sign-in entry.</summary>
    internal static class Settings
    {
        const string Key = @"Software\DeskRemote";
        const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        const string RunName = "Desk Remote";

        public static bool HasPaired
        {
            get { using (var k = Registry.CurrentUser.OpenSubKey(Key)) return (k?.GetValue("HasPaired") as int?) == 1; }
            set { using (var k = Registry.CurrentUser.CreateSubKey(Key)) k?.SetValue("HasPaired", value ? 1 : 0, RegistryValueKind.DWord); }
        }

        static string ExePath => System.IO.Path.Combine(AgentProcess.AppDir, "DeskRemote.exe");

        public static bool StartAtLogin
        {
            get
            {
                using (var k = Registry.CurrentUser.OpenSubKey(RunKey))
                    return k?.GetValue(RunName) is string v && v.IndexOf(ExePath, StringComparison.OrdinalIgnoreCase) >= 0;
            }
            set
            {
                using (var k = Registry.CurrentUser.CreateSubKey(RunKey))
                {
                    if (k == null) return;
                    if (value) k.SetValue(RunName, $"\"{ExePath}\" --background");
                    else k.DeleteValue(RunName, false);
                }
            }
        }
    }
}
