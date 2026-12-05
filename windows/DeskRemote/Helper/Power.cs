using System;
using System.Diagnostics;
using System.Threading.Tasks;
using static DeskRemote.Native;

namespace DeskRemote.Helper
{
    internal static class Power
    {
        /// <summary>Null on success, otherwise the error.</summary>
        public static string Run(string action)
        {
            switch (action)
            {
                case "lock":
                    return LockWorkStation() ? null : "Couldn't lock the screen";
                case "displaysleep":
                    // Off (2) to every top-level window; the display wakes on the next input.
                    Later(() => SendMessageTimeout(HWND_BROADCAST, WM_SYSCOMMAND, (IntPtr)SC_MONITORPOWER, (IntPtr)2, 0x0002 /* SMTO_ABORTIFHUNG */, 1000, out _));
                    return null;
                case "sleep":
                    // Let the reply reach the phone before the network goes down.
                    Later(() => SetSuspendState(false, false, false));
                    return null;
                case "restart":
                    Later(() => Shutdown("/r /t 0"));
                    return null;
                case "shutdown":
                    Later(() => Shutdown("/s /t 0"));
                    return null;
                default:
                    return "Unknown power action";
            }
        }

        static void Shutdown(string args)
        {
            Process.Start(new ProcessStartInfo("shutdown.exe", args) { CreateNoWindow = true, UseShellExecute = false });
        }

        static void Later(Action a) => Task.Delay(400).ContinueWith(_ => { try { a(); } catch (Exception) { } });
    }
}
