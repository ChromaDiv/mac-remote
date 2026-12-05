using System;
using System.Management;
using System.Runtime.InteropServices;
using static DeskRemote.Native;

namespace DeskRemote.Helper
{
    /// <summary>Media keys, system volume (Core Audio) and laptop screen brightness (WMI).</summary>
    internal static class Media
    {
        public static void Key(string k)
        {
            ushort vk;
            switch (k)
            {
                case "play": vk = 0xB3; break;     // VK_MEDIA_PLAY_PAUSE
                case "next": vk = 0xB0; break;     // VK_MEDIA_NEXT_TRACK
                case "prev": vk = 0xB1; break;     // VK_MEDIA_PREV_TRACK
                case "volup": vk = 0xAF; break;    // VK_VOLUME_UP
                case "voldown": vk = 0xAE; break;  // VK_VOLUME_DOWN
                case "mute": vk = 0xAD; break;     // VK_VOLUME_MUTE
                case "brightup": Brightness(+10); return;
                case "brightdown": Brightness(-10); return;
                default: return;
            }
            Send(Native.Key(vk, false, true), Native.Key(vk, true, true));
        }

        // ---------------------------------------------------------------- volume

        static IAudioEndpointVolume Endpoint()
        {
            var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumeratorCom();
            try
            {
                if (enumerator.GetDefaultAudioEndpoint(0 /* eRender */, 1 /* eMultimedia */, out var device) != 0 || device == null) return null;
                var iid = typeof(IAudioEndpointVolume).GUID;
                if (device.Activate(ref iid, 23 /* CLSCTX_ALL */, IntPtr.Zero, out var o) != 0) return null;
                return o as IAudioEndpointVolume;
            }
            catch (Exception) { return null; }
        }

        public static bool SetVolume(double v)
        {
            var ep = Endpoint();
            if (ep == null) return false;
            var ctx = Guid.Empty;
            float level = (float)Math.Min(Math.Max(v / 100.0, 0), 1);
            if (ep.SetMasterVolumeLevelScalar(level, ref ctx) != 0) return false;
            if (level > 0) ep.SetMute(false, ref ctx);
            return true;
        }

        public static (double? volume, bool? muted) GetVolume()
        {
            var ep = Endpoint();
            if (ep == null) return (null, null);
            double? vol = null;
            bool? muted = null;
            if (ep.GetMasterVolumeLevelScalar(out float level) == 0) vol = Math.Round(level * 100);
            if (ep.GetMute(out bool m) == 0) muted = m;
            return (vol, muted);
        }

        // ---------------------------------------------------------------- brightness (built-in displays)

        static void Brightness(int delta)
        {
            try
            {
                int current = 50;
                using (var s = new ManagementObjectSearcher(new ManagementScope(@"\\.\root\wmi"), new SelectQuery("WmiMonitorBrightness")))
                    foreach (ManagementObject o in s.Get()) { current = Convert.ToInt32(o["CurrentBrightness"]); break; }
                int target = Math.Min(Math.Max(current + delta, 0), 100);
                using (var s = new ManagementObjectSearcher(new ManagementScope(@"\\.\root\wmi"), new SelectQuery("WmiMonitorBrightnessMethods")))
                    foreach (ManagementObject o in s.Get()) { o.InvokeMethod("WmiSetBrightness", new object[] { 1u, (byte)target }); break; }
            }
            catch (Exception) { /* external monitors don't support this */ }
        }

        // ---------------------------------------------------------------- Core Audio COM interop

        [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
        class MMDeviceEnumeratorCom { }

        [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IMMDeviceEnumerator
        {
            [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
            [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
        }

        [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IMMDevice
        {
            [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
        }

        [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IAudioEndpointVolume
        {
            [PreserveSig] int RegisterControlChangeNotify(IntPtr notify);
            [PreserveSig] int UnregisterControlChangeNotify(IntPtr notify);
            [PreserveSig] int GetChannelCount(out uint count);
            [PreserveSig] int SetMasterVolumeLevel(float levelDb, ref Guid eventContext);
            [PreserveSig] int SetMasterVolumeLevelScalar(float level, ref Guid eventContext);
            [PreserveSig] int GetMasterVolumeLevel(out float levelDb);
            [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
            [PreserveSig] int SetChannelVolumeLevel(uint channel, float levelDb, ref Guid eventContext);
            [PreserveSig] int SetChannelVolumeLevelScalar(uint channel, float level, ref Guid eventContext);
            [PreserveSig] int GetChannelVolumeLevel(uint channel, out float levelDb);
            [PreserveSig] int GetChannelVolumeLevelScalar(uint channel, out float level);
            [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid eventContext);
            [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
        }
    }
}
