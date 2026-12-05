using System;
using System.Linq;
using System.Threading;
using System.Windows.Forms;

namespace DeskRemote
{
    // Desk Remote for Windows.
    //
    // A small tray app around the agent: it starts the bundled Node agent (which in turn runs the
    // input helper: this same executable with --helper), shows its status in the tray, shows the
    // pairing QR code, and can start itself at sign-in. Everything it needs is in its folder.
    internal static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            if (args.Contains("--helper")) return Helper.HelperMain.Run(args);

            // One tray icon: a second launch just opens the setup window of the first.
            using (var mutex = new Mutex(true, @"Local\DeskRemote.Tray", out bool first))
            using (var show = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\DeskRemote.Show"))
            {
                if (!first)
                {
                    if (!args.Contains("--background")) show.Set();
                    return 0;
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
                Application.ThreadException += (s, e) => AgentProcess.LogLine("UI error: " + e.Exception);
                Application.Run(new TrayApp(show, background: args.Contains("--background")));
                GC.KeepAlive(mutex);
            }
            return 0;
        }
    }
}
